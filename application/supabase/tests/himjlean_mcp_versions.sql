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
insert into public.himjlean_mcp_clients (client_id, audience, kind) values
 ('b0000000-0000-4000-8000-000000000001', 'http://127.0.0.1:3100/mcp', 'codex');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"http://127.0.0.1:3100/mcp"}';
do $$
declare state jsonb;
begin
  state := public.himjlean_mcp_touch('0.1.0', '2025-11-25', false, true);
  if state->>'kind' is distinct from 'codex' or (state->>'call_count')::int <> 1 or state->>'plugin_version' is distinct from '0.1.0'
  then raise exception 'First touch not recorded: %', state; end if;
  state := public.himjlean_mcp_touch('0.1.0', null, false, false);
  if (state->>'call_count')::int <> 1 then raise exception 'A non tool request must not count as a call'; end if;
  state := public.himjlean_mcp_touch('0.1.0', null, false, true);
  if (state->>'call_count')::int <> 2 then raise exception 'Tool calls must be counted'; end if;
  if not public.himjlean_mcp_save_notice('{"notice_version":"0.1.0","notice_status":"dismissed","notice_shown":1,"notice_next_call":12}')
  then raise exception 'Notice not saved'; end if;
  state := public.himjlean_mcp_touch('pas-une-version', null, false, true);
  if state->>'plugin_version' is not null then raise exception 'Malformed version accepted'; end if;
  if state->>'notice_status' is distinct from 'dismissed' or (state->>'notice_next_call')::int <> 12
  then raise exception 'Notice state lost: %', state; end if;
  if public.himjlean_mcp_client_states() is not null then raise exception 'MCP token reads the web list'; end if;
  begin
    perform 1 from public.himjlean_mcp_client_state;
    raise exception 'MCP token reads the state table';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000002","aud":"http://127.0.0.1:3100/mcp"}';
do $$
declare state jsonb;
begin
  state := public.himjlean_mcp_touch(null, null, true, true);
  if (state->>'call_count')::int <> 1 or state->>'notice_status' is not null or state->>'plugin_version' is not null
  then raise exception 'Another account shares the state: %', state; end if;
end $$;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000009","aud":"authenticated"}';
do $$
declare list jsonb;
begin
  list := public.himjlean_mcp_client_states();
  if jsonb_array_length(list) <> 1 or list->0->>'kind' is distinct from 'codex' or list->0->>'plugin_version' is not null
  then raise exception 'Web list incorrect: %', list; end if;
  if public.himjlean_mcp_touch('0.1.0', null, false, true) is not null then raise exception 'Web session touched MCP state'; end if;
end $$;

reset role;
delete from auth.sessions where id = 'c0000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
  if jsonb_array_length(public.himjlean_mcp_client_states()) <> 0 then raise exception 'Revoked client still listed'; end if;
end $$;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"http://127.0.0.1:3100/mcp"}';
do $$ begin
  if public.himjlean_mcp_touch('0.1.0', null, false, true) is not null or public.himjlean_mcp_save_notice('{}') is not null
  then raise exception 'Revoked session accepted'; end if;
end $$;

rollback;

