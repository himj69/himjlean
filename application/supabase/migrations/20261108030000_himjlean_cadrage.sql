create table public.himjlean_cadrage_answers (
  project_id uuid not null references public.himjlean_projects(id) on delete cascade,
  question_id smallint not null check (question_id between 1 and 15),
  answer text check (char_length(answer) <= 300),
  applicable boolean not null default true,
  version integer not null default 1,
  primary key (project_id, question_id)
);

alter table public.himjlean_cadrage_answers enable row level security;
revoke all on public.himjlean_cadrage_answers from public, anon, authenticated;
grant select on public.himjlean_cadrage_answers to authenticated;
grant insert (project_id, question_id, answer, applicable) on public.himjlean_cadrage_answers to authenticated;
grant update (answer, applicable) on public.himjlean_cadrage_answers to authenticated;

create policy "Owner reads cadrage" on public.himjlean_cadrage_answers
  for select to authenticated using (project_id in (select id from public.himjlean_projects));
create policy "Owner creates cadrage" on public.himjlean_cadrage_answers
  for insert to authenticated with check (project_id in (select id from public.himjlean_projects));
create policy "Owner updates cadrage" on public.himjlean_cadrage_answers
  for update to authenticated using (project_id in (select id from public.himjlean_projects))
  with check (project_id in (select id from public.himjlean_projects));

create function public.himjlean_version_cadrage() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function public.himjlean_version_cadrage() from public, anon, authenticated;
create trigger himjlean_cadrage_updated before update on public.himjlean_cadrage_answers
for each row execute function public.himjlean_version_cadrage();
