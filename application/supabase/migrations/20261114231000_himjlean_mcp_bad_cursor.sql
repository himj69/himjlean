-- Un curseur de pagination illisible renvoie bad_cursor au lieu de faire échouer l'appel.
create or replace function public.himjlean_mcp_list_tasks(
  requested_project_id uuid default null,
  statuses text[] default null,
  task_priorities smallint[] default null,
  title_fragment text default null,
  date_order text default 'oldest',
  dev_date_from date default null,
  dev_date_to date default null,
  created_from date default null,
  created_to date default null,
  estimate_min integer default null,
  estimate_max integer default null,
  spent_min integer default null,
  spent_max integer default null,
  has_description boolean default null,
  follow_ups_only boolean default false,
  with_details boolean default false,
  cursor_token text default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  project uuid;
  recent boolean := date_order = 'recent';
  parts text[];
  cursor_priority smallint;
  cursor_created timestamptz;
  cursor_id uuid;
  rows public.himjlean_tasks[];
  entries jsonb := '[]'::jsonb;
  last public.himjlean_tasks;
  item public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  project := coalesce(requested_project_id, (public.himjlean_mcp_selection()->>'project_id')::uuid);
  if project is null then return jsonb_build_object('error', 'no_project'); end if;
  if not exists (
    select 1 from public.himjlean_projects p
    join public.himjlean_organisations o on o.id = p.organisation_id
    where p.id = project and o.owner_id = (select auth.uid()))
  then return jsonb_build_object('error', 'not_found'); end if;

  if cursor_token is not null then
    -- Un curseur illisible (base64 invalide, champs manquants ou mal formés) est refusé proprement.
    begin
      parts := string_to_array(convert_from(decode(cursor_token, 'base64'), 'UTF8'), '|');
      if array_length(parts, 1) <> 3 then return jsonb_build_object('error', 'bad_cursor'); end if;
      cursor_priority := parts[1]::smallint;
      cursor_created := (parts[2] || '+00')::timestamptz;
      cursor_id := parts[3]::uuid;
    exception
      when others then return jsonb_build_object('error', 'bad_cursor');
    end;
  end if;

  select array_agg(t order by t.priority, case when recent then null else t.created_at end,
      case when recent then t.created_at end desc, t.id)
    into rows
  from public.himjlean_tasks t
  where t.project_id = project
    and (statuses is null or t.status = any (statuses))
    and (task_priorities is null or t.priority = any (task_priorities))
    and (title_fragment is null
      or public.himjlean_mcp_normalise(t.title) like '%' || public.himjlean_mcp_normalise(title_fragment) || '%')
    and (dev_date_from is null or t.dev_date >= dev_date_from)
    and (dev_date_to is null or t.dev_date <= dev_date_to)
    and (created_from is null or t.created_at >= created_from)
    and (created_to is null or t.created_at < created_to + 1)
    and (estimate_min is null or t.estimate_minutes >= estimate_min)
    and (estimate_max is null or t.estimate_minutes <= estimate_max)
    and (spent_min is null or t.spent_minutes >= spent_min)
    and (spent_max is null or t.spent_minutes <= spent_max)
    and (has_description is null or (t.description is not null) = has_description)
    and (not follow_ups_only or t.source_id is not null)
    and (cursor_token is null or (
      t.priority > cursor_priority
      or (t.priority = cursor_priority and (
        case when recent then t.created_at < cursor_created else t.created_at > cursor_created end
        or (t.created_at = cursor_created and t.id > cursor_id)))))
  limit 11;

  if rows is null then
    return jsonb_build_object('project_id', project, 'tasks', '[]'::jsonb, 'next_cursor', null);
  end if;

  foreach item in array rows[1:10] loop
    entries := entries || public.himjlean_mcp_task_json(item, with_details);
    last := item;
  end loop;

  return jsonb_build_object('project_id', project, 'tasks', entries, 'next_cursor',
    case when array_length(rows, 1) > 10
      then public.himjlean_mcp_encode_cursor(last.priority, last.created_at, last.id) end);
end;
$$;
