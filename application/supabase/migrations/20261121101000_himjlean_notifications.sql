-- Notifications par destinataire. Sans organisation, une notification est générale.
-- Avec une organisation sans projet, elle concerne l'organisation. Avec un projet, elle concerne le projet.

create table public.himjlean_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in (
    'task_assigned', 'task_unassigned', 'task_updated', 'task_dev',
    'member_joined', 'welcome', 'member_left', 'member_removed', 'role_changed',
    'invitation_accepted', 'invitation_declined', 'cadrage_suggestion',
    'organisation_deleted', 'organisation_solo', 'plugin_update')),
  organisation_id uuid references public.himjlean_organisations(id) on delete cascade,
  project_id uuid references public.himjlean_projects(id) on delete cascade,
  task_id uuid references public.himjlean_tasks(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  -- Une notification fusionnée prend l'heure de la dernière modification et remonte en haut.
  updated_at timestamptz not null default now(),
  read_at timestamptz,
  check (project_id is null or organisation_id is not null)
);

create index himjlean_notifications_recipient_idx on public.himjlean_notifications(recipient_id, updated_at desc);
create index himjlean_notifications_unread_idx on public.himjlean_notifications(recipient_id, organisation_id, project_id)
  where read_at is null;
create index himjlean_notifications_organisation_idx on public.himjlean_notifications(organisation_id);
create index himjlean_notifications_project_idx on public.himjlean_notifications(project_id);
create index himjlean_notifications_task_idx on public.himjlean_notifications(task_id);
create index himjlean_notifications_actor_idx on public.himjlean_notifications(actor_id);

alter table public.himjlean_notifications enable row level security;
revoke all on public.himjlean_notifications from public, anon, authenticated;
grant select, delete on public.himjlean_notifications to authenticated;
grant update (read_at) on public.himjlean_notifications to authenticated;

create policy "Recipient reads notifications" on public.himjlean_notifications
  for select to authenticated using (recipient_id = (select auth.uid()));
create policy "Recipient marks notifications" on public.himjlean_notifications
  for update to authenticated using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));
create policy "Recipient deletes notifications" on public.himjlean_notifications
  for delete to authenticated using (recipient_id = (select auth.uid()));
create policy "Web session only" on public.himjlean_notifications as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

-- La cloche se met à jour en temps réel. Realtime applique la politique de lecture ci-dessus.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.himjlean_notifications;
  end if;
end $$;

-- Usage interne aux fonctions et déclencheurs de la base.
create function public.himjlean_notify(
  recipient uuid, notification_kind text, organisation uuid, project uuid, task uuid, details jsonb
) returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.himjlean_notifications (recipient_id, kind, organisation_id, project_id, task_id, actor_id, payload)
  select recipient, notification_kind, organisation, project, task, (select auth.uid()), coalesce(details, '{}'::jsonb)
  where recipient is not null;
$$;

-- Les modifications rapprochées d'une tâche par un même auteur restent une seule notification tant qu'elle n'est pas lue.
create function public.himjlean_notify_task_change(
  recipient uuid, organisation uuid, project uuid, task uuid, task_title text, fields text[]
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if recipient is null then return; end if;
  update public.himjlean_notifications n
  set updated_at = now(),
    payload = jsonb_build_object('title', task_title, 'fields', (
      select jsonb_agg(distinct field order by field)
      from (
        select jsonb_array_elements_text(n.payload->'fields') as field
        union select unnest(fields)
      ) merged))
  where n.recipient_id = recipient and n.kind = 'task_updated' and n.task_id = task
    and n.actor_id = (select auth.uid()) and n.read_at is null;
  if not found then
    perform public.himjlean_notify(recipient, 'task_updated', organisation, project, task,
      jsonb_build_object('title', task_title, 'fields', to_jsonb(fields)));
  end if;
end;
$$;

revoke all on function public.himjlean_notify(uuid, text, uuid, uuid, uuid, jsonb),
  public.himjlean_notify_task_change(uuid, uuid, uuid, uuid, text, text[]) from public, anon, authenticated;

