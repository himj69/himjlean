-- Lot 2 du MCP tâches : création relançable et changement de statut contrôlé.

create function public.himjlean_mcp_task_full(task public.himjlean_tasks) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'id', task.id, 'project_id', task.project_id, 'title', task.title, 'status', task.status,
    'priority', task.priority, 'created_at', task.created_at, 'version', task.version,
    'description', task.description, 'estimate_minutes', task.estimate_minutes,
    'dev_date', task.dev_date, 'previous_dev_date', task.previous_dev_date,
    'spent_minutes', task.spent_minutes, 'result', task.result,
    'requested_by', task.requested_by, 'realised_by', task.realised_by, 'source_id', task.source_id);
$$;

-- Projet visé : celui passé en argument, sinon celui mémorisé pour la session.
create function public.himjlean_mcp_scope(requested_project_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = coalesce(requested_project_id, (public.himjlean_mcp_selection()->>'project_id')::uuid)
    and o.owner_id = (select auth.uid());
$$;

create function public.himjlean_mcp_create_task(
  task_id uuid,
  title text,
  description text default null,
  task_priority integer default 4,
  estimate_minutes integer default null,
  source_id uuid default null,
  requested_project_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare project uuid; created public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if requested_project_id is null
    and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;

  -- Rejouer la même création renvoie la tâche déjà enregistrée.
  select * into created from public.himjlean_tasks where id = task_id;
  if created.id is not null then
    if created.project_id <> project or created.created_by <> (select auth.uid())
    then return jsonb_build_object('error', 'not_found'); end if;
    return public.himjlean_mcp_task_full(created);
  end if;

  begin
    insert into public.himjlean_tasks
      (id, project_id, title, description, priority, estimate_minutes, requested_by, source_id)
    values (task_id, project, title, nullif(btrim(description), ''), task_priority::smallint,
      estimate_minutes, (select auth.uid()), source_id)
    returning * into created;
  exception
    when check_violation then return jsonb_build_object('error', 'invalid_source');
    when insufficient_privilege then return jsonb_build_object('error', 'not_found');
  end;
  return public.himjlean_mcp_task_full(created);
end;
$$;

create function public.himjlean_mcp_set_task_status(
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
  where t.id = task_id and o.owner_id = (select auth.uid())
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

revoke all on function
  public.himjlean_mcp_task_full(public.himjlean_tasks), public.himjlean_mcp_scope(uuid),
  public.himjlean_mcp_create_task(uuid, text, text, integer, integer, uuid, uuid),
  public.himjlean_mcp_set_task_status(uuid, integer, text, boolean, uuid)
from public, anon, authenticated;

grant execute on function
  public.himjlean_mcp_create_task(uuid, text, text, integer, integer, uuid, uuid),
  public.himjlean_mcp_set_task_status(uuid, integer, text, boolean, uuid)
to authenticated;
