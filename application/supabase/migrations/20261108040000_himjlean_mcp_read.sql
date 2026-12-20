create table public.himjlean_mcp_clients (
  client_id uuid primary key references auth.oauth_clients(id) on delete cascade,
  audience text not null
);

alter table public.himjlean_mcp_clients enable row level security;
revoke all on public.himjlean_mcp_clients from public, anon, authenticated;

-- OAuth clients read through the scoped function below. Web sessions keep existing access.
create policy "Web session only" on public.himjlean_organisations as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);
create policy "Web session only" on public.himjlean_projects as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);
create policy "Web session only" on public.himjlean_tasks as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);
create policy "Web session only" on public.himjlean_cadrage_answers as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

create function public.himjlean_mcp_session_active() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from auth.sessions s
    join public.himjlean_mcp_clients c on c.client_id = s.oauth_client_id
    where s.id::text = (select auth.jwt()->>'session_id')
      and s.user_id = (select auth.uid())
      and s.oauth_client_id::text = (select auth.jwt()->>'client_id')
      and (s.not_after is null or s.not_after > now())
      and (
        (select auth.jwt()->>'aud') = c.audience
        or (select auth.jwt()->'aud') = jsonb_build_array(c.audience)
      )
  );
$$;

create function public.himjlean_mcp_get_project(requested_project_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'project_id', p.id,
    'name', p.name,
    'summary', p.summary,
    'organisation_id', o.id,
    'organisation_name', o.name
  )
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = requested_project_id
    and o.owner_id = (select auth.uid())
    and (select public.himjlean_mcp_session_active());
$$;

revoke all on function public.himjlean_mcp_session_active(), public.himjlean_mcp_get_project(uuid) from public, anon, authenticated;
grant execute on function public.himjlean_mcp_session_active(), public.himjlean_mcp_get_project(uuid) to authenticated;
