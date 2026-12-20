\set ON_ERROR_STOP on
-- Équipe : révocation, refus, renvoi, limites d'invitation, départ, retrait d'un Admin et suppression partagée.
-- A Propriétaire, B Admin, C invitée qui refuse, D extérieur.
begin;

insert into auth.users (id, email) values
 ('a3000000-0000-4000-8000-00000000000a', 'a@team.test'),
 ('a3000000-0000-4000-8000-00000000000b', 'b@team.test'),
 ('a3000000-0000-4000-8000-00000000000c', 'c@team.test'),
 ('a3000000-0000-4000-8000-00000000000d', 'd@team.test');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-00000000000a', 'Équipe test');
insert into public.himjlean_projects (id, organisation_id, name) values
 ('e3000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001', 'Projet test');

create temporary table team_tokens (person text primary key, token text, invitation uuid);
grant all on team_tokens to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
declare sent jsonb;
begin
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'pas-une-adresse', 'reader')->>'error' <> 'invalid_email'
  then raise exception 'Invalid addresses are refused'; end if;
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'b@team.test', 'owner')->>'error' <> 'invalid_role'
  then raise exception 'Nobody is invited as owner'; end if;
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'a@team.test', 'admin')->>'error' <> 'already_member'
  then raise exception 'Members cannot be invited again'; end if;
  sent := public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'b@team.test', 'admin');
  insert into team_tokens values ('b', sent->>'token', (sent->>'id')::uuid);
end $$;

-- Le renvoi respecte le délai de 60 secondes puis remplace le lien.
do $$
begin
  if public.himjlean_resend_invitation((select invitation from team_tokens where person = 'b'))->>'error' <> 'rate_limit'
  then raise exception 'Resending must wait 60 seconds'; end if;
end $$;
reset role;
update public.himjlean_invitations set sent_at = now() - interval '2 minutes';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
declare sent jsonb; previous text := (select token from team_tokens where person = 'b');
begin
  sent := public.himjlean_resend_invitation((select invitation from team_tokens where person = 'b'));
  if sent->>'token' is null or sent->>'token' = previous then raise exception 'Resending replaces the link: %', sent; end if;
  if public.himjlean_invitation(previous) is not null then raise exception 'The old link must stop working'; end if;
  update team_tokens set token = sent->>'token' where person = 'b';
end $$;

-- Un Admin ne gère pas l'équipe. Un extérieur ne lit pas les invitations.
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000b"}';
do $$
begin
  if public.himjlean_respond_invitation((select token from team_tokens where person = 'b'), true)->>'role' <> 'admin'
  then raise exception 'B must join as admin'; end if;
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'd@team.test', 'reader')->>'error' <> 'forbidden'
  then raise exception 'Admins cannot invite'; end if;
  if public.himjlean_set_member_role('d3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-00000000000a', 'reader')->>'error' <> 'forbidden'
  then raise exception 'Admins cannot change roles'; end if;
  if exists (select 1 from public.himjlean_invitations) then raise exception 'Only the owner reads invitations'; end if;
  insert into public.himjlean_cadrage_suggestions (project_id, question_id, answer)
  values ('e3000000-0000-4000-8000-000000000001', 3, 'Suggestion de B');
end $$;

-- Refus, révocation et lien déjà utilisé.
reset role;
update public.himjlean_invitations set sent_at = now() - interval '2 minutes';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
declare sent jsonb;
begin
  sent := public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'c@team.test', 'reader');
  insert into team_tokens values ('c', sent->>'token', (sent->>'id')::uuid);
end $$;
reset role;
update public.himjlean_invitations set sent_at = now() - interval '2 minutes';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
declare sent jsonb;
begin
  sent := public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'd@team.test', 'reader');
  insert into team_tokens values ('d', sent->>'token', (sent->>'id')::uuid);
  perform public.himjlean_revoke_invitation((sent->>'id')::uuid);
end $$;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000c"}';
do $$
begin
  if public.himjlean_respond_invitation((select token from team_tokens where person = 'c'), false)->>'declined' <> 'true'
  then raise exception 'C must be able to decline'; end if;
  if public.himjlean_respond_invitation((select token from team_tokens where person = 'c'), true)->>'error' <> 'invitation_unavailable'
  then raise exception 'A declined link cannot be used again'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000d"}';
do $$
begin
  if public.himjlean_respond_invitation((select token from team_tokens where person = 'd'), true)->>'error' <> 'invitation_unavailable'
  then raise exception 'A revoked link cannot be used'; end if;
  if public.himjlean_invitation((select token from team_tokens where person = 'd'))->>'status' <> 'revoked'
  then raise exception 'The invitation page shows the revocation'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if not exists (select 1 from public.himjlean_notifications where kind = 'invitation_declined')
  then raise exception 'The owner hears about the refusal'; end if;
end $$;

-- Limites d'envoi : dix invitations par heure, puis vingt invitations en attente et dix membres.
reset role;
update public.himjlean_invitations set sent_at = now() - interval '2 hours';
insert into public.himjlean_invitations (organisation_id, email, role, token_hash, invited_by, sent_at)
select 'd3000000-0000-4000-8000-000000000001', 'heure' || n || '@team.test', 'reader',
  sha256(convert_to('heure' || n, 'UTF8')), 'a3000000-0000-4000-8000-00000000000a', now() - interval '10 minutes'
from generate_series(1, 10) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'onze@team.test', 'reader')->>'error' <> 'hourly_limit'
  then raise exception 'Ten invitations per hour'; end if;
end $$;
reset role;
update public.himjlean_invitations set sent_at = now() - interval '2 hours';
insert into public.himjlean_invitations (organisation_id, email, role, token_hash, invited_by, sent_at)
select 'd3000000-0000-4000-8000-000000000001', 'attente' || n || '@team.test', 'reader',
  sha256(convert_to('attente' || n, 'UTF8')), 'a3000000-0000-4000-8000-00000000000a', now() - interval '2 hours'
from generate_series(1, 10) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'vingt-et-un@team.test', 'reader')->>'error' <> 'pending_limit'
  then raise exception 'Twenty pending invitations at most'; end if;
end $$;
reset role;
insert into auth.users (id, email)
select ('a3100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'membre' || n || '@team.test' from generate_series(1, 8) n;
insert into public.himjlean_members (organisation_id, user_id, role, email)
select 'd3000000-0000-4000-8000-000000000001', ('a3100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'reader', 'membre' || n || '@team.test'
from generate_series(1, 8) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if public.himjlean_create_invitation('d3000000-0000-4000-8000-000000000001', 'onzieme@team.test', 'reader')->>'error' <> 'member_limit'
  then raise exception 'Ten members at most'; end if;
end $$;

-- Départ volontaire d'un Reader, puis retrait de l'Admin qui perd sa suggestion.
set local request.jwt.claims = '{"sub":"a3100000-0000-4000-8000-000000000001"}';
do $$
begin
  if public.himjlean_leave_organisation('d3000000-0000-4000-8000-000000000001')->>'left' <> 'true'
  then raise exception 'A reader can leave'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a3000000-0000-4000-8000-00000000000a"}';
do $$
begin
  if public.himjlean_leave_organisation('d3000000-0000-4000-8000-000000000001')->>'error' <> 'forbidden'
  then raise exception 'The owner cannot leave'; end if;
  if not exists (select 1 from public.himjlean_notifications where kind = 'member_left')
  then raise exception 'The owner hears about the departure'; end if;
  perform public.himjlean_remove_member('d3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-00000000000b');
  if exists (select 1 from public.himjlean_cadrage_suggestions)
  then raise exception 'A removed admin loses pending suggestions'; end if;
  if (select left_at from public.himjlean_members where user_id = 'a3000000-0000-4000-8000-00000000000b') is null
  then raise exception 'A removed member keeps a row for display'; end if;
end $$;

-- La suppression d'une organisation partagée prévient les autres membres par une notification générale.
do $$
begin
  delete from public.himjlean_organisations where id = 'd3000000-0000-4000-8000-000000000001';
end $$;
reset role;
do $$
begin
  if (select count(*) from public.himjlean_notifications where kind = 'organisation_deleted' and organisation_id is null) <> 7
  then raise exception 'The seven remaining members get a general notification'; end if;
  if exists (select 1 from public.himjlean_notifications where kind = 'organisation_deleted'
    and recipient_id = 'a3000000-0000-4000-8000-00000000000a')
  then raise exception 'The owner is not notified of their own deletion'; end if;
end $$;

rollback;

