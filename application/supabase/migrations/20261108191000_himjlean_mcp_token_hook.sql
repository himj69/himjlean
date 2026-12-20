create function public.himjlean_mcp_token_hook(event jsonb) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_set(event, '{claims,aud}', to_jsonb(c.audience))
    from public.himjlean_mcp_clients c
    where c.client_id::text = event->'claims'->>'client_id'
  ), event);
$$;

revoke all on function public.himjlean_mcp_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.himjlean_mcp_token_hook(jsonb) to supabase_auth_admin;
