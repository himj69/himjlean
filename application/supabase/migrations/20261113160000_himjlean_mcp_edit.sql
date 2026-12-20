-- Lots 3 et 4 du MCP tâches : édition partielle, suppression et recherche de doublons.

-- Tâche de la personne connectée, limitée au projet visé s'il y en a un.
create function public.himjlean_mcp_owned_task(task_id uuid, requested_project_id uuid) returns public.himjlean_tasks
language plpgsql stable security definer set search_path = ''
as $$
declare project uuid := public.himjlean_mcp_scope(requested_project_id); found public.himjlean_tasks;
begin
  if requested_project_id is not null and project is null then return null; end if;
  select t.* into found from public.himjlean_tasks t
  join public.himjlean_projects p on p.id = t.project_id
  join public.himjlean_organisations o on o.id = p.organisation_id
  where t.id = task_id and o.owner_id = (select auth.uid())
    and (project is null or t.project_id = project);
  return found;
end;
$$;

create function public.himjlean_mcp_update_task(
  task_id uuid,
  expected_version integer,
  changes jsonb,
  requested_project_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare current public.himjlean_tasks; updated public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if changes is null or jsonb_typeof(changes) <> 'object' or changes = '{}'::jsonb
  then return jsonb_build_object('error', 'no_changes'); end if;
  if exists (select 1 from jsonb_object_keys(changes) k where k <> all (array[
    'title', 'description', 'priority', 'estimate_minutes', 'dev_date', 'spent_minutes', 'result']))
  then return jsonb_build_object('error', 'invalid_field'); end if;

  current := public.himjlean_mcp_owned_task(task_id, requested_project_id);
  if current.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if current.version <> expected_version
  then return jsonb_build_object('error', 'conflict', 'version', current.version,
    'task', public.himjlean_mcp_task_full(current)); end if;
  if current.status = 'prod' then return jsonb_build_object('error', 'locked'); end if;

  -- Une clé absente garde la valeur ; une clé à null vide le champ.
  begin
    update public.himjlean_tasks set
      title = case when changes ? 'title' then btrim(changes->>'title') else title end,
      description = case when changes ? 'description' then nullif(btrim(changes->>'description'), '') else description end,
      priority = case when changes ? 'priority' then coalesce((changes->>'priority')::smallint, 4) else priority end,
      estimate_minutes = case when changes ? 'estimate_minutes' then (changes->>'estimate_minutes')::integer else estimate_minutes end,
      dev_date = case when changes ? 'dev_date' then (changes->>'dev_date')::date else dev_date end,
      spent_minutes = case when changes ? 'spent_minutes' then (changes->>'spent_minutes')::integer else spent_minutes end,
      result = case when changes ? 'result' then nullif(btrim(changes->>'result'), '') else result end
    where id = task_id and version = expected_version
    returning * into updated;
  exception
    when insufficient_privilege then return jsonb_build_object('error', 'locked');
    when check_violation or not_null_violation or invalid_text_representation
      or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range
    then return jsonb_build_object('error', 'invalid_value');
  end;
  if updated.id is null then return jsonb_build_object('error', 'conflict'); end if;
  return public.himjlean_mcp_task_full(updated);
end;
$$;

create function public.himjlean_mcp_delete_task(
  task_id uuid,
  expected_version integer,
  requested_project_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare current public.himjlean_tasks; deleted public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  current := public.himjlean_mcp_owned_task(task_id, requested_project_id);
  if current.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if current.version <> expected_version
  then return jsonb_build_object('error', 'conflict', 'version', current.version,
    'task', public.himjlean_mcp_task_full(current)); end if;

  -- Le déclencheur de la base refuse les tâches validées en dev ou en prod.
  begin
    delete from public.himjlean_tasks where id = task_id and version = expected_version
    returning * into deleted;
  exception
    when insufficient_privilege then return jsonb_build_object('error', 'locked');
  end;
  if deleted.id is null then return jsonb_build_object('error', 'conflict'); end if;
  return jsonb_build_object('deleted', true, 'id', deleted.id, 'title', deleted.title);
end;
$$;

-- Mots normalisés de trois lettres ou plus, sans doublon.
create function public.himjlean_mcp_title_words(value text) returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(distinct word order by word), '{}')
  from regexp_split_to_table(public.himjlean_mcp_normalise(value), '[^a-z0-9]+') as word
  where length(word) >= 3;
$$;

create function public.himjlean_mcp_find_similar_tasks(title text, requested_project_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare project uuid; words text[] := public.himjlean_mcp_title_words(title);
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if requested_project_id is null and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;

  return jsonb_build_object('project_id', project, 'tasks', coalesce((
    select jsonb_agg(ranked.entry order by ranked.score desc, ranked.created_at)
    from (
      select t.created_at, cardinality(shared.words) as score,
        jsonb_build_object(
          'id', t.id, 'title', t.title, 'status', t.status, 'version', t.version,
          'shared_words', to_jsonb(shared.words),
          'reason', 'Mots en commun : ' || array_to_string(shared.words, ', ')) as entry
      from public.himjlean_tasks t
      cross join lateral (
        select coalesce(array_agg(w order by w), '{}') as words
        from unnest(public.himjlean_mcp_title_words(t.title)) as w
        where w = any (words)
      ) shared
      where t.project_id = project and cardinality(shared.words) > 0
      order by cardinality(shared.words) desc, t.created_at
      limit 5
    ) ranked), '[]'::jsonb));
end;
$$;

revoke all on function
  public.himjlean_mcp_owned_task(uuid, uuid), public.himjlean_mcp_title_words(text),
  public.himjlean_mcp_update_task(uuid, integer, jsonb, uuid),
  public.himjlean_mcp_delete_task(uuid, integer, uuid),
  public.himjlean_mcp_find_similar_tasks(text, uuid)
from public, anon, authenticated;

grant execute on function
  public.himjlean_mcp_update_task(uuid, integer, jsonb, uuid),
  public.himjlean_mcp_delete_task(uuid, integer, uuid),
  public.himjlean_mcp_find_similar_tasks(text, uuid)
to authenticated;
