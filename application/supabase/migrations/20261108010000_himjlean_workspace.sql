create table public.himjlean_organisations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.himjlean_projects (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.himjlean_organisations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  summary text check (char_length(summary) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index himjlean_organisations_owner_idx on public.himjlean_organisations(owner_id);
create index himjlean_projects_organisation_idx on public.himjlean_projects(organisation_id);

alter table public.himjlean_organisations enable row level security;
alter table public.himjlean_projects enable row level security;

revoke all on public.himjlean_organisations, public.himjlean_projects from public, anon, authenticated;
grant select on public.himjlean_organisations, public.himjlean_projects to authenticated;
grant insert (name), update (name) on public.himjlean_organisations to authenticated;
grant insert (organisation_id, name, summary), update (name, summary) on public.himjlean_projects to authenticated;

create policy "Owner reads organisations" on public.himjlean_organisations
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owner creates organisations" on public.himjlean_organisations
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owner updates organisations" on public.himjlean_organisations
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "Owner reads projects" on public.himjlean_projects
  for select to authenticated using (organisation_id in (select id from public.himjlean_organisations));
create policy "Owner creates projects" on public.himjlean_projects
  for insert to authenticated with check (organisation_id in (select id from public.himjlean_organisations));
create policy "Owner updates projects" on public.himjlean_projects
  for update to authenticated using (organisation_id in (select id from public.himjlean_organisations))
  with check (organisation_id in (select id from public.himjlean_organisations));

create function public.himjlean_touch_project() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger himjlean_project_updated before update on public.himjlean_projects
for each row execute function public.himjlean_touch_project();
