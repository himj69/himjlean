\set ON_ERROR_STOP on
-- Organisations partagées : invitations, rôles, règles du Reader, notifications, suggestions et quotas.
-- A Propriétaire, B Admin, C Reader, D extérieur.
begin;

insert into auth.users (id, email) values
 ('a2000000-0000-4000-8000-00000000000a', 'a@v2.test'),
 ('a2000000-0000-4000-8000-00000000000b', 'b@v2.test'),
 ('a2000000-0000-4000-8000-00000000000c', 'c@v2.test'),
 ('a2000000-0000-4000-8000-00000000000d', 'd@v2.test');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-00000000000a', 'Équipe V2');
insert into public.himjlean_projects (id, organisation_id, name) values
 ('e2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'Projet V2');

create temporary table v2_tokens (person text primary key, token text);
grant all on v2_tokens to authenticated;

-- Le Propriétaire invite B en Admin puis, une minute plus tard, C en Reader.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
declare sent jsonb;
begin
  sent := public.himjlean_create_invitation('d2000000-0000-4000-8000-000000000001', ' B@v2.test ', 'admin');
  if sent->>'token' is null or sent->>'email' <> 'b@v2.test' then raise exception 'Invitation not created: %', sent; end if;
  insert into v2_tokens values ('b', sent->>'token');
  sent := public.himjlean_create_invitation('d2000000-0000-4000-8000-000000000001', 'c@v2.test', 'reader');
  if sent->>'error' is distinct from 'rate_limit' then raise exception 'Invitations must wait 60 seconds: %', sent; end if;
end $$;
reset role;
update public.himjlean_invitations set sent_at = now() - interval '2 minutes';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
declare sent jsonb;
begin
  sent := public.himjlean_create_invitation('d2000000-0000-4000-8000-000000000001', 'c@v2.test', 'reader');
  insert into v2_tokens values ('c', sent->>'token');
  if (select shared from public.himjlean_organisations where id = 'd2000000-0000-4000-8000-000000000001')
  then raise exception 'An invitation alone must keep the organisation solo'; end if;
end $$;

-- B accepte : l'organisation devient partagée. D ne peut pas utiliser le lien de C.
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000b"}';
do $$
begin
  if public.himjlean_respond_invitation((select token from v2_tokens where person = 'b'), true)->>'role' <> 'admin'
  then raise exception 'B must join as admin'; end if;
  if not (select shared from public.himjlean_organisations where id = 'd2000000-0000-4000-8000-000000000001')
  then raise exception 'The organisation must become shared'; end if;
  if not exists (select 1 from public.himjlean_notifications where kind = 'welcome')
  then raise exception 'B must be welcomed'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000d"}';
do $$
begin
  if public.himjlean_respond_invitation((select token from v2_tokens where person = 'c'), true)->>'error' <> 'wrong_email'
  then raise exception 'An invitation belongs to its address'; end if;
  if exists (select 1 from public.himjlean_organisations) or exists (select 1 from public.himjlean_tasks)
  then raise exception 'An outsider must not read the organisation'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000c"}';
do $$
begin
  perform public.himjlean_respond_invitation((select token from v2_tokens where person = 'c'), true);
  if public.himjlean_role('d2000000-0000-4000-8000-000000000001') <> 'reader' then raise exception 'C must be reader'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if (select count(*) from public.himjlean_notifications where kind = 'invitation_accepted') <> 2
  then raise exception 'The owner must hear about both acceptances'; end if;
  insert into public.himjlean_tasks (id, project_id, title, realised_by) values
   ('f2000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'Tâche de C', 'a2000000-0000-4000-8000-00000000000c'),
   ('f2000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000001', 'Tâche de B', 'a2000000-0000-4000-8000-00000000000b');
  if (select requested_by from public.himjlean_tasks where id = 'f2000000-0000-4000-8000-000000000001')
    <> 'a2000000-0000-4000-8000-00000000000a' then raise exception 'Requested by defaults to the author'; end if;
end $$;

-- Le Reader fait avancer sa tâche, sans créer, supprimer, abandonner ni revenir après dev.
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000c"}';
do $$
declare attempt text;
begin
  if not exists (select 1 from public.himjlean_notifications where kind = 'task_assigned' and task_id = 'f2000000-0000-4000-8000-000000000001')
  then raise exception 'C must hear about the assignment'; end if;
  update public.himjlean_tasks set status = 'doing' where id = 'f2000000-0000-4000-8000-000000000001';
  update public.himjlean_tasks set spent_minutes = 30 where id = 'f2000000-0000-4000-8000-000000000001';
  update public.himjlean_tasks set result = 'Fait' where id = 'f2000000-0000-4000-8000-000000000001';
  foreach attempt in array array[
    'update public.himjlean_tasks set status = ''abandoned'' where id = ''f2000000-0000-4000-8000-000000000001''',
    'update public.himjlean_tasks set title = ''Renommée'' where id = ''f2000000-0000-4000-8000-000000000001''',
    'update public.himjlean_tasks set status = ''doing'' where id = ''f2000000-0000-4000-8000-000000000002''',
    'insert into public.himjlean_tasks (id, project_id, title) values (gen_random_uuid(), ''e2000000-0000-4000-8000-000000000001'', ''Interdite'')'
  ] loop
    begin
      execute attempt;
      raise exception 'Reader must not run: %', attempt;
    exception when sqlstate 'HJ403' or insufficient_privilege then null;
    end;
  end loop;
  delete from public.himjlean_tasks where id = 'f2000000-0000-4000-8000-000000000001';
  update public.himjlean_tasks set status = 'dev' where id = 'f2000000-0000-4000-8000-000000000001';
  begin
    update public.himjlean_tasks set status = 'doing' where id = 'f2000000-0000-4000-8000-000000000001';
    raise exception 'Reader must not leave dev';
  exception when sqlstate 'HJ403' then null;
  end;
end $$;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
declare updated jsonb;
begin
  if not exists (select 1 from public.himjlean_tasks where id = 'f2000000-0000-4000-8000-000000000001')
  then raise exception 'Reader must not delete'; end if;
  select payload into updated from public.himjlean_notifications where kind = 'task_updated';
  if (select count(*) from public.himjlean_notifications where kind = 'task_updated') <> 1
    or updated->'fields' <> '["result", "spent_minutes"]'::jsonb
  then raise exception 'Reader changes must merge into one notification without the start: %', updated; end if;
  if not exists (select 1 from public.himjlean_notifications where kind = 'task_dev')
  then raise exception 'The dev transition must notify the creator'; end if;
  if (select updated_by from public.himjlean_tasks where id = 'f2000000-0000-4000-8000-000000000001')
    <> 'a2000000-0000-4000-8000-00000000000c' then raise exception 'The last editor must be kept'; end if;
end $$;

-- L'Admin crée et supprime des tâches, propose au cadrage, mais ne crée pas de projet.
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000b"}';
do $$
begin
  insert into public.himjlean_tasks (id, project_id, title) values
   ('f2000000-0000-4000-8000-000000000003', 'e2000000-0000-4000-8000-000000000001', 'Tâche jetable');
  delete from public.himjlean_tasks where id = 'f2000000-0000-4000-8000-000000000003';
  if exists (select 1 from public.himjlean_tasks where id = 'f2000000-0000-4000-8000-000000000003')
  then raise exception 'Admin must delete tasks'; end if;
  begin
    insert into public.himjlean_projects (organisation_id, name) values ('d2000000-0000-4000-8000-000000000001', 'Interdit');
    raise exception 'Admin must not create projects';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.himjlean_cadrage_answers (project_id, question_id, answer) values ('e2000000-0000-4000-8000-000000000001', 1, 'Directe');
    raise exception 'Admin must not answer directly';
  exception when insufficient_privilege or sqlstate 'HJ403' then null;
  end;
  insert into public.himjlean_cadrage_suggestions (project_id, question_id, answer) values
   ('e2000000-0000-4000-8000-000000000001', 1, 'Proposée'),
   ('e2000000-0000-4000-8000-000000000001', 2, 'Seconde');
end $$;

set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if public.himjlean_apply_cadrage_suggestion('e2000000-0000-4000-8000-000000000001', 1::smallint, 'a2000000-0000-4000-8000-00000000000b')->>'answer' <> 'Proposée'
  then raise exception 'The owner must apply a suggestion'; end if;
  perform public.himjlean_set_member_role('d2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-00000000000b', 'reader');
  if exists (select 1 from public.himjlean_cadrage_suggestions)
  then raise exception 'A demoted admin loses pending suggestions'; end if;
  perform public.himjlean_remove_member('d2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-00000000000c');
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.himjlean_notifications where kind = 'member_removed'
    and recipient_id = 'a2000000-0000-4000-8000-00000000000c' and organisation_id is null)
  then raise exception 'The removed member gets a general notification'; end if;
  if not exists (select 1 from public.himjlean_notifications where kind = 'member_left'
    and recipient_id = 'a2000000-0000-4000-8000-00000000000b')
  then raise exception 'Remaining members hear about the departure'; end if;
  if not exists (select 1 from public.himjlean_notifications where kind = 'role_changed'
    and recipient_id = 'a2000000-0000-4000-8000-00000000000b')
  then raise exception 'The demoted member hears about the role change'; end if;
end $$;

-- Quotas : trois solo, deux partagées, retour automatique en solo quand une place se libère.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
begin
  insert into public.himjlean_organisations (name) values ('Solo 1');
  insert into public.himjlean_organisations (name) values ('Solo 2');
  begin
    insert into public.himjlean_organisations (name, shared) values ('Partagée trop tôt', true);
    raise exception 'A shared organisation needs a full solo quota';
  exception when sqlstate 'HJ429' then null;
  end;
  insert into public.himjlean_organisations (name) values ('Solo 3');
  begin
    insert into public.himjlean_organisations (name) values ('Solo 4');
    raise exception 'The solo quota is three';
  exception when sqlstate 'HJ429' then null;
  end;
  insert into public.himjlean_organisations (name, shared) values ('Partagée directe', true);
  if (select alert from public.himjlean_my_organisations() where name = 'Partagée directe') <> 'no_member'
  then raise exception 'A shared organisation without guest shows the red badge'; end if;
end $$;
reset role;
-- Toutes les organisations de ce test partagent le même now() de transaction : on force un ordre de création net
-- pour vérifier que c'est bien la plus ancienne organisation esseulée qui revient en solo.
update public.himjlean_organisations set created_at = now() - interval '1 day'
where id = 'd2000000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a2000000-0000-4000-8000-00000000000a"}';
do $$
begin
  -- B part : l'équipe V2 reste partagée tant que le quota solo est plein.
  perform public.himjlean_remove_member('d2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-00000000000b');
  if not (select shared from public.himjlean_organisations where id = 'd2000000-0000-4000-8000-000000000001')
  then raise exception 'A full solo quota keeps the organisation shared'; end if;
  if (select alert from public.himjlean_my_organisations() where id = 'd2000000-0000-4000-8000-000000000001') <> 'member_left'
  then raise exception 'The departure shows the red badge'; end if;

  delete from public.himjlean_organisations where name = 'Solo 1';
  if (select shared from public.himjlean_organisations where id = 'd2000000-0000-4000-8000-000000000001')
  then raise exception 'A free solo place brings the oldest lonely shared organisation back to solo'; end if;
  if not exists (select 1 from public.himjlean_notifications where kind = 'organisation_solo')
  then raise exception 'The owner hears about the return to solo'; end if;
end $$;

rollback;

