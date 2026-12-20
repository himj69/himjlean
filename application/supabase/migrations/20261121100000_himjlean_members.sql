-- Organisations partagées : membres, rôles, organisations solo ou partagées et quotas.
-- Le Propriétaire reste porté par owner_id. Chaque membre, Propriétaire compris, a une ligne de membre.

alter table public.himjlean_organisations add column shared boolean not null default false;

create table public.himjlean_members (
  organisation_id uuid not null references public.himjlean_organisations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'reader')),
  email text not null default '',
  joined_at timestamptz not null default now(),
  -- Un membre parti garde sa ligne pour que son nom reste affiché, barré, sur ses tâches.
  left_at timestamptz,
  primary key (organisation_id, user_id)
);

create index himjlean_members_user_idx on public.himjlean_members(user_id) where left_at is null;
create unique index himjlean_members_one_owner_idx on public.himjlean_members(organisation_id) where role = 'owner';

insert into public.himjlean_members (organisation_id, user_id, role, email, joined_at)
select o.id, o.owner_id, 'owner', coalesce(u.email, ''), o.created_at
from public.himjlean_organisations o
join auth.users u on u.id = o.owner_id;

-- Limites de la V2, regroupées pour rester faciles à changer.
create function public.himjlean_limit(limit_name text) returns integer
language sql immutable set search_path = ''
as $$
  select case limit_name
    when 'solo_organisations' then 3
    when 'shared_organisations' then 2
    when 'members' then 10
    when 'pending_invitations' then 20
    when 'invitations_per_hour' then 10
    when 'seconds_between_invitations' then 60
  end;
$$;

-- Rôle du compte connecté dans une organisation, ou null s'il n'en est pas membre.
create function public.himjlean_role(organisation uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select role from public.himjlean_members
  where organisation_id = organisation and user_id = (select auth.uid()) and left_at is null;
$$;

create function public.himjlean_project_role(project uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.himjlean_projects p
  join public.himjlean_members m on m.organisation_id = p.organisation_id
  where p.id = project and m.user_id = (select auth.uid()) and m.left_at is null;
$$;

create function public.himjlean_owned_count(owner uuid, is_shared boolean) returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.himjlean_organisations
  where owner_id = owner and shared = is_shared;
$$;

revoke all on function public.himjlean_role(uuid), public.himjlean_project_role(uuid),
  public.himjlean_owned_count(uuid, boolean) from public, anon, authenticated;
grant execute on function public.himjlean_role(uuid), public.himjlean_project_role(uuid) to authenticated;

-- Toute création est solo. Une création directement partagée n'est possible que quand le quota solo est plein.
create function public.himjlean_check_organisation_quota() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  solo_count integer := public.himjlean_owned_count(new.owner_id, false);
  shared_count integer := public.himjlean_owned_count(new.owner_id, true);
begin
  if not new.shared and solo_count >= public.himjlean_limit('solo_organisations') then
    raise exception 'solo_quota' using errcode = 'HJ429';
  end if;
  if new.shared and solo_count < public.himjlean_limit('solo_organisations') then
    raise exception 'solo_first' using errcode = 'HJ429';
  end if;
  if new.shared and shared_count >= public.himjlean_limit('shared_organisations') then
    raise exception 'shared_quota' using errcode = 'HJ429';
  end if;
  return new;
end;
$$;

create function public.himjlean_add_owner_member() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.himjlean_members (organisation_id, user_id, role, email)
  select new.id, new.owner_id, 'owner', coalesce(u.email, '')
  from auth.users u where u.id = new.owner_id;
  return null;
end;
$$;

revoke all on function public.himjlean_check_organisation_quota(), public.himjlean_add_owner_member()
  from public, anon, authenticated;
create trigger himjlean_organisation_quota before insert on public.himjlean_organisations
for each row execute function public.himjlean_check_organisation_quota();
create trigger himjlean_organisation_owner after insert on public.himjlean_organisations
for each row execute function public.himjlean_add_owner_member();

-- Les accès passent de la propriété à l'appartenance et au rôle.
grant insert (name, shared) on public.himjlean_organisations to authenticated;

drop policy "Owner reads organisations" on public.himjlean_organisations;
drop policy "Owner creates organisations" on public.himjlean_organisations;
drop policy "Owner updates organisations" on public.himjlean_organisations;
drop policy "Owner deletes organisations" on public.himjlean_organisations;
create policy "Members read organisations" on public.himjlean_organisations
  for select to authenticated using (owner_id = (select auth.uid()) or public.himjlean_role(id) is not null);
create policy "Owner creates organisations" on public.himjlean_organisations
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owner updates organisations" on public.himjlean_organisations
  for update to authenticated using (public.himjlean_role(id) = 'owner') with check (public.himjlean_role(id) = 'owner');
create policy "Owner deletes organisations" on public.himjlean_organisations
  for delete to authenticated using (public.himjlean_role(id) = 'owner');

drop policy "Owner reads projects" on public.himjlean_projects;
drop policy "Owner creates projects" on public.himjlean_projects;
drop policy "Owner updates projects" on public.himjlean_projects;
drop policy "Owner deletes projects" on public.himjlean_projects;
create policy "Members read projects" on public.himjlean_projects
  for select to authenticated using (public.himjlean_role(organisation_id) is not null);
create policy "Owner creates projects" on public.himjlean_projects
  for insert to authenticated with check (public.himjlean_role(organisation_id) = 'owner');
create policy "Editors update projects" on public.himjlean_projects
  for update to authenticated using (public.himjlean_role(organisation_id) in ('owner', 'admin'))
  with check (public.himjlean_role(organisation_id) in ('owner', 'admin'));
create policy "Owner deletes projects" on public.himjlean_projects
  for delete to authenticated using (public.himjlean_role(organisation_id) = 'owner');

-- Le déclencheur des tâches précise ensuite ce qu'un Reader peut modifier.
drop policy "Owner reads tasks" on public.himjlean_tasks;
drop policy "Owner creates tasks" on public.himjlean_tasks;
drop policy "Owner updates tasks" on public.himjlean_tasks;
drop policy "Owner deletes tasks" on public.himjlean_tasks;
create policy "Members read tasks" on public.himjlean_tasks
  for select to authenticated using (public.himjlean_project_role(project_id) is not null);
create policy "Editors create tasks" on public.himjlean_tasks
  for insert to authenticated with check (public.himjlean_project_role(project_id) in ('owner', 'admin'));
create policy "Members update tasks" on public.himjlean_tasks
  for update to authenticated using (public.himjlean_project_role(project_id) is not null)
  with check (public.himjlean_project_role(project_id) is not null);
create policy "Editors delete tasks" on public.himjlean_tasks
  for delete to authenticated using (public.himjlean_project_role(project_id) in ('owner', 'admin'));

-- Les réponses d'un Admin passent par les suggestions de cadrage.
drop policy "Owner reads cadrage" on public.himjlean_cadrage_answers;
drop policy "Owner creates cadrage" on public.himjlean_cadrage_answers;
drop policy "Owner updates cadrage" on public.himjlean_cadrage_answers;
create policy "Members read cadrage" on public.himjlean_cadrage_answers
  for select to authenticated using (public.himjlean_project_role(project_id) is not null);
create policy "Owner creates cadrage" on public.himjlean_cadrage_answers
  for insert to authenticated with check (public.himjlean_project_role(project_id) = 'owner');
create policy "Owner updates cadrage" on public.himjlean_cadrage_answers
  for update to authenticated using (public.himjlean_project_role(project_id) = 'owner')
  with check (public.himjlean_project_role(project_id) = 'owner');

alter table public.himjlean_members enable row level security;
revoke all on public.himjlean_members from public, anon, authenticated;
grant select on public.himjlean_members to authenticated;
create policy "Members read their team" on public.himjlean_members
  for select to authenticated using (public.himjlean_role(organisation_id) is not null);
create policy "Web session only" on public.himjlean_members as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

-- Liste des organisations de l'espace : rôle, membres actifs, projets et pastille rouge.
create function public.himjlean_my_organisations() returns table (
  id uuid, name text, shared boolean, role text, member_count integer, project_count integer, alert text
)
language sql stable security invoker set search_path = ''
as $$
  select o.id, o.name, o.shared, m.role,
    (select count(*)::integer from public.himjlean_members a where a.organisation_id = o.id and a.left_at is null),
    (select count(*)::integer from public.himjlean_projects p where p.organisation_id = o.id),
    case
      when not o.shared then null
      when (select count(*) from public.himjlean_members a where a.organisation_id = o.id and a.left_at is null) > 1 then null
      when exists (select 1 from public.himjlean_members a where a.organisation_id = o.id and a.left_at is not null) then 'member_left'
      else 'no_member'
    end
  from public.himjlean_organisations o
  join public.himjlean_members m on m.organisation_id = o.id and m.user_id = (select auth.uid()) and m.left_at is null
  order by o.name;
$$;

revoke all on function public.himjlean_my_organisations() from public, anon;
grant execute on function public.himjlean_my_organisations() to authenticated;

