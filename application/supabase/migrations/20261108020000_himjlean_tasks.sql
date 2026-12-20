create table public.himjlean_tasks (
  id uuid primary key,
  project_id uuid not null references public.himjlean_projects(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  title text not null check (char_length(btrim(title)) between 1 and 50),
  description text check (char_length(description) <= 500),
  priority smallint not null default 4 check (priority between 0 and 4),
  status text not null default 'waiting' check (status in ('waiting', 'doing', 'dev', 'prod', 'abandoned')),
  estimate_minutes integer check (estimate_minutes >= 0),
  requested_by uuid references auth.users(id),
  dev_date date,
  previous_dev_date date,
  spent_minutes integer check (spent_minutes >= 0),
  realised_by uuid references auth.users(id),
  result text check (char_length(result) <= 500),
  source_id uuid,
  version integer not null default 1,
  unique (project_id, id),
  foreign key (project_id, source_id) references public.himjlean_tasks(project_id, id)
);

create index himjlean_tasks_active_idx on public.himjlean_tasks(project_id, priority, created_at, id)
  where status in ('waiting', 'doing');
create index himjlean_tasks_group_idx on public.himjlean_tasks(project_id, status, priority, created_at, id);
create index himjlean_tasks_prod_idx on public.himjlean_tasks(project_id, dev_date desc, id) where status = 'prod';
create index himjlean_tasks_source_idx on public.himjlean_tasks(project_id, source_id) where source_id is not null;

alter table public.himjlean_tasks enable row level security;
revoke all on public.himjlean_tasks from public, anon, authenticated;
grant select on public.himjlean_tasks to authenticated;
grant insert (id, project_id, title, description, priority, estimate_minutes, requested_by, source_id) on public.himjlean_tasks to authenticated;
grant update (title, description, priority, estimate_minutes, requested_by, status, dev_date, spent_minutes, realised_by, result) on public.himjlean_tasks to authenticated;

create policy "Owner reads tasks" on public.himjlean_tasks
  for select to authenticated using (project_id in (select id from public.himjlean_projects));
create policy "Owner creates tasks" on public.himjlean_tasks
  for insert to authenticated with check (project_id in (select id from public.himjlean_projects));
create policy "Owner updates tasks" on public.himjlean_tasks
  for update to authenticated using (project_id in (select id from public.himjlean_projects))
  with check (project_id in (select id from public.himjlean_projects));

create function public.himjlean_check_task() returns trigger
language plpgsql set search_path = ''
as $$
declare
  owner uuid;
begin
  select o.owner_id into owner
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = new.project_id;

  if owner is null or (new.requested_by is not null and new.requested_by <> owner)
    or (new.realised_by is not null and new.realised_by <> owner) then
    raise exception 'Invalid task member or project' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.source_id is not null and not exists (
      select 1 from public.himjlean_tasks
      where id = new.source_id and project_id = new.project_id and status = 'prod'
    ) then
      raise exception 'Invalid follow-up source' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status = 'prod' then
    raise exception 'Delivered tasks are locked' using errcode = '42501';
  end if;

  if old.status = 'dev' and new.status in ('waiting', 'doing', 'abandoned') then
    new.previous_dev_date := old.dev_date;
    new.dev_date := null;
  elsif new.status in ('dev', 'prod') then
    new.dev_date := coalesce(new.dev_date, (now() at time zone 'Europe/Paris')::date);
  end if;

  new.version := old.version + 1;
  return new;
end;
$$;

revoke all on function public.himjlean_check_task() from public, anon, authenticated;
create trigger himjlean_task_guard before insert or update on public.himjlean_tasks
for each row execute function public.himjlean_check_task();
