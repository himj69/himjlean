-- La sélection d'organisation et de projet est mémorisée par conversation, pas seulement par session OAuth :
-- Codex partage une même session entre tous les chats, qui s'écrasaient mutuellement.
-- L'identifiant de conversation arrive dans l'en-tête x-himjlean-conversation, posé par le serveur MCP
-- à partir des métadonnées de l'appel. Sans en-tête, la sélection reste partagée par session.

alter table public.himjlean_mcp_sessions
  add column conversation_id text not null default '' check (char_length(conversation_id) <= 64);
alter table public.himjlean_mcp_sessions drop constraint himjlean_mcp_sessions_pkey;
alter table public.himjlean_mcp_sessions add primary key (session_id, conversation_id);

create function public.himjlean_mcp_conversation() returns text
language sql stable set search_path = ''
as $$
  select coalesce(nullif(
    (nullif(current_setting('request.headers', true), '')::json)->>'x-himjlean-conversation', ''), '')
$$;

create or replace function public.himjlean_mcp_selection() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then coalesce((
    select jsonb_build_object(
      'organisation_id', o.id, 'organisation_name', o.name,
      'project_id', p.id, 'project_name', p.name)
    from public.himjlean_mcp_sessions s
    left join public.himjlean_organisations o
      on o.id = s.organisation_id and o.owner_id = (select auth.uid())
    left join public.himjlean_projects p on p.id = s.project_id
    where s.session_id = public.himjlean_mcp_session_id()
      and s.conversation_id = public.himjlean_mcp_conversation()
  ), jsonb_build_object('organisation_id', null, 'project_id', null)) end;
$$;

create or replace function public.himjlean_mcp_select_organisation(target uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare chosen public.himjlean_organisations;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select * into chosen from public.himjlean_organisations
    where id = target and owner_id = (select auth.uid());
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  -- Les conversations anciennes de la session n'ont plus à être gardées.
  delete from public.himjlean_mcp_sessions
    where session_id = public.himjlean_mcp_session_id() and updated_at < now() - interval '30 days';
  insert into public.himjlean_mcp_sessions (session_id, conversation_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), public.himjlean_mcp_conversation(), chosen.id, null)
    on conflict (session_id, conversation_id) do update
      set organisation_id = excluded.organisation_id, project_id = null, updated_at = now();
  return jsonb_build_object('organisation_id', chosen.id, 'organisation_name', chosen.name, 'project_id', null);
end;
$$;

create or replace function public.himjlean_mcp_select_project(target uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare chosen record;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select p.id, p.name, o.id as organisation_id, o.name as organisation_name into chosen
    from public.himjlean_projects p
    join public.himjlean_organisations o on o.id = p.organisation_id
    where p.id = target and o.owner_id = (select auth.uid());
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  delete from public.himjlean_mcp_sessions
    where session_id = public.himjlean_mcp_session_id() and updated_at < now() - interval '30 days';
  insert into public.himjlean_mcp_sessions (session_id, conversation_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), public.himjlean_mcp_conversation(), chosen.organisation_id, chosen.id)
    on conflict (session_id, conversation_id) do update
      set organisation_id = excluded.organisation_id, project_id = excluded.project_id, updated_at = now();
  return jsonb_build_object(
    'organisation_id', chosen.organisation_id, 'organisation_name', chosen.organisation_name,
    'project_id', chosen.id, 'project_name', chosen.name);
end;
$$;

revoke all on function public.himjlean_mcp_conversation() from public, anon, authenticated;
grant execute on function public.himjlean_mcp_conversation() to authenticated;
