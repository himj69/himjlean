\set ON_ERROR_STOP on
-- MCP en équipe : rôle visible, membres désignés par e-mail, suggestions, équipe, invitations et notifications.
-- A Propriétaire, B Admin, C Reader, D extérieur.
begin;

insert into auth.users (id, email) values
 ('a4000000-0000-4000-8000-00000000000a', 'a@mcp.test'),
 ('a4000000-0000-4000-8000-00000000000b', 'b@mcp.test'),
 ('a4000000-0000-4000-8000-00000000000c', 'c@mcp.test'),
 ('a4000000-0000-4000-8000-00000000000d', 'd@mcp.test');
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method)
values ('b4000000-0000-4000-8000-000000000001', 'manual', 'http://localhost/callback', 'authorization_code', 'public', 'none');
insert into auth.sessions (id, user_id, oauth_client_id) values
 ('c4000000-0000-4000-8000-00000000000a', 'a4000000-0000-4000-8000-00000000000a', 'b4000000-0000-4000-8000-000000000001'),
 ('c4000000-0000-4000-8000-00000000000b', 'a4000000-0000-4000-8000-00000000000b', 'b4000000-0000-4000-8000-000000000001'),
 ('c4000000-0000-4000-8000-00000000000c', 'a4000000-0000-4000-8000-00000000000c', 'b4000000-0000-4000-8000-000000000001');
insert into public.himjlean_mcp_clients (client_id, audience) values
 ('b4000000-0000-4000-8000-000000000001', 'http://127.0.0.1:3100/mcp');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d4000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-00000000000a', 'Équipe MCP');
insert into public.himjlean_projects (id, organisation_id, name) values
 ('e4000000-0000-4000-8000-000000000001', 'd4000000-0000-4000-8000-000000000001', 'Projet MCP');
insert into public.himjlean_members (organisation_id, user_id, role, email) values
 ('d4000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-00000000000b', 'admin', 'b@mcp.test'),
 ('d4000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-00000000000c', 'reader', 'c@mcp.test');
update public.himjlean_organisations set shared = true where id = 'd4000000-0000-4000-8000-000000000001';

-- Propriétaire : rôle, équipe, invitations, tâche attribuée et filtres par personne.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a4000000-0000-4000-8000-00000000000a","client_id":"b4000000-0000-4000-8000-000000000001","session_id":"c4000000-0000-4000-8000-00000000000a","aud":"http://127.0.0.1:3100/mcp"}';
do $$
declare organisations jsonb; team jsonb; selected jsonb; created jsonb; listed jsonb;
begin
  organisations := public.himjlean_mcp_list_organisations();
  if organisations->0->>'role' <> 'owner' or (organisations->0->>'shared')::boolean is not true
    or (organisations->0->>'member_count')::int <> 3
  then raise exception 'Organisations carry role, sharing and member count: %', organisations; end if;

  selected := public.himjlean_mcp_select_project('e4000000-0000-4000-8000-000000000001');
  if selected->>'role' <> 'owner' then raise exception 'The selection carries the role'; end if;

  team := public.himjlean_mcp_get_team();
  if jsonb_array_length(team->'members') <> 3 or team->'members'->0->>'role' <> 'owner'
    or jsonb_typeof(team->'invitations') <> 'array'
  then raise exception 'The owner reads the team and its invitations: %', team; end if;

  if public.himjlean_mcp_invite_member('d@mcp.test', 'reader')->>'token' is null
  then raise exception 'The owner invites through the MCP'; end if;
  if public.himjlean_mcp_revoke_invitation('D@mcp.test ')->>'revoked' is distinct from 'true'
  then raise exception 'Invitations are revoked by address'; end if;
  if public.himjlean_mcp_resend_invitation('d@mcp.test')->>'error' <> 'not_found'
  then raise exception 'A revoked invitation cannot be resent'; end if;

  if public.himjlean_mcp_create_task('f4000000-0000-4000-8000-000000000009', 'Inconnue', null, 4, null, null, null, null, 'x@mcp.test')->>'error' <> 'unknown_member'
  then raise exception 'Unknown members are refused'; end if;
  created := public.himjlean_mcp_create_task('f4000000-0000-4000-8000-000000000001', 'Pour C', null, 2, null, null, null, null, 'c@mcp.test');
  if created->>'realised_by' <> 'c@mcp.test' or created->>'requested_by' <> 'a@mcp.test' or created->>'created_by' <> 'a@mcp.test'
  then raise exception 'People are shown by address: %', created; end if;
  perform public.himjlean_mcp_create_task('f4000000-0000-4000-8000-000000000002', 'Sans personne');

  listed := public.himjlean_mcp_list_tasks(assigned_by_me => true);
  if jsonb_array_length(listed->'tasks') <> 1 or listed->>'my_role' <> 'owner'
  then raise exception 'Assigned by me lists the task given to C: %', listed; end if;
  listed := public.himjlean_mcp_list_tasks(realised_by_member => 'C@mcp.test');
  if jsonb_array_length(listed->'tasks') <> 1 then raise exception 'Realised by filters by address'; end if;
  if public.himjlean_mcp_list_tasks(created_by_member => 'x@mcp.test')->>'error' <> 'unknown_member'
  then raise exception 'Unknown filter members are refused'; end if;

  if public.himjlean_mcp_update_task('f4000000-0000-4000-8000-000000000002', 1, '{"realised_by":"b@mcp.test"}')->>'realised_by' <> 'b@mcp.test'
  then raise exception 'Updating assigns by address'; end if;
  if public.himjlean_mcp_update_task('f4000000-0000-4000-8000-000000000002', 2, '{"realised_by":"x@mcp.test"}')->>'error' <> 'unknown_member'
  then raise exception 'Updating refuses unknown members'; end if;

  if public.himjlean_mcp_set_member_role('b@mcp.test', 'reader')->>'error' is not null
    or public.himjlean_mcp_set_member_role('b@mcp.test', 'admin')->>'error' is not null
  then raise exception 'The owner changes roles by address'; end if;
end $$;

-- Admin : pas d'invitation, réponse au cadrage enregistrée comme suggestion.
set local request.jwt.claims = '{"sub":"a4000000-0000-4000-8000-00000000000b","client_id":"b4000000-0000-4000-8000-000000000001","session_id":"c4000000-0000-4000-8000-00000000000b","aud":"http://127.0.0.1:3100/mcp"}';
do $$
declare saved jsonb;
begin
  perform public.himjlean_mcp_select_project('e4000000-0000-4000-8000-000000000001');
  if public.himjlean_mcp_get_team()->'invitations' <> 'null'::jsonb then raise exception 'Only the owner reads invitations'; end if;
  if public.himjlean_mcp_invite_member('d@mcp.test', 'reader')->>'error' <> 'forbidden'
  then raise exception 'Admins cannot invite'; end if;
  if public.himjlean_mcp_remove_member('c@mcp.test')->>'error' <> 'forbidden'
  then raise exception 'Admins cannot remove members'; end if;
  if public.himjlean_mcp_revoke_invitation('x@mcp.test')->>'error' <> 'forbidden'
    or public.himjlean_mcp_resend_invitation('x@mcp.test')->>'error' <> 'forbidden'
  then raise exception 'Admins get a role refusal on invitations'; end if;
  saved := public.himjlean_mcp_save_cadrage_answers('[{"question_id":3,"answer":"Proposition de B"}]');
  if saved->'results'->0->>'status' <> 'suggested' then raise exception 'An admin suggests: %', saved; end if;
  if public.himjlean_mcp_review_cadrage_suggestion(3::smallint, 'b@mcp.test', 'apply')->>'error' <> 'forbidden_role'
  then raise exception 'Only the owner reviews suggestions'; end if;
end $$;

-- Reader : pas de cadrage, notifications listées sans être lues, puis marquées.
set local request.jwt.claims = '{"sub":"a4000000-0000-4000-8000-00000000000c","client_id":"b4000000-0000-4000-8000-000000000001","session_id":"c4000000-0000-4000-8000-00000000000c","aud":"http://127.0.0.1:3100/mcp"}';
do $$
declare listed jsonb;
begin
  perform public.himjlean_mcp_select_project('e4000000-0000-4000-8000-000000000001');
  if public.himjlean_mcp_save_cadrage_answers('[{"question_id":3,"answer":"Non"}]')->>'error' <> 'forbidden_role'
  then raise exception 'Readers cannot answer the cadrage'; end if;
  listed := public.himjlean_mcp_list_notifications();
  if (listed->>'unread_total')::int < 1 or (listed->>'unread_in_selected_project')::int < 1
    or listed->>'selected_project_name' <> 'Projet MCP'
    or not exists (select 1 from jsonb_array_elements(listed->'notifications') n where n->>'kind' = 'task_assigned' and n->>'actor_email' = 'a@mcp.test')
  then raise exception 'C is told about the assigned task: %', listed; end if;
  if (public.himjlean_mcp_list_notifications()->>'unread_total')::int <> (listed->>'unread_total')::int
  then raise exception 'Listing does not mark as read'; end if;
  if public.himjlean_mcp_list_notifications(scope => 'other')->>'error' <> 'invalid_value'
  then raise exception 'Unknown scopes are refused'; end if;
  if (public.himjlean_mcp_mark_notifications_read(mark_all => true)->>'marked')::int < 1
  then raise exception 'Marking all reads every unread notification'; end if;
  if (public.himjlean_mcp_list_notifications()->>'unread_total')::int <> 0
  then raise exception 'Nothing stays unread after marking all'; end if;
end $$;

-- Pagination des notifications par 20.
reset role;
insert into public.himjlean_notifications (recipient_id, kind, organisation_id, updated_at)
select 'a4000000-0000-4000-8000-00000000000c', 'member_joined', 'd4000000-0000-4000-8000-000000000001', now() - (n || ' minutes')::interval
from generate_series(1, 25) n;
set local role authenticated;
do $$
declare first_page jsonb; second_page jsonb;
begin
  first_page := public.himjlean_mcp_list_notifications(read_filter => 'unread');
  if jsonb_array_length(first_page->'notifications') <> 20 or first_page->>'next_cursor' is null
  then raise exception 'Notifications come 20 at a time'; end if;
  second_page := public.himjlean_mcp_list_notifications(read_filter => 'unread', cursor_token => first_page->>'next_cursor');
  if jsonb_array_length(second_page->'notifications') <> 5 or second_page->>'next_cursor' is not null
    or second_page->'notifications'->0->>'id' = first_page->'notifications'->19->>'id'
  then raise exception 'The second page continues after the first: %', second_page; end if;
end $$;

-- Propriétaire : applique la suggestion, retire C.
set local request.jwt.claims = '{"sub":"a4000000-0000-4000-8000-00000000000a","client_id":"b4000000-0000-4000-8000-000000000001","session_id":"c4000000-0000-4000-8000-00000000000a","aud":"http://127.0.0.1:3100/mcp"}';
do $$
declare answers jsonb;
begin
  answers := public.himjlean_mcp_cadrage_answers();
  if jsonb_array_length(answers->'suggestions') <> 1 or answers->'suggestions'->0->>'author' <> 'b@mcp.test'
  then raise exception 'The owner sees the suggestion: %', answers; end if;
  if public.himjlean_mcp_review_cadrage_suggestion(3::smallint, 'b@mcp.test', 'apply')->>'error' is not null
  then raise exception 'The owner applies the suggestion'; end if;
  answers := public.himjlean_mcp_cadrage_answers();
  if jsonb_array_length(answers->'suggestions') <> 0
    or not exists (select 1 from jsonb_array_elements(answers->'answers') a where a->>'answer' = 'Proposition de B')
  then raise exception 'The applied suggestion becomes the answer: %', answers; end if;
  if public.himjlean_mcp_review_cadrage_suggestion(3::smallint, 'b@mcp.test', 'refuse')->>'error' <> 'not_found'
  then raise exception 'A handled suggestion is gone'; end if;
  if public.himjlean_mcp_remove_member('c@mcp.test')->>'error' is not null
  then raise exception 'The owner removes C by address'; end if;
  if jsonb_array_length(public.himjlean_mcp_get_team()->'members') <> 2
  then raise exception 'C leaves the team'; end if;
end $$;

-- Diffusion d'une mise à jour du plugin : une fois par compte et par version.
reset role;
do $$
begin
  if public.himjlean_notify_plugin_update('9.9.9', 'Nouvelle version') < 2
    or public.himjlean_notify_plugin_update('9.9.9', 'Nouvelle version') <> 0
  then raise exception 'Each account is told once per version'; end if;
end $$;

rollback;

