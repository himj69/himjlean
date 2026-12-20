\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
 ('a0000000-0000-4000-8000-000000000001'),
 ('a0000000-0000-4000-8000-000000000002');
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method)
values ('b0000000-0000-4000-8000-000000000001', 'manual', 'http://localhost/callback', 'authorization_code', 'public', 'none');
insert into auth.sessions (id, user_id, oauth_client_id) values
 ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Organisation de test');
insert into public.himjlean_projects (id, organisation_id, name) values
 ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Projet de test');
insert into public.himjlean_mcp_clients (client_id, audience) values
 ('b0000000-0000-4000-8000-000000000001', 'http://127.0.0.1:3100/mcp');

set local role supabase_auth_admin;
do $$
begin
  if public.himjlean_mcp_token_hook('{"claims":{"aud":"authenticated"}}')->'claims'->>'aud' is distinct from 'authenticated'
    or public.himjlean_mcp_token_hook('{"claims":{"aud":"authenticated","client_id":"b0000000-0000-4000-8000-000000000001"}}')->'claims'->>'aud' is distinct from 'http://127.0.0.1:3100/mcp'
    or public.himjlean_mcp_token_hook('{"claims":{"aud":"authenticated","client_id":"b0000000-0000-4000-8000-000000000002"}}')->'claims'->>'aud' is distinct from 'authenticated'
  then raise exception 'Incorrect OAuth audience'; end if;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000002","aud":"http://127.0.0.1:3100/mcp"}';
do $$
begin
  if not public.himjlean_mcp_session_active() then raise exception 'Expected an active OAuth session'; end if;
  if public.himjlean_mcp_get_project('e0000000-0000-4000-8000-000000000001') is not null
    or public.himjlean_mcp_get_project('e0000000-0000-4000-8000-000000000002') is not null
  then raise exception 'Other and absent projects must both be invisible'; end if;
end $$;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"http://127.0.0.1:3100/mcp"}';
do $$
begin
  if public.himjlean_mcp_get_project('e0000000-0000-4000-8000-000000000001')->>'name' is distinct from 'Projet de test'
  then raise exception 'Owner cannot read their project'; end if;
  if exists (select 1 from public.himjlean_projects) then raise exception 'OAuth bypasses the MCP'; end if;
end $$;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"authenticated"}';
do $$ begin
  if public.himjlean_mcp_session_active() then raise exception 'Wrong audience accepted'; end if;
end $$;

reset role;
delete from auth.sessions where id = 'c0000000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"http://127.0.0.1:3100/mcp"}';
do $$ begin
  if public.himjlean_mcp_session_active() or public.himjlean_mcp_get_project('e0000000-0000-4000-8000-000000000001') is not null
  then raise exception 'Revoked session accepted'; end if;
end $$;

rollback;
