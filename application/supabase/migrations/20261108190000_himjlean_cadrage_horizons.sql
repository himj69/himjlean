alter table public.himjlean_cadrage_answers
  drop constraint himjlean_cadrage_answers_question_id_check,
  add constraint himjlean_cadrage_answers_question_id_check check (question_id between 1 and 17),
  add column updated_at timestamptz;

alter table public.himjlean_cadrage_answers alter column updated_at set default now();

create or replace function public.himjlean_version_cadrage() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
