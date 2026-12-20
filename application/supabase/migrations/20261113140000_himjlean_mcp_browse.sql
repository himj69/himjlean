-- Lot 1 du MCP tâches : orientation, sélection mémorisée et lecture.
-- Un jeton MCP ne touche jamais les tables : tout passe par ces fonctions.

create table public.himjlean_mcp_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  organisation_id uuid references public.himjlean_organisations(id) on delete cascade,
  project_id uuid references public.himjlean_projects(id) on delete cascade,
  updated_at timestamptz not null default now()
);
alter table public.himjlean_mcp_sessions enable row level security;
revoke all on public.himjlean_mcp_sessions from public, anon, authenticated;

create function public.himjlean_mcp_session_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select nullif((select auth.jwt()->>'session_id'), '')::uuid $$;

-- Comparaison de texte sans casse ni accents, sans extension supplémentaire.
create function public.himjlean_mcp_normalise(value text) returns text
language sql immutable set search_path = ''
as $$ select lower(translate(coalesce(value, ''),
  'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ',
  'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY')) $$;

create function public.himjlean_mcp_selection() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then coalesce((
    select jsonb_build_object(
      'organisation_id', o.id, 'organisation_name', o.name,
      'project_id', p.id, 'project_name', p.name)
    from public.himjlean_mcp_sessions s
    left join public.himjlean_organisations o
      on o.id = s.organisation_id and o.owner_id = (select auth.uid())
    left join public.himjlean_projects p on p.id = s.project_id
    where s.session_id = public.himjlean_mcp_session_id()
  ), jsonb_build_object('organisation_id', null, 'project_id', null)) end;
$$;

create function public.himjlean_mcp_list_organisations() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then coalesce((
    select jsonb_agg(jsonb_build_object(
      'organisation_id', o.id, 'name', o.name,
      'project_count', (select count(*) from public.himjlean_projects p where p.organisation_id = o.id)
    ) order by o.name)
    from public.himjlean_organisations o
    where o.owner_id = (select auth.uid())
  ), '[]'::jsonb) end;
$$;

create function public.himjlean_mcp_select_organisation(target uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare chosen public.himjlean_organisations;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select * into chosen from public.himjlean_organisations
    where id = target and owner_id = (select auth.uid());
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  insert into public.himjlean_mcp_sessions (session_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), chosen.id, null)
    on conflict (session_id) do update
      set organisation_id = excluded.organisation_id, project_id = null, updated_at = now();
  return jsonb_build_object('organisation_id', chosen.id, 'organisation_name', chosen.name, 'project_id', null);
end;
$$;

create function public.himjlean_mcp_select_project(target uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare chosen record;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select p.id, p.name, o.id as organisation_id, o.name as organisation_name into chosen
    from public.himjlean_projects p
    join public.himjlean_organisations o on o.id = p.organisation_id
    where p.id = target and o.owner_id = (select auth.uid());
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  insert into public.himjlean_mcp_sessions (session_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), chosen.organisation_id, chosen.id)
    on conflict (session_id) do update
      set organisation_id = excluded.organisation_id, project_id = excluded.project_id, updated_at = now();
  return jsonb_build_object(
    'organisation_id', chosen.organisation_id, 'organisation_name', chosen.organisation_name,
    'project_id', chosen.id, 'project_name', chosen.name);
end;
$$;

create function public.himjlean_mcp_list_projects(target_organisation uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare organisation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  organisation := coalesce(target_organisation, (public.himjlean_mcp_selection()->>'organisation_id')::uuid);
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  if not exists (select 1 from public.himjlean_organisations
    where id = organisation and owner_id = (select auth.uid()))
  then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('organisation_id', organisation, 'projects', coalesce((
    select jsonb_agg(jsonb_build_object('project_id', p.id, 'name', p.name, 'summary', p.summary) order by p.name)
    from public.himjlean_projects p where p.organisation_id = organisation), '[]'::jsonb));
end;
$$;

create function public.himjlean_mcp_find_projects(fragment text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then
    jsonb_build_object('projects', coalesce((
      select jsonb_agg(entry order by entry->>'name')
      from (
        select jsonb_build_object(
          'project_id', p.id, 'name', p.name, 'summary', p.summary,
          'organisation_id', o.id, 'organisation_name', o.name) as entry
        from public.himjlean_projects p
        join public.himjlean_organisations o on o.id = p.organisation_id
        where o.owner_id = (select auth.uid())
          and public.himjlean_mcp_normalise(p.name) like '%' || public.himjlean_mcp_normalise(fragment) || '%'
        order by p.name
        limit 5
      ) matches), '[]'::jsonb)) end;
$$;

-- Curseur opaque : priorité, date de création et identifiant de la dernière ligne rendue.
create function public.himjlean_mcp_encode_cursor(task_priority smallint, created timestamptz, task_id uuid) returns text
language sql immutable set search_path = ''
as $$ select encode(convert_to(
  task_priority::text || '|' || to_char(created at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '|' || task_id::text,
  'UTF8'), 'base64') $$;

create function public.himjlean_mcp_task_json(task public.himjlean_tasks, detailed boolean) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'id', task.id, 'title', task.title, 'status', task.status,
    'priority', task.priority, 'created_at', task.created_at, 'version', task.version)
  || case when detailed then jsonb_build_object(
    'description', task.description, 'estimate_minutes', task.estimate_minutes,
    'dev_date', task.dev_date, 'spent_minutes', task.spent_minutes, 'result', task.result)
    else '{}'::jsonb end;
$$;

create function public.himjlean_mcp_list_tasks(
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
    parts := string_to_array(convert_from(decode(cursor_token, 'base64'), 'UTF8'), '|');
    if array_length(parts, 1) <> 3 then return jsonb_build_object('error', 'bad_cursor'); end if;
    cursor_priority := parts[1]::smallint;
    cursor_created := (parts[2] || '+00')::timestamptz;
    cursor_id := parts[3]::uuid;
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

create function public.himjlean_mcp_get_task(task_id uuid, requested_project_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare found record;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select t.*, s.title as source_title into found
  from public.himjlean_tasks t
  join public.himjlean_projects p on p.id = t.project_id
  join public.himjlean_organisations o on o.id = p.organisation_id
  left join public.himjlean_tasks s on s.id = t.source_id and s.project_id = t.project_id
  where t.id = task_id and o.owner_id = (select auth.uid())
    and (requested_project_id is null or t.project_id = requested_project_id);
  if found.id is null then return null; end if;
  return jsonb_build_object(
    'id', found.id, 'project_id', found.project_id, 'title', found.title, 'status', found.status,
    'priority', found.priority, 'created_at', found.created_at, 'version', found.version,
    'description', found.description, 'estimate_minutes', found.estimate_minutes,
    'dev_date', found.dev_date, 'previous_dev_date', found.previous_dev_date,
    'spent_minutes', found.spent_minutes, 'result', found.result,
    'requested_by', found.requested_by, 'realised_by', found.realised_by,
    'source_id', found.source_id, 'source_title', found.source_title);
end;
$$;

revoke all on function
  public.himjlean_mcp_session_id(), public.himjlean_mcp_normalise(text), public.himjlean_mcp_selection(),
  public.himjlean_mcp_list_organisations(), public.himjlean_mcp_select_organisation(uuid),
  public.himjlean_mcp_select_project(uuid), public.himjlean_mcp_list_projects(uuid),
  public.himjlean_mcp_find_projects(text), public.himjlean_mcp_encode_cursor(smallint, timestamptz, uuid),
  public.himjlean_mcp_task_json(public.himjlean_tasks, boolean),
  public.himjlean_mcp_list_tasks(uuid, text[], smallint[], text, text, date, date, date, date, integer, integer, integer, integer, boolean, boolean, boolean, text),
  public.himjlean_mcp_get_task(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.himjlean_mcp_selection(), public.himjlean_mcp_list_organisations(),
  public.himjlean_mcp_select_organisation(uuid), public.himjlean_mcp_select_project(uuid),
  public.himjlean_mcp_list_projects(uuid), public.himjlean_mcp_find_projects(text),
  public.himjlean_mcp_list_tasks(uuid, text[], smallint[], text, text, date, date, date, date, integer, integer, integer, integer, boolean, boolean, boolean, text),
  public.himjlean_mcp_get_task(uuid, uuid)
to authenticated;
