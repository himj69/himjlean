-- Équipe : invitations par e-mail, changement de rôle, retrait, départ et retour automatique en solo.
-- Les fonctions renvoient {"error": "..."} pour un refus prévu, que le web et le MCP traduisent.

create table public.himjlean_invitations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.himjlean_organisations(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 320),
  role text not null check (role in ('admin', 'reader')),
  -- Seule l'empreinte SHA-256 du lien est conservée.
  token_hash bytea not null unique,
  invited_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  created_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  responded_at timestamptz
);

create unique index himjlean_invitations_pending_idx on public.himjlean_invitations(organisation_id, email)
  where status = 'pending';
create index himjlean_invitations_sender_idx on public.himjlean_invitations(invited_by, sent_at desc);

alter table public.himjlean_invitations enable row level security;
revoke all on public.himjlean_invitations from public, anon, authenticated;
grant select (id, organisation_id, email, role, invited_by, status, created_at, sent_at, expires_at)
  on public.himjlean_invitations to authenticated;
create policy "Owner reads invitations" on public.himjlean_invitations
  for select to authenticated using (public.himjlean_role(organisation_id) = 'owner');
create policy "Web session only" on public.himjlean_invitations as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

create function public.himjlean_active_members(organisation uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.himjlean_members where organisation_id = organisation and left_at is null;
$$;

create function public.himjlean_invitation_token() returns text
language sql volatile set search_path = ''
as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

-- Limites d'envoi communes à l'invitation et au renvoi.
create function public.himjlean_invitation_send_error(organisation uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when public.himjlean_active_members(organisation) >= public.himjlean_limit('members') then 'member_limit'
    when exists (
      select 1 from public.himjlean_invitations
      where invited_by = (select auth.uid())
        and sent_at > now() - make_interval(secs => public.himjlean_limit('seconds_between_invitations'))
    ) then 'rate_limit'
    when (
      select count(*) from public.himjlean_invitations
      where invited_by = (select auth.uid()) and sent_at > now() - interval '1 hour'
    ) >= public.himjlean_limit('invitations_per_hour') then 'hourly_limit'
    when not (select shared from public.himjlean_organisations where id = organisation)
      and public.himjlean_owned_count((select auth.uid()), true) >= public.himjlean_limit('shared_organisations')
      then 'shared_quota'
  end;
$$;

create function public.himjlean_invitation_mail(invitation public.himjlean_invitations, token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', invitation.id, 'token', token, 'email', invitation.email, 'role', invitation.role,
    'expires_at', invitation.expires_at, 'organisation_name', o.name,
    'inviter_email', (select email from public.himjlean_members where organisation_id = o.id and user_id = invitation.invited_by))
  from public.himjlean_organisations o where o.id = invitation.organisation_id;
$$;

create function public.himjlean_create_invitation(organisation uuid, invited_email text, invited_role text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  normalised text := lower(btrim(invited_email));
  token text := public.himjlean_invitation_token();
  refusal text;
  created public.himjlean_invitations;
begin
  if public.himjlean_role(organisation) is distinct from 'owner' then return jsonb_build_object('error', 'forbidden'); end if;
  if normalised !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('error', 'invalid_email'); end if;
  if invited_role not in ('admin', 'reader') then return jsonb_build_object('error', 'invalid_role'); end if;
  -- Verrouille l'organisation pour que deux envois simultanés respectent les mêmes limites.
  perform 1 from public.himjlean_organisations where id = organisation for update;
  if exists (select 1 from public.himjlean_members where organisation_id = organisation and email = normalised and left_at is null)
  then return jsonb_build_object('error', 'already_member'); end if;
  refusal := public.himjlean_invitation_send_error(organisation);
  if refusal is not null then return jsonb_build_object('error', refusal); end if;

  update public.himjlean_invitations set status = 'expired'
  where organisation_id = organisation and status = 'pending' and expires_at <= now();
  if (select count(*) from public.himjlean_invitations where organisation_id = organisation and status = 'pending')
    >= public.himjlean_limit('pending_invitations')
    and not exists (select 1 from public.himjlean_invitations where organisation_id = organisation and email = normalised and status = 'pending')
  then return jsonb_build_object('error', 'pending_limit'); end if;

  -- Inviter à nouveau une adresse déjà en attente remplace le lien précédent.
  insert into public.himjlean_invitations (organisation_id, email, role, token_hash, invited_by)
  values (organisation, normalised, invited_role, sha256(convert_to(token, 'UTF8')), (select auth.uid()))
  on conflict (organisation_id, email) where status = 'pending' do update
    set role = excluded.role, token_hash = excluded.token_hash, invited_by = excluded.invited_by,
      sent_at = now(), expires_at = now() + interval '7 days'
  returning * into created;
  return public.himjlean_invitation_mail(created, token);
end;
$$;

create function public.himjlean_resend_invitation(invitation_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  token text := public.himjlean_invitation_token();
  current public.himjlean_invitations;
  refusal text;
begin
  select * into current from public.himjlean_invitations where id = invitation_id for update;
  if current.id is null or public.himjlean_role(current.organisation_id) is distinct from 'owner'
  then return jsonb_build_object('error', 'not_found'); end if;
  if current.status <> 'pending' then return jsonb_build_object('error', 'invitation_unavailable'); end if;
  refusal := public.himjlean_invitation_send_error(current.organisation_id);
  if refusal is not null then return jsonb_build_object('error', refusal); end if;
  update public.himjlean_invitations
  set token_hash = sha256(convert_to(token, 'UTF8')), invited_by = (select auth.uid()),
    sent_at = now(), expires_at = now() + interval '7 days'
  where id = invitation_id returning * into current;
  return public.himjlean_invitation_mail(current, token);
end;
$$;

create function public.himjlean_revoke_invitation(invitation_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare current public.himjlean_invitations;
begin
  select * into current from public.himjlean_invitations where id = invitation_id for update;
  if current.id is null or public.himjlean_role(current.organisation_id) is distinct from 'owner'
  then return jsonb_build_object('error', 'not_found'); end if;
  update public.himjlean_invitations set status = 'revoked', responded_at = now()
  where id = invitation_id and status = 'pending';
  return jsonb_build_object('revoked', true);
end;
$$;

-- Lecture publique d'une invitation par son lien, avant même la connexion.
create function public.himjlean_invitation(token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'status', case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status end,
    'email', i.email, 'role', i.role, 'organisation_name', o.name,
    'inviter_email', (select email from public.himjlean_members where organisation_id = o.id and user_id = i.invited_by))
  from public.himjlean_invitations i
  join public.himjlean_organisations o on o.id = i.organisation_id
  where i.token_hash = sha256(convert_to(token, 'UTF8'));
$$;

create function public.himjlean_respond_invitation(token text, accepted boolean) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  current public.himjlean_invitations;
  organisation public.himjlean_organisations;
  account_email text;
  member record;
begin
  select * into current from public.himjlean_invitations where token_hash = sha256(convert_to(token, 'UTF8')) for update;
  if current.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if current.status <> 'pending' then return jsonb_build_object('error', 'invitation_unavailable'); end if;
  if current.expires_at <= now() then
    update public.himjlean_invitations set status = 'expired' where id = current.id;
    return jsonb_build_object('error', 'invitation_unavailable');
  end if;
  select lower(email) into account_email from auth.users where id = (select auth.uid());
  if account_email is distinct from current.email then return jsonb_build_object('error', 'wrong_email'); end if;

  if not accepted then
    update public.himjlean_invitations set status = 'declined', responded_at = now() where id = current.id;
    perform public.himjlean_notify(o.owner_id, 'invitation_declined', o.id, null, null,
      jsonb_build_object('email', current.email, 'organisation_name', o.name))
    from public.himjlean_organisations o where o.id = current.organisation_id;
    return jsonb_build_object('declined', true);
  end if;

  select * into organisation from public.himjlean_organisations where id = current.organisation_id for update;
  if public.himjlean_active_members(organisation.id) >= public.himjlean_limit('members')
  then return jsonb_build_object('error', 'member_limit'); end if;
  if not organisation.shared then
    if public.himjlean_owned_count(organisation.owner_id, true) >= public.himjlean_limit('shared_organisations')
    then return jsonb_build_object('error', 'shared_quota'); end if;
    update public.himjlean_organisations set shared = true where id = organisation.id;
  end if;

  insert into public.himjlean_members (organisation_id, user_id, role, email)
  values (organisation.id, (select auth.uid()), current.role, current.email)
  on conflict (organisation_id, user_id) do update
    set role = excluded.role, email = excluded.email, joined_at = now(), left_at = null;
  update public.himjlean_invitations set status = 'accepted', responded_at = now() where id = current.id;

  perform public.himjlean_notify((select auth.uid()), 'welcome', organisation.id, null, null,
    jsonb_build_object('organisation_name', organisation.name, 'role', current.role));
  for member in
    select user_id from public.himjlean_members
    where organisation_id = organisation.id and left_at is null and user_id <> (select auth.uid())
  loop
    perform public.himjlean_notify(member.user_id,
      case when member.user_id = organisation.owner_id then 'invitation_accepted' else 'member_joined' end,
      organisation.id, null, null, jsonb_build_object('email', current.email, 'organisation_name', organisation.name));
  end loop;

  if public.himjlean_active_members(organisation.id) >= public.himjlean_limit('members') then
    update public.himjlean_invitations set status = 'expired'
    where organisation_id = organisation.id and status = 'pending';
  end if;
  return jsonb_build_object('organisation_id', organisation.id, 'role', current.role);
end;
$$;

-- Une organisation partagée réduite à son Propriétaire redevient solo dès que le quota solo le permet.
create function public.himjlean_refresh_sharing(owner uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare candidate record;
begin
  for candidate in
    select o.id, o.name from public.himjlean_organisations o
    where o.owner_id = owner and o.shared and public.himjlean_active_members(o.id) = 1
    order by o.created_at, o.id
  loop
    exit when public.himjlean_owned_count(owner, false) >= public.himjlean_limit('solo_organisations');
    update public.himjlean_organisations set shared = false where id = candidate.id;
    insert into public.himjlean_notifications (recipient_id, kind, payload)
    values (owner, 'organisation_solo', jsonb_build_object('organisation_id', candidate.id, 'organisation_name', candidate.name));
  end loop;
end;
$$;

create function public.himjlean_set_member_role(organisation uuid, member_id uuid, new_role text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare previous text;
begin
  if public.himjlean_role(organisation) is distinct from 'owner' then return jsonb_build_object('error', 'forbidden'); end if;
  if new_role not in ('admin', 'reader') then return jsonb_build_object('error', 'invalid_role'); end if;
  select role into previous from public.himjlean_members
  where organisation_id = organisation and user_id = member_id and left_at is null for update;
  if previous is null or previous = 'owner' then return jsonb_build_object('error', 'not_found'); end if;
  if previous = new_role then return jsonb_build_object('role', new_role); end if;
  update public.himjlean_members set role = new_role where organisation_id = organisation and user_id = member_id;
  perform public.himjlean_notify(member_id, 'role_changed', organisation, null, null,
    jsonb_build_object('role', new_role, 'organisation_name', (select name from public.himjlean_organisations where id = organisation)));
  return jsonb_build_object('role', new_role);
end;
$$;

-- Retrait par le Propriétaire ou départ volontaire. Les membres restants sont prévenus.
create function public.himjlean_end_membership(organisation uuid, member_id uuid, removed boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  details jsonb;
  remaining record;
  owner uuid;
begin
  update public.himjlean_members set left_at = now()
  where organisation_id = organisation and user_id = member_id and left_at is null
  returning jsonb_build_object('email', email) into details;
  select o.owner_id, details || jsonb_build_object('organisation_name', o.name, 'removed', removed)
  into owner, details from public.himjlean_organisations o where o.id = organisation;
  if removed then
    insert into public.himjlean_notifications (recipient_id, kind, actor_id, payload)
    values (member_id, 'member_removed', (select auth.uid()), details);
  end if;
  for remaining in
    select user_id from public.himjlean_members
    where organisation_id = organisation and left_at is null and user_id <> (select auth.uid())
  loop
    perform public.himjlean_notify(remaining.user_id, 'member_left', organisation, null, null, details);
  end loop;
  perform public.himjlean_refresh_sharing(owner);
end;
$$;

create function public.himjlean_remove_member(organisation uuid, member_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if public.himjlean_role(organisation) is distinct from 'owner' then return jsonb_build_object('error', 'forbidden'); end if;
  perform 1 from public.himjlean_organisations where id = organisation for update;
  if not exists (select 1 from public.himjlean_members
    where organisation_id = organisation and user_id = member_id and left_at is null and role <> 'owner')
  then return jsonb_build_object('error', 'not_found'); end if;
  perform public.himjlean_end_membership(organisation, member_id, true);
  return jsonb_build_object('removed', true);
end;
$$;

create function public.himjlean_leave_organisation(organisation uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if public.himjlean_role(organisation) not in ('admin', 'reader') then return jsonb_build_object('error', 'forbidden'); end if;
  perform 1 from public.himjlean_organisations where id = organisation for update;
  perform public.himjlean_end_membership(organisation, (select auth.uid()), false);
  return jsonb_build_object('left', true);
end;
$$;

-- Suppression d'une organisation : les autres membres reçoivent une notification générale,
-- puis une organisation partagée du Propriétaire peut reprendre la place solo libérée.
create function public.himjlean_organisation_deleted() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and tg_when = 'BEFORE' then
    insert into public.himjlean_notifications (recipient_id, kind, actor_id, payload)
    select m.user_id, 'organisation_deleted', (select auth.uid()), jsonb_build_object('organisation_name', old.name)
    from public.himjlean_members m
    where m.organisation_id = old.id and m.left_at is null and m.user_id is distinct from (select auth.uid());
    return old;
  end if;
  perform public.himjlean_refresh_sharing(old.owner_id);
  return null;
end;
$$;

create trigger himjlean_organisation_delete_notice before delete on public.himjlean_organisations
for each row execute function public.himjlean_organisation_deleted();
create trigger himjlean_organisation_delete_sharing after delete on public.himjlean_organisations
for each row execute function public.himjlean_organisation_deleted();

revoke all on function public.himjlean_active_members(uuid), public.himjlean_invitation_token(),
  public.himjlean_invitation_send_error(uuid), public.himjlean_invitation_mail(public.himjlean_invitations, text),
  public.himjlean_create_invitation(uuid, text, text), public.himjlean_resend_invitation(uuid),
  public.himjlean_revoke_invitation(uuid), public.himjlean_invitation(text), public.himjlean_respond_invitation(text, boolean),
  public.himjlean_refresh_sharing(uuid), public.himjlean_set_member_role(uuid, uuid, text),
  public.himjlean_end_membership(uuid, uuid, boolean), public.himjlean_remove_member(uuid, uuid),
  public.himjlean_leave_organisation(uuid), public.himjlean_organisation_deleted()
  from public, anon, authenticated;
grant execute on function public.himjlean_create_invitation(uuid, text, text), public.himjlean_resend_invitation(uuid),
  public.himjlean_revoke_invitation(uuid), public.himjlean_respond_invitation(text, boolean),
  public.himjlean_set_member_role(uuid, uuid, text), public.himjlean_remove_member(uuid, uuid),
  public.himjlean_leave_organisation(uuid) to authenticated;
grant execute on function public.himjlean_invitation(text) to anon, authenticated;

