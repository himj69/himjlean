create or replace function public.himjlean_check_task() returns trigger
language plpgsql set search_path = ''
as $$
declare
  owner uuid;
begin
  select o.owner_id into owner
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = new.project_id;

  if owner is null or (new.requested_by is not null and new.requested_by <> owner)
    or (new.realised_by is not null and new.realised_by <> owner) then
    raise exception 'Invalid task member or project' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.source_id is not null and not exists (
      select 1 from public.himjlean_tasks
      where id = new.source_id and project_id = new.project_id and status in ('dev', 'prod')
    ) then
      raise exception 'Invalid follow-up source' using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status = 'prod' then
    raise exception 'Delivered tasks are locked' using errcode = '42501';
  end if;

  if old.status = 'dev' and new.status in ('waiting', 'doing', 'abandoned') then
    new.previous_dev_date := old.dev_date;
    new.dev_date := null;
  elsif new.status in ('dev', 'prod') then
    new.dev_date := coalesce(new.dev_date, (now() at time zone 'Europe/Paris')::date);
  end if;

  new.version := old.version + 1;
  return new;
end;
$$;
