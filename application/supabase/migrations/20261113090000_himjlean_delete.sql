-- Suppression définitive des tâches, projets et organisations.
-- Les tâches validées en dev ou en prod ne se suppriment pas directement ;
-- elles ne partent qu'avec leur projet ou leur organisation.

grant delete on public.himjlean_organisations, public.himjlean_projects, public.himjlean_tasks to authenticated;

create policy "Owner deletes organisations" on public.himjlean_organisations
  for delete to authenticated using (owner_id = (select auth.uid()));
create policy "Owner deletes projects" on public.himjlean_projects
  for delete to authenticated using (organisation_id in (select id from public.himjlean_organisations));
create policy "Owner deletes tasks" on public.himjlean_tasks
  for delete to authenticated using (project_id in (select id from public.himjlean_projects));

-- Une tâche de suivi survit à la suppression de sa source, sans lien.
alter table public.himjlean_tasks
  drop constraint himjlean_tasks_project_id_source_id_fkey,
  add foreign key (project_id, source_id) references public.himjlean_tasks(project_id, id)
    on delete set null (source_id);

create function public.himjlean_guard_task_delete() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Lors d'une cascade, le projet est déjà supprimé : la tâche part avec lui.
  if old.status in ('dev', 'prod')
    and exists (select 1 from public.himjlean_projects where id = old.project_id) then
    raise exception 'Delivered tasks cannot be deleted' using errcode = '42501';
  end if;
  return old;
end;
$$;

revoke all on function public.himjlean_guard_task_delete() from public, anon, authenticated;
create trigger himjlean_task_delete_guard before delete on public.himjlean_tasks
for each row execute function public.himjlean_guard_task_delete();
