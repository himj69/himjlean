\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
 ('a0000000-0000-4000-8000-000000000001'),
 ('a0000000-0000-4000-8000-000000000002');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Organisation de test'),
 ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'Organisation voisine');
insert into public.himjlean_projects (id, organisation_id, name) values
 ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Projet de test'),
 ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Projet jetable');
insert into public.himjlean_tasks (id, project_id, created_by, title, status) values
 ('f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'En attente', 'waiting'),
 ('f0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'En cours', 'doing'),
 ('f0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Abandonnée', 'abandoned'),
 ('f0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Validée en dev', 'dev'),
 ('f0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Validée en prod', 'prod'),
 ('f0000000-0000-4000-8000-000000000006', 'e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Livrée du projet jetable', 'prod');
insert into public.himjlean_tasks (id, project_id, created_by, title, status, source_id) values
 ('f0000000-0000-4000-8000-000000000007', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Suivi', 'waiting', 'f0000000-0000-4000-8000-000000000004');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001"}';

do $$
begin
  delete from public.himjlean_tasks where id in (
    'f0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000002',
    'f0000000-0000-4000-8000-000000000003');
  if exists (select 1 from public.himjlean_tasks where id in (
    'f0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000002',
    'f0000000-0000-4000-8000-000000000003'))
  then raise exception 'Active and abandoned tasks must be deletable'; end if;
end $$;

do $$
declare locked text;
begin
  foreach locked in array array['f0000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000005'] loop
    begin
      delete from public.himjlean_tasks where id = locked::uuid;
      raise exception 'Delivered tasks must not be deletable';
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002"}';
do $$
begin
  delete from public.himjlean_tasks where id = 'f0000000-0000-4000-8000-000000000007';
  delete from public.himjlean_projects where id = 'e0000000-0000-4000-8000-000000000001';
  delete from public.himjlean_organisations where id = 'd0000000-0000-4000-8000-000000000001';
end $$;

reset role;
do $$
begin
  if not exists (select 1 from public.himjlean_tasks where id = 'f0000000-0000-4000-8000-000000000007')
    or not exists (select 1 from public.himjlean_projects where id = 'e0000000-0000-4000-8000-000000000001')
    or not exists (select 1 from public.himjlean_organisations where id = 'd0000000-0000-4000-8000-000000000001')
  then raise exception 'Another account must not delete anything'; end if;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001"}';

do $$
begin
  update public.himjlean_tasks set status = 'waiting' where id = 'f0000000-0000-4000-8000-000000000004';
  delete from public.himjlean_tasks where id = 'f0000000-0000-4000-8000-000000000004';
  if not exists (select 1 from public.himjlean_tasks
    where id = 'f0000000-0000-4000-8000-000000000007' and source_id is null)
  then raise exception 'A follow-up must survive its deleted source without a link'; end if;
end $$;

do $$
begin
  delete from public.himjlean_projects where id = 'e0000000-0000-4000-8000-000000000002';
  if exists (select 1 from public.himjlean_tasks where id = 'f0000000-0000-4000-8000-000000000006')
  then raise exception 'Deleting a project must carry away its delivered tasks'; end if;
end $$;

do $$
begin
  delete from public.himjlean_organisations where id = 'd0000000-0000-4000-8000-000000000001';
  if exists (select 1 from public.himjlean_projects where id = 'e0000000-0000-4000-8000-000000000001')
  then raise exception 'Deleting an organisation must carry away its projects'; end if;
end $$;

rollback;
