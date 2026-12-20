-- Tâches en équipe : ce que fait un Reader, dernier modificateur, notifications de tâches,
-- et passage des fonctions MCP de la propriété à l'appartenance.

alter table public.himjlean_tasks
  add column updated_by uuid references auth.users(id),
  add column updated_at timestamptz;

-- Un Admin ou le Propriétaire attribue la tâche dès sa création.
grant insert (realised_by) on public.himjlean_tasks to authenticated;

create index himjlean_tasks_realised_idx on public.himjlean_tasks(realised_by);
create index himjlean_tasks_requested_idx on public.himjlean_tasks(requested_by);
create index himjlean_tasks_creator_idx on public.himjlean_tasks(created_by);
create index himjlean_tasks_updated_by_idx on public.himjlean_tasks(updated_by);

create function public.himjlean_is_active_member(organisation uuid, account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.himjlean_members
    where organisation_id = organisation and user_id = account and left_at is null);
$$;

-- Sans compte connecté (migrations, tests, maintenance), seules les règles des statuts s'appliquent.
create or replace function public.himjlean_check_task() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  organisation uuid;
  actor_role text;
begin
  select organisation_id into organisation from public.himjlean_projects where id = new.project_id;
  if organisation is null then
    raise exception 'Invalid task member or project' using errcode = '42501';
  end if;
  if actor is not null then
    select role into actor_role from public.himjlean_members
    where organisation_id = organisation and user_id = actor and left_at is null;
    if actor_role is null then
      raise exception 'Invalid task member or project' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if actor_role = 'reader' then
      raise exception 'Role does not allow this action' using errcode = 'HJ403';
    end if;
    new.requested_by := coalesce(new.requested_by, new.created_by);
  end if;

  -- Une attribution nouvelle ou changée désigne un membre actif. Un membre parti reste affiché tant qu'on ne le remplace pas.
  if (new.requested_by is not null and (tg_op = 'INSERT' or new.requested_by is distinct from old.requested_by)
      and not public.himjlean_is_active_member(organisation, new.requested_by))
    or (new.realised_by is not null and (tg_op = 'INSERT' or new.realised_by is distinct from old.realised_by)
      and not public.himjlean_is_active_member(organisation, new.realised_by)) then
    raise exception 'Invalid task member or project' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.source_id is not null and not exists (
      select 1 from public.himjlean_tasks
      where id = new.source_id and project_id = new.project_id and status in ('dev', 'prod')
    ) then
      raise exception 'Invalid follow-up source' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status = 'prod' then
    raise exception 'Delivered tasks are locked' using errcode = '42501';
  end if;

  -- Un Reader fait avancer ses tâches entre En attente, En cours et Validée en dev, sans retour après dev.
  if actor_role = 'reader' and (
    old.realised_by is distinct from actor
    or old.status not in ('waiting', 'doing')
    or new.status not in ('waiting', 'doing', 'dev')
    or (new.title, new.description, new.priority, new.estimate_minutes, new.requested_by, new.realised_by)
      is distinct from (old.title, old.description, old.priority, old.estimate_minutes, old.requested_by, old.realised_by)
  ) then
    raise exception 'Role does not allow this action' using errcode = 'HJ403';
  end if;

  if old.status = 'dev' and new.status in ('waiting', 'doing', 'abandoned') then
    new.previous_dev_date := old.dev_date;
    new.dev_date := null;
  elsif new.status in ('dev', 'prod') then
    new.dev_date := coalesce(new.dev_date, (now() at time zone 'Europe/Paris')::date);
  end if;

  new.version := old.version + 1;
  new.updated_by := coalesce(actor, new.updated_by);
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.himjlean_guard_task_delete() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Lors d'une cascade, le projet est déjà supprimé : la tâche part avec lui.
  if not exists (select 1 from public.himjlean_projects where id = old.project_id) then
    return old;
  end if;
  if old.status in ('dev', 'prod') then
    raise exception 'Delivered tasks cannot be deleted' using errcode = '42501';
  end if;
  if (select auth.uid()) is not null and public.himjlean_project_role(old.project_id) not in ('owner', 'admin') then
    raise exception 'Role does not allow this action' using errcode = 'HJ403';
  end if;
  return old;
end;
$$;

create function public.himjlean_task_changed_fields(previous public.himjlean_tasks, task public.himjlean_tasks) returns text[]
language sql immutable set search_path = ''
as $$
  select array_remove(array[
    case when task.title is distinct from previous.title then 'title' end,
    case when task.description is distinct from previous.description then 'description' end,
    case when task.priority is distinct from previous.priority then 'priority' end,
    case when task.estimate_minutes is distinct from previous.estimate_minutes then 'estimate_minutes' end,
    case when task.requested_by is distinct from previous.requested_by then 'requested_by' end,
    case when task.realised_by is distinct from previous.realised_by then 'realised_by' end,
    case when task.status is distinct from previous.status then 'status' end,
    case when task.dev_date is distinct from previous.dev_date then 'dev_date' end,
    case when task.spent_minutes is distinct from previous.spent_minutes then 'spent_minutes' end,
    case when task.result is distinct from previous.result then 'result' end
  ], null);
$$;

-- Notifications de tâches. L'auteur d'une action n'est jamais notifié de sa propre action.
create function public.himjlean_notify_task() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  organisation uuid;
  actor_role text;
  fields text[];
  details jsonb := jsonb_build_object('title', new.title);
  watcher uuid;
begin
  if actor is null then return null; end if;
  select organisation_id into organisation from public.himjlean_projects where id = new.project_id;
  select role into actor_role from public.himjlean_members
  where organisation_id = organisation and user_id = actor and left_at is null;

  if tg_op = 'INSERT' then
    if new.realised_by is distinct from actor then
      perform public.himjlean_notify(new.realised_by, 'task_assigned', organisation, new.project_id, new.id, details);
    end if;
    return null;
  end if;

  fields := public.himjlean_task_changed_fields(old, new);
  if cardinality(fields) = 0 then return null; end if;

  if new.realised_by is distinct from old.realised_by then
    if old.realised_by is distinct from actor then
      perform public.himjlean_notify(old.realised_by, 'task_unassigned', organisation, new.project_id, new.id, details);
    end if;
    if new.realised_by is distinct from actor then
      perform public.himjlean_notify(new.realised_by, 'task_assigned', organisation, new.project_id, new.id, details);
    end if;
  end if;

  if actor_role = 'reader' then
    -- Démarrer une tâche ne prévient personne. Le passage en dev a sa propre notification.
    if fields = array['status'] and old.status = 'waiting' and new.status = 'doing' then return null; end if;
    for watcher in
      select distinct account from unnest(array[new.created_by, new.requested_by]) as account
      where account is not null and account <> actor
    loop
      if new.status = 'dev' and old.status <> 'dev' then
        perform public.himjlean_notify(watcher, 'task_dev', organisation, new.project_id, new.id, details);
      else
        perform public.himjlean_notify_task_change(watcher, organisation, new.project_id, new.id, new.title, fields);
      end if;
    end loop;
  elsif new.realised_by is not distinct from old.realised_by and new.realised_by is distinct from actor
    and exists (select 1 from public.himjlean_members
      where organisation_id = organisation and user_id = new.realised_by and left_at is null and role = 'reader') then
    perform public.himjlean_notify_task_change(new.realised_by, organisation, new.project_id, new.id, new.title, fields);
  end if;
  return null;
end;
$$;

create trigger himjlean_task_notice after insert or update on public.himjlean_tasks
for each row execute function public.himjlean_notify_task();

revoke all on function public.himjlean_is_active_member(uuid, uuid), public.himjlean_check_task(),
  public.himjlean_guard_task_delete(), public.himjlean_task_changed_fields(public.himjlean_tasks, public.himjlean_tasks),
  public.himjlean_notify_task() from public, anon, authenticated;

-- Fonctions MCP : l'appartenance à l'organisation remplace la propriété. Les règles de rôle
-- s'appliquent par les déclencheurs des tables.

create or replace function public.himjlean_mcp_get_project(requested_project_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'project_id', p.id,
    'name', p.name,
    'summary', p.summary,
    'organisation_id', o.id,
    'organisation_name', o.name
  )
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = requested_project_id
    and public.himjlean_role(o.id) is not null
    and (select public.himjlean_mcp_session_active());
$$;

create or replace function public.himjlean_mcp_selection() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then coalesce((
    select jsonb_build_object(
      'organisation_id', o.id, 'organisation_name', o.name,
      'project_id', p.id, 'project_name', p.name)
    from public.himjlean_mcp_sessions s
    left join public.himjlean_organisations o
      on o.id = s.organisation_id and public.himjlean_role(o.id) is not null
    left join public.himjlean_projects p on p.id = s.project_id
    where s.session_id = public.himjlean_mcp_session_id()
      and s.conversation_id = public.himjlean_mcp_conversation()
  ), jsonb_build_object('organisation_id', null, 'project_id', null)) end;
$$;

create or replace function public.himjlean_mcp_list_organisations() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then coalesce((
    select jsonb_agg(jsonb_build_object(
      'organisation_id', o.id, 'name', o.name,
      'project_count', (select count(*) from public.himjlean_projects p where p.organisation_id = o.id)
    ) order by o.name)
    from public.himjlean_organisations o
    where public.himjlean_role(o.id) is not null
  ), '[]'::jsonb) end;
$$;

create or replace function public.himjlean_mcp_select_organisation(target uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare chosen public.himjlean_organisations;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select * into chosen from public.himjlean_organisations
    where id = target and public.himjlean_role(id) is not null;
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  -- Les conversations anciennes de la session n'ont plus à être gardées.
  delete from public.himjlean_mcp_sessions
    where session_id = public.himjlean_mcp_session_id() and updated_at < now() - interval '30 days';
  insert into public.himjlean_mcp_sessions (session_id, conversation_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), public.himjlean_mcp_conversation(), chosen.id, null)
    on conflict (session_id, conversation_id) do update
      set organisation_id = excluded.organisation_id, project_id = null, updated_at = now();
  return jsonb_build_object('organisation_id', chosen.id, 'organisation_name', chosen.name, 'project_id', null);
end;
$$;

create or replace function public.himjlean_mcp_select_project(target uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare chosen record;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select p.id, p.name, o.id as organisation_id, o.name as organisation_name into chosen
    from public.himjlean_projects p
    join public.himjlean_organisations o on o.id = p.organisation_id
    where p.id = target and public.himjlean_role(o.id) is not null;
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  delete from public.himjlean_mcp_sessions
    where session_id = public.himjlean_mcp_session_id() and updated_at < now() - interval '30 days';
  insert into public.himjlean_mcp_sessions (session_id, conversation_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), public.himjlean_mcp_conversation(), chosen.organisation_id, chosen.id)
    on conflict (session_id, conversation_id) do update
      set organisation_id = excluded.organisation_id, project_id = excluded.project_id, updated_at = now();
  return jsonb_build_object(
    'organisation_id', chosen.organisation_id, 'organisation_name', chosen.organisation_name,
    'project_id', chosen.id, 'project_name', chosen.name);
end;
$$;

create or replace function public.himjlean_mcp_list_projects(target_organisation uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare organisation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  organisation := coalesce(target_organisation, (public.himjlean_mcp_selection()->>'organisation_id')::uuid);
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  if not exists (select 1 from public.himjlean_organisations
    where id = organisation and public.himjlean_role(id) is not null)
  then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('organisation_id', organisation, 'projects', coalesce((
    select jsonb_agg(jsonb_build_object('project_id', p.id, 'name', p.name, 'summary', p.summary) order by p.name)
    from public.himjlean_projects p where p.organisation_id = organisation), '[]'::jsonb));
end;
$$;

create or replace function public.himjlean_mcp_find_projects(fragment text) returns jsonb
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
        where public.himjlean_role(o.id) is not null
          and public.himjlean_mcp_normalise(p.name) like '%' || public.himjlean_mcp_normalise(fragment) || '%'
        order by p.name
        limit 5
      ) matches), '[]'::jsonb)) end;
$$;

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
    where p.id = project and public.himjlean_role(o.id) is not null)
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

create or replace function public.himjlean_mcp_get_task(task_id uuid, requested_project_id uuid default null) returns jsonb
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
  where t.id = task_id and public.himjlean_role(o.id) is not null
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

create or replace function public.himjlean_mcp_scope(requested_project_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = coalesce(requested_project_id, (public.himjlean_mcp_selection()->>'project_id')::uuid)
    and public.himjlean_role(o.id) is not null;
$$;

create or replace function public.himjlean_mcp_set_task_status(
  task_id uuid,
  expected_version integer,
  new_status text,
  confirmed_by_human boolean default false,
  requested_project_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare project uuid; current public.himjlean_tasks; updated public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if new_status not in ('waiting', 'doing', 'dev', 'prod', 'abandoned')
  then return jsonb_build_object('error', 'invalid_status'); end if;
  if new_status in ('dev', 'prod') and confirmed_by_human is not true
  then return jsonb_build_object('error', 'confirmation_required'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);

  select t.* into current from public.himjlean_tasks t
  join public.himjlean_projects p on p.id = t.project_id
  join public.himjlean_organisations o on o.id = p.organisation_id
  where t.id = task_id and public.himjlean_role(o.id) is not null
    and (project is null or t.project_id = project);
  if current.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if current.version <> expected_version
  then return jsonb_build_object('error', 'conflict', 'version', current.version,
    'task', public.himjlean_mcp_task_full(current)); end if;

  begin
    update public.himjlean_tasks
      set status = new_status,
        realised_by = case when new_status in ('dev', 'prod') then coalesce(realised_by, (select auth.uid()))
          else realised_by end
      where id = task_id and version = expected_version
      returning * into updated;
  exception
    when insufficient_privilege then return jsonb_build_object('error', 'locked');
  end;
  if updated.id is null then return jsonb_build_object('error', 'conflict'); end if;
  return public.himjlean_mcp_task_full(updated);
end;
$$;

create or replace function public.himjlean_mcp_owned_task(task_id uuid, requested_project_id uuid) returns public.himjlean_tasks
language plpgsql stable security definer set search_path = ''
as $$
declare project uuid := public.himjlean_mcp_scope(requested_project_id); found public.himjlean_tasks;
begin
  if requested_project_id is not null and project is null then return null; end if;
  select t.* into found from public.himjlean_tasks t
  join public.himjlean_projects p on p.id = t.project_id
  join public.himjlean_organisations o on o.id = p.organisation_id
  where t.id = task_id and public.himjlean_role(o.id) is not null
    and (project is null or t.project_id = project);
  return found;
end;
$$;

