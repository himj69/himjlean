-- Suggestions de cadrage : un Admin propose une réponse, le Propriétaire l'applique ou la refuse.

create table public.himjlean_cadrage_suggestions (
  project_id uuid not null references public.himjlean_projects(id) on delete cascade,
  question_id smallint not null check (question_id between 1 and 17),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  answer text not null check (char_length(btrim(answer)) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (project_id, question_id, author_id)
);

create index himjlean_cadrage_suggestions_author_idx on public.himjlean_cadrage_suggestions(author_id);

alter table public.himjlean_cadrage_suggestions enable row level security;
revoke all on public.himjlean_cadrage_suggestions from public, anon, authenticated;
grant select, delete on public.himjlean_cadrage_suggestions to authenticated;
grant insert (project_id, question_id, answer), update (answer) on public.himjlean_cadrage_suggestions to authenticated;

create policy "Members read suggestions" on public.himjlean_cadrage_suggestions
  for select to authenticated using (public.himjlean_project_role(project_id) is not null);
create policy "Admin proposes" on public.himjlean_cadrage_suggestions
  for insert to authenticated
  with check (author_id = (select auth.uid()) and public.himjlean_project_role(project_id) = 'admin');
create policy "Admin edits own suggestion" on public.himjlean_cadrage_suggestions
  for update to authenticated
  using (author_id = (select auth.uid()) and public.himjlean_project_role(project_id) = 'admin')
  with check (author_id = (select auth.uid()) and public.himjlean_project_role(project_id) = 'admin');
create policy "Author or owner removes suggestion" on public.himjlean_cadrage_suggestions
  for delete to authenticated
  using (author_id = (select auth.uid()) or public.himjlean_project_role(project_id) = 'owner');
create policy "Web session only" on public.himjlean_cadrage_suggestions as restrictive
  for all to authenticated using ((select auth.jwt()->>'client_id') is null)
  with check ((select auth.jwt()->>'client_id') is null);

create function public.himjlean_cadrage_suggestion_saved() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare organisation uuid; owner uuid;
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    return new;
  end if;
  select o.id, o.owner_id into organisation, owner
  from public.himjlean_projects p join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = new.project_id;
  perform public.himjlean_notify(owner, 'cadrage_suggestion', organisation, new.project_id, null,
    jsonb_build_object('question_id', new.question_id));
  return new;
end;
$$;

create trigger himjlean_cadrage_suggestion_saved before insert or update on public.himjlean_cadrage_suggestions
for each row execute function public.himjlean_cadrage_suggestion_saved();

-- Les fonctions SQL du MCP contournent la RLS : le déclencheur garde la règle pour tout client.
create function public.himjlean_check_cadrage_writer() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and public.himjlean_project_role(new.project_id) is distinct from 'owner' then
    raise exception 'Role does not allow this action' using errcode = 'HJ403';
  end if;
  return new;
end;
$$;

create trigger himjlean_cadrage_writer before insert or update on public.himjlean_cadrage_answers
for each row execute function public.himjlean_check_cadrage_writer();

-- Un Admin retiré, parti ou rétrogradé perd ses suggestions en attente.
create function public.himjlean_drop_member_suggestions() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.left_at is not null or new.role <> 'admin' then
    delete from public.himjlean_cadrage_suggestions s
    using public.himjlean_projects p
    where p.id = s.project_id and p.organisation_id = new.organisation_id and s.author_id = new.user_id;
  end if;
  return null;
end;
$$;

create trigger himjlean_member_suggestions after update of role, left_at on public.himjlean_members
for each row execute function public.himjlean_drop_member_suggestions();

create function public.himjlean_apply_cadrage_suggestion(project uuid, question smallint, author uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare proposal public.himjlean_cadrage_suggestions; saved public.himjlean_cadrage_answers;
begin
  if public.himjlean_project_role(project) is distinct from 'owner' then return jsonb_build_object('error', 'forbidden'); end if;
  delete from public.himjlean_cadrage_suggestions
  where project_id = project and question_id = question and author_id = author
  returning * into proposal;
  if proposal.project_id is null then return jsonb_build_object('error', 'not_found'); end if;
  insert into public.himjlean_cadrage_answers (project_id, question_id, answer, applicable)
  values (project, question, proposal.answer, true)
  on conflict (project_id, question_id) do update set answer = excluded.answer, applicable = true
  returning * into saved;
  return jsonb_build_object('question_id', saved.question_id, 'answer', saved.answer,
    'applicable', saved.applicable, 'version', saved.version, 'updated_at', saved.updated_at);
end;
$$;

revoke all on function public.himjlean_cadrage_suggestion_saved(), public.himjlean_check_cadrage_writer(),
  public.himjlean_drop_member_suggestions(), public.himjlean_apply_cadrage_suggestion(uuid, smallint, uuid)
  from public, anon, authenticated;
grant execute on function public.himjlean_apply_cadrage_suggestion(uuid, smallint, uuid) to authenticated;

