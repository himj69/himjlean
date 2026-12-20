-- Suivi des versions du plugin himjlean, par compte et par client MCP, et état de l'avis de mise à jour.
-- La table est fermée : le serveur MCP passe par himjlean_mcp_touch et himjlean_mcp_save_notice,
-- la page Connexions MCP par himjlean_mcp_client_states.

alter table public.himjlean_mcp_clients
  add column kind text check (kind in ('codex', 'claude-code', 'opencode'));

-- Applications OAuth de Dev. Préprod et Production renseignent les leurs à leur création.
update public.himjlean_mcp_clients set kind = 'codex' where client_id = '22f64b46-a803-45d1-8170-04ea0d36ffd0';
update public.himjlean_mcp_clients set kind = 'claude-code' where client_id = 'b3aa8b7a-57fd-4de3-8f45-e0b6a168e364';
update public.himjlean_mcp_clients set kind = 'opencode' where client_id = '488ee3e3-e055-44b7-bed5-cc876cff37cb';

create table public.himjlean_mcp_client_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.himjlean_mcp_clients(client_id) on delete cascade,
  plugin_version text check (plugin_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$'),
  protocol text check (char_length(protocol) <= 32),
  elicitation boolean not null default false,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  call_count integer not null default 0 check (call_count >= 0),
  notice_version text check (notice_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$'),
  notice_status text check (notice_status in ('pending', 'dismissed')),
  notice_shown smallint not null default 0 check (notice_shown between 0 and 100),
  notice_next_call integer not null default 0 check (notice_next_call >= 0),
  notice_key text check (char_length(notice_key) <= 80),
  tools_seen text check (char_length(tools_seen) <= 64),
  primary key (user_id, client_id)
);
create index himjlean_mcp_client_state_client_idx on public.himjlean_mcp_client_state (client_id);
alter table public.himjlean_mcp_client_state enable row level security;
revoke all on public.himjlean_mcp_client_state from public, anon, authenticated;

-- Vérifie la session MCP et relève l'appel dans le même aller-retour.
-- Renvoie null si la session n'est pas active, sinon l'état utile à la décision d'avis.
create function public.himjlean_mcp_touch(
  p_plugin_version text, p_protocol text, p_elicitation boolean, p_tool_call boolean
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  state public.himjlean_mcp_client_state;
  client_kind text;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  insert into public.himjlean_mcp_client_state as s (user_id, client_id, plugin_version, protocol, elicitation, call_count)
  values (
    (select auth.uid()),
    ((select auth.jwt()->>'client_id'))::uuid,
    case when p_plugin_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$' then p_plugin_version end,
    case when char_length(p_protocol) <= 32 then p_protocol end,
    coalesce(p_elicitation, false),
    case when p_tool_call then 1 else 0 end)
  on conflict (user_id, client_id) do update set
    plugin_version = excluded.plugin_version,
    protocol = coalesce(excluded.protocol, s.protocol),
    elicitation = case when p_tool_call then excluded.elicitation else s.elicitation end,
    last_seen_at = now(),
    call_count = s.call_count + excluded.call_count
  returning * into state;
  select c.kind into client_kind from public.himjlean_mcp_clients c where c.client_id = state.client_id;
  return jsonb_build_object(
    'kind', client_kind,
    'plugin_version', state.plugin_version,
    'call_count', state.call_count,
    'notice_version', state.notice_version,
    'notice_status', state.notice_status,
    'notice_shown', state.notice_shown,
    'notice_next_call', state.notice_next_call,
    'notice_key', state.notice_key,
    'tools_seen', state.tools_seen);
end;
$$;

-- Enregistre la décision d'avis. Seules les clés présentes changent ; une clé à null vide le champ.
create function public.himjlean_mcp_save_notice(p_patch jsonb) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  update public.himjlean_mcp_client_state s set
    notice_version = case when p_patch ? 'notice_version' then p_patch->>'notice_version' else s.notice_version end,
    notice_status = case when p_patch ? 'notice_status' then p_patch->>'notice_status' else s.notice_status end,
    notice_shown = case when p_patch ? 'notice_shown' then (p_patch->>'notice_shown')::smallint else s.notice_shown end,
    notice_next_call = case when p_patch ? 'notice_next_call' then (p_patch->>'notice_next_call')::integer else s.notice_next_call end,
    notice_key = case when p_patch ? 'notice_key' then p_patch->>'notice_key' else s.notice_key end,
    tools_seen = case when p_patch ? 'tools_seen' then p_patch->>'tools_seen' else s.tools_seen end
  where s.user_id = (select auth.uid())
    and s.client_id = ((select auth.jwt()->>'client_id'))::uuid;
  return found;
end;
$$;

-- Clients du compte, pour la page Connexions MCP et le badge du tableau de bord.
-- Réservé à la session web : un jeton MCP n'y a pas accès. Un client révoqué disparaît.
create function public.himjlean_mcp_client_states() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when (select auth.uid()) is null or (select auth.jwt()->>'client_id') is not null then null else
    coalesce(jsonb_agg(jsonb_build_object(
      'client_id', s.client_id,
      'kind', c.kind,
      'plugin_version', s.plugin_version,
      'last_seen_at', s.last_seen_at
    ) order by s.last_seen_at desc), '[]'::jsonb) end
  from public.himjlean_mcp_client_state s
  join public.himjlean_mcp_clients c on c.client_id = s.client_id
  where s.user_id = (select auth.uid())
    and exists (
      select 1 from auth.sessions a
      where a.user_id = s.user_id and a.oauth_client_id = s.client_id
        and (a.not_after is null or a.not_after > now()));
$$;

revoke all on function public.himjlean_mcp_touch(text, text, boolean, boolean), public.himjlean_mcp_save_notice(jsonb),
  public.himjlean_mcp_client_states() from public, anon, authenticated;
grant execute on function public.himjlean_mcp_touch(text, text, boolean, boolean), public.himjlean_mcp_save_notice(jsonb),
  public.himjlean_mcp_client_states() to authenticated;

