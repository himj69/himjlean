\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
 ('a0000000-0000-4000-8000-000000000001', 'proprietaire@himj.test'),
 ('a0000000-0000-4000-8000-000000000002', 'voisin@himj.test');
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method)
values ('b0000000-0000-4000-8000-000000000001', 'manual', 'http://localhost/callback', 'authorization_code', 'public', 'none');
insert into auth.sessions (id, user_id, oauth_client_id) values
 ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001');
insert into public.himjlean_mcp_clients (client_id, audience) values
 ('b0000000-0000-4000-8000-000000000001', 'http://127.0.0.1:3100/mcp');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Atelier Démo'),
 ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Études Créatives'),
 ('d0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Organisation voisine');
insert into public.himjlean_projects (id, organisation_id, name, summary) values
 ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Parcours d’inscription', 'Revue du tunnel'),
 ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000002', 'Refonte Éditoriale', null),
 ('e0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000003', 'Projet voisin', null);

insert into public.himjlean_tasks (id, project_id, created_by, title, status, priority, created_at, description, estimate_minutes)
select
  ('f0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
  'e0000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000001',
  'Tâche ' || n,
  case when n % 5 = 0 then 'abandoned' else 'waiting' end,
  n % 5,
  timestamptz '2026-01-01 08:00:00+01' + (n || ' hours')::interval,
  case when n % 2 = 0 then 'Description ' || n else null end,
  n * 10
from generate_series(1, 12) as n;
insert into public.himjlean_tasks (id, project_id, created_by, title, status, dev_date, spent_minutes, result) values
 ('f0000000-0000-4000-8000-000000000020', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Livrée en dev', 'dev', '2026-02-10', 90, 'Fait côté dev'),
 ('f0000000-0000-4000-8000-000000000021', 'e0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Tâche voisine', 'waiting', null, null, null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"authenticated"}';
do $$
begin
  if public.himjlean_mcp_list_organisations() is not null
    or public.himjlean_mcp_select_organisation('d0000000-0000-4000-8000-000000000001') is not null
    or public.himjlean_mcp_list_tasks() is not null
  then raise exception 'A web audience must not reach the MCP functions'; end if;
end $$;

set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"http://127.0.0.1:3100/mcp"}';

do $$
declare organisations jsonb := public.himjlean_mcp_list_organisations();
begin
  if jsonb_array_length(organisations) <> 2 then raise exception 'Only the owned organisations must be listed'; end if;
  if organisations->0->>'name' is distinct from 'Atelier Démo'
    or (organisations->0->>'project_count')::int <> 1
  then raise exception 'Organisations must carry their project count'; end if;
end $$;

do $$
begin
  if public.himjlean_mcp_list_projects()->>'error' is distinct from 'no_organisation'
  then raise exception 'Listing projects without a selection must ask for an organisation'; end if;
  if public.himjlean_mcp_list_tasks()->>'error' is distinct from 'no_project'
  then raise exception 'Listing tasks without a selection must ask for a project'; end if;
  if public.himjlean_mcp_select_organisation('d0000000-0000-4000-8000-000000000003')->>'error' is distinct from 'not_found'
  then raise exception 'Another account organisation must stay invisible'; end if;
  if public.himjlean_mcp_select_project('e0000000-0000-4000-8000-000000000003')->>'error' is distinct from 'not_found'
  then raise exception 'Another account project must stay invisible'; end if;
end $$;

do $$
declare chosen jsonb := public.himjlean_mcp_select_project('e0000000-0000-4000-8000-000000000001');
begin
  if chosen->>'organisation_id' is distinct from 'd0000000-0000-4000-8000-000000000001'
  then raise exception 'Selecting a project must record its organisation'; end if;
  if public.himjlean_mcp_selection()->>'project_id' is distinct from 'e0000000-0000-4000-8000-000000000001'
  then raise exception 'The selection must be remembered'; end if;
  if jsonb_array_length(public.himjlean_mcp_list_projects()->'projects') <> 1
  then raise exception 'Projects must be scoped to the selected organisation'; end if;
end $$;

do $$
begin
  perform public.himjlean_mcp_select_organisation('d0000000-0000-4000-8000-000000000002');
  if public.himjlean_mcp_selection()->>'project_id' is not null
  then raise exception 'Changing organisation must forget the project'; end if;
end $$;

do $$
declare found jsonb := public.himjlean_mcp_find_projects('editoriale');
begin
  if jsonb_array_length(found->'projects') <> 1
    or found->'projects'->0->>'project_id' is distinct from 'e0000000-0000-4000-8000-000000000002'
  then raise exception 'Searching a project must ignore case and accents'; end if;
  if jsonb_array_length(public.himjlean_mcp_find_projects('voisin')->'projects') <> 0
  then raise exception 'Searching must not cross accounts'; end if;
end $$;

do $$
declare page jsonb; second jsonb; token text;
begin
  perform public.himjlean_mcp_select_project('e0000000-0000-4000-8000-000000000001');
  page := public.himjlean_mcp_list_tasks();
  if jsonb_array_length(page->'tasks') <> 10 then raise exception 'A page must hold ten tasks'; end if;
  if page->'tasks'->0->>'version' is null or page->'tasks'->0->>'description' is not null
  then raise exception 'A light page carries the version without the description'; end if;
  token := page->>'next_cursor';
  if token is null then raise exception 'A full page must offer a cursor'; end if;
  second := public.himjlean_mcp_list_tasks(cursor_token => token);
  if jsonb_array_length(second->'tasks') <> 3 or second->>'next_cursor' is not null
  then raise exception 'The cursor must return the remaining tasks once'; end if;
  if exists (
    select 1 from jsonb_array_elements(page->'tasks') a
    join jsonb_array_elements(second->'tasks') b on a->>'id' = b->>'id')
  then raise exception 'Pages must not overlap'; end if;
  -- Un curseur illisible doit être refusé proprement, pas faire échouer l'appel.
  if public.himjlean_mcp_list_tasks(cursor_token => 'xxx')->>'error' is distinct from 'bad_cursor'
    or public.himjlean_mcp_list_tasks(cursor_token => encode(convert_to('a|b|c', 'UTF8'), 'base64'))->>'error'
      is distinct from 'bad_cursor'
  then raise exception 'An unreadable cursor must return bad_cursor'; end if;
end $$;

do $$
begin
  if jsonb_array_length(public.himjlean_mcp_list_tasks(statuses => array['abandoned'])->'tasks') <> 2
  then raise exception 'The status filter must narrow the list'; end if;
  if jsonb_array_length(public.himjlean_mcp_list_tasks(title_fragment => 'tache 1')->'tasks') <> 4
  then raise exception 'The title filter must ignore case and accents'; end if;
  if jsonb_array_length(public.himjlean_mcp_list_tasks(has_description => false)->'tasks') <> 7
  then raise exception 'The description filter must split the list'; end if;
  if jsonb_array_length(public.himjlean_mcp_list_tasks(dev_date_from => '2026-02-01')->'tasks') <> 1
  then raise exception 'The dev date filter must keep delivered work only'; end if;
  if jsonb_array_length(public.himjlean_mcp_list_tasks(estimate_max => 30)->'tasks') <> 3
  then raise exception 'The estimate filter must bound the list'; end if;
  if not exists (
    select 1 from jsonb_array_elements(public.himjlean_mcp_list_tasks(with_details => true)->'tasks') t
    where t->>'description' is not null)
  then raise exception 'The detailed page must carry descriptions'; end if;
end $$;

do $$
declare task jsonb := public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000020');
begin
  if task->>'title' is distinct from 'Livrée en dev'
    or task->>'result' is distinct from 'Fait côté dev'
    or (task->>'spent_minutes')::int <> 90
  then raise exception 'A task must be returned in full'; end if;
  if public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000021') is not null
  then raise exception 'Another account task must stay invisible'; end if;
end $$;

-- Lot 2 : création et démarrage.
do $$
declare created jsonb; again jsonb;
begin
  perform public.himjlean_mcp_select_project('e0000000-0000-4000-8000-000000000001');
  created := public.himjlean_mcp_create_task(
    'f0000000-0000-4000-8000-000000000030', 'Nouvelle tâche MCP', 'Depuis l’agent', 1, 45, null);
  if created->>'status' is distinct from 'waiting'
    or created->>'requested_by' is distinct from 'proprietaire@himj.test'
    or (created->>'version')::int <> 1
  then raise exception 'A created task must start waiting, requested by the connected account'; end if;
  again := public.himjlean_mcp_create_task(
    'f0000000-0000-4000-8000-000000000030', 'Nouvelle tâche MCP', null, null, null, null);
  if again->>'id' is distinct from created->>'id' or (again->>'version')::int <> 1
  then raise exception 'Replaying a creation must return the same task'; end if;
  if exists (select 1 from public.himjlean_tasks) or exists (select 1 from public.himjlean_projects)
  then raise exception 'An MCP token must never read the tables directly'; end if;
end $$;

do $$
begin
  if public.himjlean_mcp_create_task(
    'f0000000-0000-4000-8000-000000000031', 'Suivi impossible', null, null, null,
    'f0000000-0000-4000-8000-000000000001')->>'error' is distinct from 'invalid_source'
  then raise exception 'A follow-up source must be delivered in dev or prod'; end if;
  if public.himjlean_mcp_create_task(
    'f0000000-0000-4000-8000-000000000032', 'Suivi valide', null, null, null,
    'f0000000-0000-4000-8000-000000000020')->>'source_id' is distinct from 'f0000000-0000-4000-8000-000000000020'
  then raise exception 'A follow-up from a dev task must be accepted'; end if;
end $$;

do $$
declare started jsonb; current_version integer;
begin
  current_version := (public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000030')->>'version')::int;
  if current_version is null then raise exception 'Reading the created task version failed'; end if;
  if public.himjlean_mcp_set_task_status(
    'f0000000-0000-4000-8000-000000000030', current_version + 5, 'doing', false)->>'error'
    is distinct from 'conflict'
  then raise exception 'A stale version must be refused'; end if;
  started := public.himjlean_mcp_set_task_status(
    'f0000000-0000-4000-8000-000000000030', current_version, 'doing', false);
  if started->>'status' is distinct from 'doing' or (started->>'version')::int <> current_version + 1
  then raise exception 'Starting a task must bump its version (reponse: %)', started; end if;
end $$;

do $$
declare current_version integer; delivered jsonb;
begin
  current_version := (public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000030')->>'version')::int;
  if public.himjlean_mcp_set_task_status(
    'f0000000-0000-4000-8000-000000000030', current_version, 'dev', false)->>'error'
    is distinct from 'confirmation_required'
  then raise exception 'Validating in dev must require an explicit confirmation'; end if;
  delivered := public.himjlean_mcp_set_task_status(
    'f0000000-0000-4000-8000-000000000030', current_version, 'dev', true);
  if delivered->>'status' is distinct from 'dev'
    or delivered->>'realised_by' is distinct from 'proprietaire@himj.test'
    or delivered->>'dev_date' is null
  then raise exception 'Validating in dev must record the doer and the date'; end if;
end $$;

-- Lot 3 : édition partielle.
-- Sélection par conversation : deux chats d'une même session ne se perturbent pas.
do $$
begin
  perform set_config('request.headers', '{"x-himjlean-conversation":"chat-a"}', true);
  perform public.himjlean_mcp_select_project('e0000000-0000-4000-8000-000000000001');
  perform set_config('request.headers', '{"x-himjlean-conversation":"chat-b"}', true);
  if public.himjlean_mcp_selection()->>'project_id' is not null
  then raise exception 'A new conversation must start without a project'; end if;
  perform public.himjlean_mcp_select_organisation('d0000000-0000-4000-8000-000000000002');
  perform set_config('request.headers', '{"x-himjlean-conversation":"chat-a"}', true);
  if public.himjlean_mcp_selection()->>'project_id' is distinct from 'e0000000-0000-4000-8000-000000000001'
  then raise exception 'Another conversation must not change this selection'; end if;
  perform set_config('request.headers', '{}', true);
end $$;

do $$
declare edited jsonb;
begin
  edited := public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000032', 1,
    '{"description": "Ajoutée par l’agent"}');
  if edited->>'description' is distinct from 'Ajoutée par l’agent'
    or edited->>'title' is distinct from 'Suivi valide' or (edited->>'version')::int <> 2
  then raise exception 'An edit must change only the given field'; end if;
  edited := public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000032', 2,
    '{"estimate_minutes": 30}');
  if edited->>'description' is distinct from 'Ajoutée par l’agent' or (edited->>'estimate_minutes')::int <> 30
  then raise exception 'An absent field must be preserved'; end if;
  edited := public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000032', 3,
    '{"description": null}');
  if edited->>'description' is not null or (edited->>'estimate_minutes')::int <> 30
  then raise exception 'A null field must be cleared explicitly'; end if;
  if public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000032', 1,
    '{"title": "Trop tard"}')->>'error' is distinct from 'conflict'
  then raise exception 'A stale edit must be refused'; end if;
  if public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000032', 4,
    '{"created_by": "a0000000-0000-4000-8000-000000000002"}')->>'error' is distinct from 'invalid_field'
  then raise exception 'Only the editable fields may change'; end if;
  if public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000032', 4,
    '{"title": null}')->>'error' is distinct from 'invalid_value'
  then raise exception 'A title cannot be cleared'; end if;
end $$;

do $$
declare current_version integer;
begin
  current_version := (public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000030')->>'version')::int;
  if public.himjlean_mcp_set_task_status('f0000000-0000-4000-8000-000000000030', current_version, 'prod', true)->>'status'
    is distinct from 'prod'
  then raise exception 'Validating in prod with confirmation must be accepted'; end if;
  if public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000030', current_version + 1,
    '{"title": "Après livraison"}')->>'error' is distinct from 'locked'
  then raise exception 'A delivered task must stay locked'; end if;
end $$;

-- Lot 4 : doublons et suppression.
do $$
declare candidates jsonb := public.himjlean_mcp_find_similar_tasks('Nouvelle tâche à valider');
begin
  if candidates->'tasks'->0->>'id' is distinct from 'f0000000-0000-4000-8000-000000000030'
    or candidates->'tasks'->0->>'reason' not like '%nouvelle%'
    or jsonb_array_length(candidates->'tasks') > 5
  then raise exception 'Similar tasks must be ranked by shared words and explained (reponse: %)', candidates; end if;
  if jsonb_array_length(public.himjlean_mcp_find_similar_tasks('xy')->'tasks') <> 0
  then raise exception 'Short words must not create matches'; end if;
  -- Un mot qui commence l'autre se rapproche (singulier et pluriel, abréviation), pas les mots de trois lettres.
  candidates := public.himjlean_mcp_find_similar_tasks('Nouvelles tâches à vérifier');
  if candidates->'tasks'->0->>'id' is distinct from 'f0000000-0000-4000-8000-000000000030'
    or candidates->'tasks'->0->>'reason' not like '%tache%'
  then raise exception 'A plural must match its singular (reponse: %)', candidates; end if;
  if jsonb_array_length(public.himjlean_mcp_find_similar_tasks('Tes')->'tasks') <> 0
  then raise exception 'A three-letter word must only match itself'; end if;
end $$;

do $$
declare current_version integer;
begin
  if public.himjlean_mcp_delete_task('f0000000-0000-4000-8000-000000000001', 99)->>'error' is distinct from 'conflict'
  then raise exception 'A stale deletion must be refused'; end if;
  if public.himjlean_mcp_delete_task('f0000000-0000-4000-8000-000000000020', 1)->>'error' is distinct from 'locked'
  then raise exception 'A task validated in dev must not be deleted'; end if;
  current_version := (public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000032')->>'version')::int;
  if public.himjlean_mcp_delete_task('f0000000-0000-4000-8000-000000000032', current_version)->>'deleted' is distinct from 'true'
  then raise exception 'A waiting task must be deletable'; end if;
  if public.himjlean_mcp_get_task('f0000000-0000-4000-8000-000000000032') is not null
  then raise exception 'A deleted task must be gone'; end if;
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000002","aud":"http://127.0.0.1:3100/mcp"}';
do $$
begin
  if public.himjlean_mcp_create_task(
    'f0000000-0000-4000-8000-000000000033', 'Intrusion', null, null, null,
    null, 'e0000000-0000-4000-8000-000000000001')->>'error' is distinct from 'not_found'
  then raise exception 'Another account must not create in a foreign project'; end if;
  if public.himjlean_mcp_set_task_status(
    'f0000000-0000-4000-8000-000000000030', 1, 'doing', false)->>'error' is distinct from 'not_found'
  then raise exception 'Another account must not change a foreign task'; end if;
  if public.himjlean_mcp_update_task('f0000000-0000-4000-8000-000000000001', 1,
    '{"title": "Intrusion"}')->>'error' is distinct from 'not_found'
    or public.himjlean_mcp_delete_task('f0000000-0000-4000-8000-000000000001', 1)->>'error' is distinct from 'not_found'
    or public.himjlean_mcp_find_similar_tasks('Tâche', 'e0000000-0000-4000-8000-000000000001')->>'error'
      is distinct from 'not_found'
  then raise exception 'Another account must not edit, delete or search a foreign project'; end if;
end $$;

reset role;
do $$
begin
  if (select count(*) from public.himjlean_tasks where id = 'f0000000-0000-4000-8000-000000000030') <> 1
  then raise exception 'A replayed creation must leave a single task'; end if;
end $$;

rollback;
