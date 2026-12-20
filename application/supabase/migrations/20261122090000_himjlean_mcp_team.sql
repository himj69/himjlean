-- MCP en équipe : rôle visible, membres désignés par e-mail ou identifiant, suggestions de cadrage
-- pour un Admin, équipe, invitations, notifications, et diffusion d'une mise à jour du plugin.
-- Un refus de rôle des déclencheurs (HJ403) remonte tel quel et devient forbidden_role côté serveur MCP.

-- Membre actif désigné par son identifiant ou son adresse e-mail.
create function public.himjlean_mcp_member(organisation uuid, reference text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select user_id from public.himjlean_members
  where organisation_id = organisation and left_at is null
    and (user_id::text = lower(btrim(reference)) or lower(email) = lower(btrim(reference)))
  limit 1;
$$;

-- Adresse d'un membre de l'organisation du projet, parti compris, pour l'affichage.
create function public.himjlean_mcp_member_email(project uuid, account uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.email from public.himjlean_projects p
  join public.himjlean_members m on m.organisation_id = p.organisation_id and m.user_id = account
  where p.id = project;
$$;

create or replace function public.himjlean_mcp_task_full(task public.himjlean_tasks) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', task.id, 'project_id', task.project_id, 'title', task.title, 'status', task.status,
    'priority', task.priority, 'created_at', task.created_at, 'version', task.version,
    'description', task.description, 'estimate_minutes', task.estimate_minutes,
    'dev_date', task.dev_date, 'previous_dev_date', task.previous_dev_date,
    'spent_minutes', task.spent_minutes, 'result', task.result,
    'requested_by', public.himjlean_mcp_member_email(task.project_id, task.requested_by),
    'realised_by', public.himjlean_mcp_member_email(task.project_id, task.realised_by),
    'created_by', public.himjlean_mcp_member_email(task.project_id, task.created_by),
    'updated_by', public.himjlean_mcp_member_email(task.project_id, task.updated_by),
    'updated_at', task.updated_at, 'source_id', task.source_id);
$$;

create or replace function public.himjlean_mcp_task_json(task public.himjlean_tasks, detailed boolean) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', task.id, 'title', task.title, 'status', task.status,
    'priority', task.priority, 'created_at', task.created_at, 'version', task.version,
    'realised_by', public.himjlean_mcp_member_email(task.project_id, task.realised_by))
  || case when detailed then jsonb_build_object(
    'description', task.description, 'estimate_minutes', task.estimate_minutes,
    'dev_date', task.dev_date, 'spent_minutes', task.spent_minutes, 'result', task.result,
    'requested_by', public.himjlean_mcp_member_email(task.project_id, task.requested_by),
    'created_by', public.himjlean_mcp_member_email(task.project_id, task.created_by),
    'updated_by', public.himjlean_mcp_member_email(task.project_id, task.updated_by),
    'updated_at', task.updated_at)
    else '{}'::jsonb end;
$$;

create or replace function public.himjlean_mcp_get_task(task_id uuid, requested_project_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare found public.himjlean_tasks; source_title text;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  select t.* into found
  from public.himjlean_tasks t
  join public.himjlean_projects p on p.id = t.project_id
  where t.id = task_id and public.himjlean_role(p.organisation_id) is not null
    and (requested_project_id is null or t.project_id = requested_project_id);
  if found.id is null then return null; end if;
  select s.title into source_title from public.himjlean_tasks s where s.id = found.source_id and s.project_id = found.project_id;
  return public.himjlean_mcp_task_full(found)
    || jsonb_build_object('source_title', source_title, 'my_role', public.himjlean_project_role(found.project_id));
end;
$$;

create or replace function public.himjlean_mcp_list_organisations() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.himjlean_mcp_session_active() then coalesce((
    select jsonb_agg(jsonb_build_object(
      'organisation_id', o.id, 'name', o.name, 'role', public.himjlean_role(o.id), 'shared', o.shared,
      'member_count', (select count(*) from public.himjlean_members m where m.organisation_id = o.id and m.left_at is null),
      'project_count', (select count(*) from public.himjlean_projects p where p.organisation_id = o.id)
    ) order by o.name)
    from public.himjlean_organisations o
    where public.himjlean_role(o.id) is not null
  ), '[]'::jsonb) end;
$$;

create or replace function public.himjlean_mcp_get_project(requested_project_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'project_id', p.id, 'name', p.name, 'summary', p.summary,
    'organisation_id', o.id, 'organisation_name', o.name, 'role', public.himjlean_role(o.id))
  from public.himjlean_projects p
  join public.himjlean_organisations o on o.id = p.organisation_id
  where p.id = requested_project_id
    and public.himjlean_role(o.id) is not null
    and (select public.himjlean_mcp_session_active());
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
    where p.id = target and public.himjlean_role(o.id) is not null;
  if chosen.id is null then return jsonb_build_object('error', 'not_found'); end if;
  delete from public.himjlean_mcp_sessions
    where session_id = public.himjlean_mcp_session_id() and updated_at < now() - interval '30 days';
  insert into public.himjlean_mcp_sessions (session_id, conversation_id, organisation_id, project_id)
    values (public.himjlean_mcp_session_id(), public.himjlean_mcp_conversation(), chosen.organisation_id, chosen.id)
    on conflict (session_id, conversation_id) do update
      set organisation_id = excluded.organisation_id, project_id = excluded.project_id, updated_at = now();
  return jsonb_build_object(
    'organisation_id', chosen.organisation_id, 'organisation_name', chosen.organisation_name,
    'project_id', chosen.id, 'project_name', chosen.name, 'role', public.himjlean_role(chosen.organisation_id));
end;
$$;

-- Liste des tâches : filtres par personne en plus des filtres existants.
drop function public.himjlean_mcp_list_tasks(uuid, text[], smallint[], text, text, date, date, date, date,
  integer, integer, integer, integer, boolean, boolean, boolean, text);

create function public.himjlean_mcp_list_tasks(
  requested_project_id uuid default null,
  statuses text[] default null,
  task_priorities smallint[] default null,
  title_fragment text default null,
  date_order text default 'oldest',
  dev_date_from date default null,
  dev_date_to date default null,
  created_from date default null,
  created_to date default null,
  estimate_min integer default null,
  estimate_max integer default null,
  spent_min integer default null,
  spent_max integer default null,
  has_description boolean default null,
  follow_ups_only boolean default false,
  with_details boolean default false,
  cursor_token text default null,
  assigned_to_me boolean default false,
  assigned_by_me boolean default false,
  created_by_member text default null,
  realised_by_member text default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  project uuid;
  organisation uuid;
  creator uuid;
  realiser uuid;
  me uuid := (select auth.uid());
  recent boolean := date_order = 'recent';
  parts text[];
  cursor_priority smallint;
  cursor_created timestamptz;
  cursor_id uuid;
  rows public.himjlean_tasks[];
  entries jsonb := '[]'::jsonb;
  last public.himjlean_tasks;
  item public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  project := coalesce(requested_project_id, (public.himjlean_mcp_selection()->>'project_id')::uuid);
  if project is null then return jsonb_build_object('error', 'no_project'); end if;
  select p.organisation_id into organisation from public.himjlean_projects p
  where p.id = project and public.himjlean_role(p.organisation_id) is not null;
  if organisation is null then return jsonb_build_object('error', 'not_found'); end if;

  if created_by_member is not null then
    creator := public.himjlean_mcp_member(organisation, created_by_member);
    if creator is null then return jsonb_build_object('error', 'unknown_member'); end if;
  end if;
  if realised_by_member is not null then
    realiser := public.himjlean_mcp_member(organisation, realised_by_member);
    if realiser is null then return jsonb_build_object('error', 'unknown_member'); end if;
  end if;

  if cursor_token is not null then
    -- Un curseur illisible (base64 invalide, champs manquants ou mal formés) est refusé proprement.
    begin
      parts := string_to_array(convert_from(decode(cursor_token, 'base64'), 'UTF8'), '|');
      if array_length(parts, 1) <> 3 then return jsonb_build_object('error', 'bad_cursor'); end if;
      cursor_priority := parts[1]::smallint;
      cursor_created := (parts[2] || '+00')::timestamptz;
      cursor_id := parts[3]::uuid;
    exception
      when others then return jsonb_build_object('error', 'bad_cursor');
    end;
  end if;

  select array_agg(t order by t.priority, case when recent then null else t.created_at end,
      case when recent then t.created_at end desc, t.id)
    into rows
  from public.himjlean_tasks t
  where t.project_id = project
    and (statuses is null or t.status = any (statuses))
    and (task_priorities is null or t.priority = any (task_priorities))
    and (title_fragment is null
      or public.himjlean_mcp_normalise(t.title) like '%' || public.himjlean_mcp_normalise(title_fragment) || '%')
    and (dev_date_from is null or t.dev_date >= dev_date_from)
    and (dev_date_to is null or t.dev_date <= dev_date_to)
    and (created_from is null or t.created_at >= created_from)
    and (created_to is null or t.created_at < created_to + 1)
    and (estimate_min is null or t.estimate_minutes >= estimate_min)
    and (estimate_max is null or t.estimate_minutes <= estimate_max)
    and (spent_min is null or t.spent_minutes >= spent_min)
    and (spent_max is null or t.spent_minutes <= spent_max)
    and (has_description is null or (t.description is not null) = has_description)
    and (not follow_ups_only or t.source_id is not null)
    and (not assigned_to_me or t.realised_by = me)
    and (not assigned_by_me or (t.created_by = me and t.realised_by is not null and t.realised_by <> me))
    and (creator is null or t.created_by = creator)
    and (realiser is null or t.realised_by = realiser)
    and (cursor_token is null or (
      t.priority > cursor_priority
      or (t.priority = cursor_priority and (
        case when recent then t.created_at < cursor_created else t.created_at > cursor_created end
        or (t.created_at = cursor_created and t.id > cursor_id)))))
  limit 11;

  if rows is null then
    return jsonb_build_object('project_id', project, 'my_role', public.himjlean_role(organisation), 'tasks', '[]'::jsonb, 'next_cursor', null);
  end if;

  foreach item in array rows[1:10] loop
    entries := entries || public.himjlean_mcp_task_json(item, with_details);
    last := item;
  end loop;

  return jsonb_build_object('project_id', project, 'my_role', public.himjlean_role(organisation), 'tasks', entries, 'next_cursor',
    case when array_length(rows, 1) > 10
      then public.himjlean_mcp_encode_cursor(last.priority, last.created_at, last.id) end);
end;
$$;

-- Création : demandeur et réalisateur désignés par e-mail ou identifiant.
drop function public.himjlean_mcp_create_task(uuid, text, text, integer, integer, uuid, uuid);

create function public.himjlean_mcp_create_task(
  task_id uuid,
  title text,
  description text default null,
  task_priority integer default 4,
  estimate_minutes integer default null,
  source_id uuid default null,
  requested_project_id uuid default null,
  requested_by text default null,
  realised_by text default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare project uuid; organisation uuid; requester uuid; realiser uuid; created public.himjlean_tasks;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if requested_project_id is null
    and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;
  select organisation_id into organisation from public.himjlean_projects where id = project;

  -- Rejouer la même création renvoie la tâche déjà enregistrée.
  select * into created from public.himjlean_tasks where id = task_id;
  if created.id is not null then
    if created.project_id <> project or created.created_by <> (select auth.uid())
    then return jsonb_build_object('error', 'not_found'); end if;
    return public.himjlean_mcp_task_full(created);
  end if;

  requester := public.himjlean_mcp_member(organisation, requested_by);
  realiser := public.himjlean_mcp_member(organisation, realised_by);
  if (requested_by is not null and requester is null) or (realised_by is not null and realiser is null)
  then return jsonb_build_object('error', 'unknown_member'); end if;

  begin
    insert into public.himjlean_tasks
      (id, project_id, title, description, priority, estimate_minutes, requested_by, realised_by, source_id)
    values (task_id, project, title, nullif(btrim(description), ''), coalesce(task_priority, 4)::smallint,
      estimate_minutes, coalesce(requester, (select auth.uid())), realiser, source_id)
    returning * into created;
  exception
    when check_violation then return jsonb_build_object('error', 'invalid_source');
    when insufficient_privilege then return jsonb_build_object('error', 'not_found');
  end;
  return public.himjlean_mcp_task_full(created);
end;
$$;

-- Modification : demandeur et réalisateur acceptés, par e-mail ou identifiant.
create or replace function public.himjlean_mcp_update_task(
  task_id uuid,
  expected_version integer,
  changes jsonb,
  requested_project_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare current public.himjlean_tasks; updated public.himjlean_tasks; organisation uuid; requester uuid; realiser uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if changes is null or jsonb_typeof(changes) <> 'object' or changes = '{}'::jsonb
  then return jsonb_build_object('error', 'no_changes'); end if;
  if exists (select 1 from jsonb_object_keys(changes) k where k <> all (array[
    'title', 'description', 'priority', 'estimate_minutes', 'dev_date', 'spent_minutes', 'result',
    'requested_by', 'realised_by']))
  then return jsonb_build_object('error', 'invalid_field'); end if;

  current := public.himjlean_mcp_owned_task(task_id, requested_project_id);
  if current.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if current.version <> expected_version
  then return jsonb_build_object('error', 'conflict', 'version', current.version,
    'task', public.himjlean_mcp_task_full(current)); end if;
  if current.status = 'prod' then return jsonb_build_object('error', 'locked'); end if;

  select organisation_id into organisation from public.himjlean_projects where id = current.project_id;
  requester := public.himjlean_mcp_member(organisation, changes->>'requested_by');
  realiser := public.himjlean_mcp_member(organisation, changes->>'realised_by');
  if (jsonb_typeof(changes->'requested_by') = 'string' and requester is null)
    or (jsonb_typeof(changes->'realised_by') = 'string' and realiser is null)
  then return jsonb_build_object('error', 'unknown_member'); end if;

  -- Une clé absente garde la valeur ; une clé à null vide le champ.
  begin
    update public.himjlean_tasks set
      title = case when changes ? 'title' then btrim(changes->>'title') else title end,
      description = case when changes ? 'description' then nullif(btrim(changes->>'description'), '') else description end,
      priority = case when changes ? 'priority' then coalesce((changes->>'priority')::smallint, 4) else priority end,
      estimate_minutes = case when changes ? 'estimate_minutes' then (changes->>'estimate_minutes')::integer else estimate_minutes end,
      dev_date = case when changes ? 'dev_date' then (changes->>'dev_date')::date else dev_date end,
      spent_minutes = case when changes ? 'spent_minutes' then (changes->>'spent_minutes')::integer else spent_minutes end,
      result = case when changes ? 'result' then nullif(btrim(changes->>'result'), '') else result end,
      requested_by = case when changes ? 'requested_by' then requester else himjlean_tasks.requested_by end,
      realised_by = case when changes ? 'realised_by' then realiser else himjlean_tasks.realised_by end
    where id = task_id and version = expected_version
    returning * into updated;
  exception
    when insufficient_privilege then return jsonb_build_object('error', 'locked');
    when check_violation or not_null_violation or invalid_text_representation
      or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range
    then return jsonb_build_object('error', 'invalid_value');
  end;
  if updated.id is null then return jsonb_build_object('error', 'conflict'); end if;
  return public.himjlean_mcp_task_full(updated);
end;
$$;

-- Cadrage : les suggestions en attente accompagnent les réponses.
create or replace function public.himjlean_mcp_cadrage_answers(requested_project_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare project uuid; organisation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if requested_project_id is null and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;
  select organisation_id into organisation from public.himjlean_projects where id = project;
  return jsonb_build_object('project_id', project, 'organisation_id', organisation,
    'my_role', public.himjlean_role(organisation),
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'question_id', a.question_id, 'answer', a.answer, 'applicable', a.applicable,
        'version', a.version, 'updated_at', a.updated_at) order by a.question_id)
      from public.himjlean_cadrage_answers a where a.project_id = project), '[]'::jsonb),
    'suggestions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'question_id', s.question_id, 'author', public.himjlean_mcp_member_email(project, s.author_id),
        'answer', s.answer, 'updated_at', s.updated_at) order by s.question_id, s.updated_at desc)
      from public.himjlean_cadrage_suggestions s where s.project_id = project), '[]'::jsonb));
end;
$$;

-- Un Admin propose : sa réponse devient une suggestion, que le Propriétaire applique ou refuse.
create or replace function public.himjlean_mcp_save_cadrage_answers(entries jsonb, requested_project_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  project uuid;
  member_role text;
  entry jsonb;
  question smallint;
  text_answer text;
  expected integer;
  saved public.himjlean_cadrage_answers;
  stored public.himjlean_cadrage_answers;
  results jsonb := '[]'::jsonb;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if jsonb_typeof(entries) is distinct from 'array'
    or jsonb_array_length(entries) not between 1 and 5
  then return jsonb_build_object('error', 'invalid_value'); end if;
  if requested_project_id is null and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;
  member_role := public.himjlean_project_role(project);
  if member_role = 'reader' then return jsonb_build_object('error', 'forbidden_role', 'role', member_role); end if;

  -- Chaque réponse est traitée seule : un conflit n'empêche pas d'enregistrer les autres.
  for entry in select value from jsonb_array_elements(entries) loop
    saved := null;
    begin
      question := (entry->>'question_id')::smallint;
      text_answer := nullif(btrim(entry->>'answer'), '');
      expected := coalesce((entry->>'version')::integer, 0);
      if text_answer is null then raise check_violation; end if;
      if member_role = 'admin' then
        insert into public.himjlean_cadrage_suggestions (project_id, question_id, answer)
        values (project, question, text_answer)
        on conflict (project_id, question_id, author_id) do update set answer = excluded.answer;
        results := results || jsonb_build_object('question_id', question, 'status', 'suggested', 'answer', text_answer);
        continue;
      end if;
      if expected = 0 then
        insert into public.himjlean_cadrage_answers (project_id, question_id, answer, applicable)
        values (project, question, text_answer, true)
        on conflict (project_id, question_id) do nothing
        returning * into saved;
      else
        update public.himjlean_cadrage_answers set answer = text_answer, applicable = true
        where project_id = project and question_id = question and version = expected
        returning * into saved;
      end if;
      if saved.question_id is not null then
        results := results || jsonb_build_object('question_id', question, 'status', 'saved',
          'answer', saved.answer, 'version', saved.version);
      else
        select * into stored from public.himjlean_cadrage_answers
        where project_id = project and question_id = question;
        results := results || jsonb_build_object('question_id', question, 'status', 'conflict',
          'answer', stored.answer, 'version', coalesce(stored.version, 0));
      end if;
    exception
      when check_violation or invalid_text_representation or numeric_value_out_of_range then
        results := results || jsonb_build_object('question_id', entry->'question_id', 'status', 'invalid');
    end;
  end loop;
  return jsonb_build_object('project_id', project, 'results', results);
end;
$$;

create function public.himjlean_mcp_review_cadrage_suggestion(
  question smallint, author text, decision text, requested_project_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare project uuid; organisation uuid; suggestion_author uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if decision not in ('apply', 'refuse') then return jsonb_build_object('error', 'invalid_value'); end if;
  if requested_project_id is null and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;
  select organisation_id into organisation from public.himjlean_projects where id = project;
  if public.himjlean_role(organisation) <> 'owner'
  then return jsonb_build_object('error', 'forbidden_role', 'role', public.himjlean_role(organisation)); end if;
  suggestion_author := public.himjlean_mcp_member(organisation, author);
  if suggestion_author is null then return jsonb_build_object('error', 'unknown_member'); end if;
  if decision = 'apply' then
    return public.himjlean_apply_cadrage_suggestion(project, question, suggestion_author);
  end if;
  delete from public.himjlean_cadrage_suggestions s
  where s.project_id = project and s.question_id = question and s.author_id = suggestion_author;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('question_id', question, 'refused', true);
end;
$$;

-- Organisation visée : celle donnée, sinon celle de la sélection de la conversation.
create function public.himjlean_mcp_target_organisation(target uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(target, (public.himjlean_mcp_selection()->>'organisation_id')::uuid);
$$;

create function public.himjlean_mcp_get_team(target_organisation uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); my_role text;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  my_role := public.himjlean_role(organisation);
  if my_role is null then return jsonb_build_object('error', 'not_found'); end if;
  return (
    select jsonb_build_object(
      'organisation_id', o.id, 'organisation_name', o.name, 'shared', o.shared, 'my_role', my_role,
      'alert', (select mine.alert from public.himjlean_my_organisations() mine where mine.id = o.id),
      'members', (
        select jsonb_agg(jsonb_build_object('email', m.email, 'role', m.role, 'member_id', m.user_id)
          order by m.role = 'owner' desc, m.joined_at)
        from public.himjlean_members m where m.organisation_id = o.id and m.left_at is null),
      'invitations', case when my_role = 'owner' then coalesce((
        select jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role, 'sent_at', i.sent_at,
          'expires_at', i.expires_at, 'expired', i.expires_at <= now()) order by i.sent_at desc)
        from public.himjlean_invitations i where i.organisation_id = o.id and i.status = 'pending'), '[]'::jsonb) end)
    from public.himjlean_organisations o where o.id = organisation);
end;
$$;

-- Invitations par le MCP. Le lien revient au serveur, qui envoie l'e-mail sans le montrer à l'agent.
create function public.himjlean_mcp_invite_member(invited_email text, invited_role text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation);
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  return public.himjlean_create_invitation(organisation, invited_email, invited_role);
end;
$$;

create function public.himjlean_mcp_pending_invitation(organisation uuid, invited_email text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.himjlean_invitations
  where organisation_id = organisation and email = lower(btrim(invited_email)) and status = 'pending';
$$;

create function public.himjlean_mcp_resend_invitation(invited_email text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); invitation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  invitation := public.himjlean_mcp_pending_invitation(organisation, invited_email);
  if invitation is null then return jsonb_build_object('error', 'not_found'); end if;
  return public.himjlean_resend_invitation(invitation);
end;
$$;

create function public.himjlean_mcp_revoke_invitation(invited_email text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); invitation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  invitation := public.himjlean_mcp_pending_invitation(organisation, invited_email);
  if invitation is null then return jsonb_build_object('error', 'not_found'); end if;
  return public.himjlean_revoke_invitation(invitation);
end;
$$;

create function public.himjlean_mcp_set_member_role(member text, new_role text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); member_id uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  member_id := public.himjlean_mcp_member(organisation, member);
  if member_id is null then return jsonb_build_object('error', 'unknown_member'); end if;
  return public.himjlean_set_member_role(organisation, member_id, new_role);
end;
$$;

create function public.himjlean_mcp_remove_member(member text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); member_id uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  member_id := public.himjlean_mcp_member(organisation, member);
  if member_id is null then return jsonb_build_object('error', 'unknown_member'); end if;
  return public.himjlean_remove_member(organisation, member_id);
end;
$$;

-- Notifications : liste paginée sans marquer comme lu, avec les noms utiles au texte.
create function public.himjlean_mcp_list_notifications(
  scope text default 'all',
  target_organisation uuid default null,
  target_project uuid default null,
  read_filter text default 'all',
  cursor_token text default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  selected uuid := (public.himjlean_mcp_selection()->>'project_id')::uuid;
  parts text[];
  cursor_at timestamptz;
  cursor_id uuid;
  rows jsonb;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if scope not in ('all', 'general') or read_filter not in ('all', 'unread', 'read')
  then return jsonb_build_object('error', 'invalid_value'); end if;
  if cursor_token is not null then
    begin
      parts := string_to_array(convert_from(decode(cursor_token, 'base64'), 'UTF8'), '|');
      if array_length(parts, 1) <> 2 then return jsonb_build_object('error', 'bad_cursor'); end if;
      cursor_at := parts[1]::timestamptz;
      cursor_id := parts[2]::uuid;
    exception
      when others then return jsonb_build_object('error', 'bad_cursor');
    end;
  end if;

  select jsonb_agg(entry order by position) into rows from (
    select row_number() over (order by n.updated_at desc, n.id desc) as position, jsonb_build_object(
      'id', n.id, 'kind', n.kind, 'payload', n.payload, 'read', n.read_at is not null,
      'organisation_id', n.organisation_id, 'organisation_name', o.name,
      'project_id', n.project_id, 'project_name', p.name, 'task_id', n.task_id,
      'actor_email', (select m.email from public.himjlean_members m where m.user_id = n.actor_id
        order by m.organisation_id = n.organisation_id desc limit 1),
      'updated_at', n.updated_at) as entry
    from public.himjlean_notifications n
    left join public.himjlean_organisations o on o.id = n.organisation_id
    left join public.himjlean_projects p on p.id = n.project_id
    where n.recipient_id = me
      and (scope <> 'general' or n.organisation_id is null)
      and (target_organisation is null or n.organisation_id = target_organisation)
      and (target_project is null or n.project_id = target_project)
      and (read_filter <> 'unread' or n.read_at is null)
      and (read_filter <> 'read' or n.read_at is not null)
      and (cursor_token is null or (n.updated_at, n.id) < (cursor_at, cursor_id))
    order by n.updated_at desc, n.id desc
    limit 21) page;

  return jsonb_build_object(
    'unread_total', (select count(*) from public.himjlean_notifications where recipient_id = me and read_at is null),
    'selected_project_id', selected,
    'selected_project_name', (select name from public.himjlean_projects where id = selected),
    'unread_in_selected_project', case when selected is null then null else
      (select count(*) from public.himjlean_notifications where recipient_id = me and read_at is null and project_id = selected) end,
    'notifications', coalesce((select jsonb_agg(value) from jsonb_array_elements(rows) with ordinality as e(value, position) where position <= 20), '[]'::jsonb),
    'next_cursor', case when jsonb_array_length(coalesce(rows, '[]'::jsonb)) > 20 then
      encode(convert_to((rows->19->>'updated_at') || '|' || (rows->19->>'id'), 'UTF8'), 'base64') end);
end;
$$;

create function public.himjlean_mcp_mark_notifications_read(
  notification_ids uuid[] default null,
  mark_all boolean default false,
  scope text default 'all',
  target_organisation uuid default null,
  target_project uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare marked integer;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if (notification_ids is null) = (not mark_all) or scope not in ('all', 'general')
  then return jsonb_build_object('error', 'invalid_value'); end if;
  update public.himjlean_notifications n set read_at = now()
  where n.recipient_id = (select auth.uid()) and n.read_at is null
    and (notification_ids is null or n.id = any (notification_ids))
    and (scope <> 'general' or n.organisation_id is null)
    and (target_organisation is null or n.organisation_id = target_organisation)
    and (target_project is null or n.project_id = target_project);
  get diagnostics marked = row_count;
  return jsonb_build_object('marked', marked);
end;
$$;

-- Diffusion d'une nouvelle version du plugin à chaque compte membre d'une organisation.
-- Lancée par scripts/notify-plugin-update.mjs. Une seule notification par compte et par version.
create function public.himjlean_notify_plugin_update(plugin_version text, message text) returns integer
language sql volatile security definer set search_path = ''
as $$
  with inserted as (
    insert into public.himjlean_notifications (recipient_id, kind, payload)
    select recipients.user_id, 'plugin_update', jsonb_build_object('version', plugin_version, 'message', message)
    from (select distinct user_id from public.himjlean_members where left_at is null) recipients
    where not exists (
      select 1 from public.himjlean_notifications n
      where n.recipient_id = recipients.user_id and n.kind = 'plugin_update' and n.payload->>'version' = plugin_version)
    returning 1)
  select count(*)::integer from inserted;
$$;

-- La page d'invitation relit l'organisation, pour qu'un Propriétaire réessaie l'envoi d'un lien.
create or replace function public.himjlean_invitation(token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'status', case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status end,
    'email', i.email, 'role', i.role, 'organisation_id', o.id, 'organisation_name', o.name, 'expires_at', i.expires_at,
    'inviter_email', (select email from public.himjlean_members where organisation_id = o.id and user_id = i.invited_by))
  from public.himjlean_invitations i
  join public.himjlean_organisations o on o.id = i.organisation_id
  where i.token_hash = sha256(convert_to(token, 'UTF8'));
$$;

revoke all on function public.himjlean_mcp_member(uuid, text), public.himjlean_mcp_member_email(uuid, uuid),
  public.himjlean_mcp_task_full(public.himjlean_tasks), public.himjlean_mcp_task_json(public.himjlean_tasks, boolean),
  public.himjlean_mcp_target_organisation(uuid), public.himjlean_mcp_pending_invitation(uuid, text),
  public.himjlean_notify_plugin_update(text, text)
  from public, anon, authenticated;

revoke all on function
  public.himjlean_mcp_list_tasks(uuid, text[], smallint[], text, text, date, date, date, date,
    integer, integer, integer, integer, boolean, boolean, boolean, text, boolean, boolean, text, text),
  public.himjlean_mcp_create_task(uuid, text, text, integer, integer, uuid, uuid, text, text),
  public.himjlean_mcp_review_cadrage_suggestion(smallint, text, text, uuid),
  public.himjlean_mcp_get_team(uuid),
  public.himjlean_mcp_invite_member(text, text, uuid),
  public.himjlean_mcp_resend_invitation(text, uuid),
  public.himjlean_mcp_revoke_invitation(text, uuid),
  public.himjlean_mcp_set_member_role(text, text, uuid),
  public.himjlean_mcp_remove_member(text, uuid),
  public.himjlean_mcp_list_notifications(text, uuid, uuid, text, text),
  public.himjlean_mcp_mark_notifications_read(uuid[], boolean, text, uuid, uuid)
  from public, anon;
grant execute on function
  public.himjlean_mcp_list_tasks(uuid, text[], smallint[], text, text, date, date, date, date,
    integer, integer, integer, integer, boolean, boolean, boolean, text, boolean, boolean, text, text),
  public.himjlean_mcp_create_task(uuid, text, text, integer, integer, uuid, uuid, text, text),
  public.himjlean_mcp_review_cadrage_suggestion(smallint, text, text, uuid),
  public.himjlean_mcp_get_team(uuid),
  public.himjlean_mcp_invite_member(text, text, uuid),
  public.himjlean_mcp_resend_invitation(text, uuid),
  public.himjlean_mcp_revoke_invitation(text, uuid),
  public.himjlean_mcp_set_member_role(text, text, uuid),
  public.himjlean_mcp_remove_member(text, uuid),
  public.himjlean_mcp_list_notifications(text, uuid, uuid, text, text),
  public.himjlean_mcp_mark_notifications_read(uuid[], boolean, text, uuid, uuid)
  to authenticated;

