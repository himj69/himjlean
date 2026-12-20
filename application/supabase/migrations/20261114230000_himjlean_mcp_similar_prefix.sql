-- Recherche de doublons : deux mots se rapprochent quand l'un commence l'autre
-- et que le plus court a au moins quatre lettres (tache / taches, supp / suppression).
create or replace function public.himjlean_mcp_find_similar_tasks(title text, requested_project_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare project uuid; words text[] := public.himjlean_mcp_title_words(title);
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if requested_project_id is null and (public.himjlean_mcp_selection()->>'project_id') is null
  then return jsonb_build_object('error', 'no_project'); end if;
  project := public.himjlean_mcp_scope(requested_project_id);
  if project is null then return jsonb_build_object('error', 'not_found'); end if;

  return jsonb_build_object('project_id', project, 'tasks', coalesce((
    select jsonb_agg(ranked.entry order by ranked.score desc, ranked.created_at)
    from (
      select t.created_at, cardinality(shared.words) as score,
        jsonb_build_object(
          'id', t.id, 'title', t.title, 'status', t.status, 'version', t.version,
          'shared_words', to_jsonb(shared.words),
          'reason', 'Mots en commun : ' || array_to_string(shared.words, ', ')) as entry
      from public.himjlean_tasks t
      cross join lateral (
        select coalesce(array_agg(w order by w), '{}') as words
        from unnest(public.himjlean_mcp_title_words(t.title)) as w
        where exists (
          select 1 from unnest(words) as q
          where w = q
            or (least(length(w), length(q)) >= 4 and (w like q || '%' or q like w || '%')))
      ) shared
      where t.project_id = project and cardinality(shared.words) > 0
      order by cardinality(shared.words) desc, t.created_at
      limit 5
    ) ranked), '[]'::jsonb));
end;
$$;
