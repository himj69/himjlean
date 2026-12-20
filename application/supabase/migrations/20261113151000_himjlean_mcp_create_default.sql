-- Une création sans priorité prend la valeur par défaut « Indéfinie » au lieu d'échouer.
create or replace function public.himjlean_mcp_create_task(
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
    values (task_id, project, title, nullif(btrim(description), ''), coalesce(task_priority, 4)::smallint,
      estimate_minutes, (select auth.uid()), source_id)
    returning * into created;
  exception
    when check_violation then return jsonb_build_object('error', 'invalid_source');
    when insufficient_privilege then return jsonb_build_object('error', 'not_found');
  end;
  return public.himjlean_mcp_task_full(created);
end;
$$;
