-- Étape 6 : lecture et enregistrement du cadrage stratégique depuis le MCP.
-- Le catalogue des questions reste dans l'application ; la base ne stocke que les réponses.

create function public.himjlean_mcp_cadrage_answers(requested_project_id uuid default null) returns jsonb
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
  return jsonb_build_object('project_id', project, 'organisation_id', organisation, 'answers', coalesce((
    select jsonb_agg(jsonb_build_object(
      'question_id', a.question_id, 'answer', a.answer, 'applicable', a.applicable,
      'version', a.version, 'updated_at', a.updated_at) order by a.question_id)
    from public.himjlean_cadrage_answers a where a.project_id = project), '[]'::jsonb));
end;
$$;

create function public.himjlean_mcp_save_cadrage_answers(entries jsonb, requested_project_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  project uuid;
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

  -- Chaque réponse est traitée seule : un conflit n'empêche pas d'enregistrer les autres.
  for entry in select value from jsonb_array_elements(entries) loop
    saved := null;
    begin
      question := (entry->>'question_id')::smallint;
      text_answer := nullif(btrim(entry->>'answer'), '');
      expected := coalesce((entry->>'version')::integer, 0);
      if text_answer is null then raise check_violation; end if;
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

revoke all on function
  public.himjlean_mcp_cadrage_answers(uuid), public.himjlean_mcp_save_cadrage_answers(jsonb, uuid)
from public, anon, authenticated;

grant execute on function
  public.himjlean_mcp_cadrage_answers(uuid), public.himjlean_mcp_save_cadrage_answers(jsonb, uuid)
to authenticated;
