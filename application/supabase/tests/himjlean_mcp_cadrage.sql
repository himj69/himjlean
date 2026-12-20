\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
 ('a0000000-0000-4000-8000-000000000001'),
 ('a0000000-0000-4000-8000-000000000002');
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method)
values ('b0000000-0000-4000-8000-000000000001', 'manual', 'http://localhost/callback', 'authorization_code', 'public', 'none');
insert into auth.sessions (id, user_id, oauth_client_id) values
 ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001');
insert into public.himjlean_mcp_clients (client_id, audience) values
 ('b0000000-0000-4000-8000-000000000001', 'http://127.0.0.1:3100/mcp');
insert into public.himjlean_organisations (id, owner_id, name) values
 ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Atelier Démo');
insert into public.himjlean_projects (id, organisation_id, name) values
 ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Parcours d’inscription');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000001","aud":"http://127.0.0.1:3100/mcp"}';

do $$
begin
  if public.himjlean_mcp_cadrage_answers()->>'error' is distinct from 'no_project'
  then raise exception 'Reading the cadrage without a project must ask for one'; end if;
  perform public.himjlean_mcp_select_project('e0000000-0000-4000-8000-000000000001');
  if jsonb_array_length(public.himjlean_mcp_cadrage_answers()->'answers') <> 0
  then raise exception 'A new project starts without answers'; end if;
end $$;

do $$
declare saved jsonb;
begin
  saved := public.himjlean_mcp_save_cadrage_answers(
    '[{"question_id": 1, "answer": "Les équipes perdent leurs décisions UX", "version": 0},
      {"question_id": 2, "answer": "Les fondateurs de SaaS", "version": 0}]');
  if saved->'results'->0->>'status' is distinct from 'saved'
    or saved->'results'->1->>'status' is distinct from 'saved'
    or (saved->'results'->0->>'version')::int <> 1
  then raise exception 'A first answer must be saved with version 1 (reponse: %)', saved; end if;
end $$;

do $$
declare saved jsonb;
begin
  saved := public.himjlean_mcp_save_cadrage_answers(
    '[{"question_id": 1, "answer": "Les équipes oublient leurs décisions UX", "version": 1},
      {"question_id": 2, "answer": "Écrasement périmé", "version": 99},
      {"question_id": 3, "answer": "Garder une trace des choix", "version": 0}]');
  if saved->'results'->0->>'status' is distinct from 'saved' or (saved->'results'->0->>'version')::int <> 2
  then raise exception 'An answer with the right version must be overwritten (reponse: %)', saved; end if;
  if saved->'results'->1->>'status' is distinct from 'conflict'
    or saved->'results'->1->>'answer' is distinct from 'Les fondateurs de SaaS'
  then raise exception 'A stale answer must report the stored value (reponse: %)', saved; end if;
  if saved->'results'->2->>'status' is distinct from 'saved'
  then raise exception 'A conflict must not block the other answers (reponse: %)', saved; end if;
end $$;

do $$
begin
  if public.himjlean_mcp_save_cadrage_answers(jsonb_build_array(jsonb_build_object(
    'question_id', 4, 'answer', repeat('a', 301), 'version', 0)))->'results'->0->>'status' is distinct from 'invalid'
  then raise exception 'An answer over 300 characters must be refused'; end if;
  if public.himjlean_mcp_save_cadrage_answers(
    '[{"question_id": 18, "answer": "Hors catalogue", "version": 0}]')->'results'->0->>'status' is distinct from 'invalid'
  then raise exception 'An unknown question must be refused'; end if;
  if public.himjlean_mcp_save_cadrage_answers(
    '[{"question_id": 5, "answer": "   ", "version": 0}]')->'results'->0->>'status' is distinct from 'invalid'
  then raise exception 'An empty answer must never be written'; end if;
  if public.himjlean_mcp_save_cadrage_answers(
    '[{"question_id":5,"answer":"a","version":0},{"question_id":6,"answer":"a","version":0},{"question_id":7,"answer":"a","version":0},{"question_id":8,"answer":"a","version":0},{"question_id":9,"answer":"a","version":0},{"question_id":10,"answer":"a","version":0}]')->>'error'
    is distinct from 'invalid_value'
  then raise exception 'A batch above five answers must be refused'; end if;
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000002","client_id":"b0000000-0000-4000-8000-000000000001","session_id":"c0000000-0000-4000-8000-000000000002","aud":"http://127.0.0.1:3100/mcp"}';
do $$
begin
  if public.himjlean_mcp_cadrage_answers('e0000000-0000-4000-8000-000000000001')->>'error' is distinct from 'not_found'
    or public.himjlean_mcp_save_cadrage_answers('[{"question_id": 1, "answer": "Intrusion", "version": 0}]',
      'e0000000-0000-4000-8000-000000000001')->>'error' is distinct from 'not_found'
  then raise exception 'Another account must not read or write a foreign cadrage'; end if;
end $$;

reset role;
do $$
begin
  if (select count(*) from public.himjlean_cadrage_answers
    where project_id = 'e0000000-0000-4000-8000-000000000001') <> 3
  then raise exception 'Only the three valid answers must be stored'; end if;
  if (select answer from public.himjlean_cadrage_answers
    where project_id = 'e0000000-0000-4000-8000-000000000001' and question_id = 2) is distinct from 'Les fondateurs de SaaS'
  then raise exception 'A stale write must leave the stored answer intact'; end if;
end $$;

rollback;
