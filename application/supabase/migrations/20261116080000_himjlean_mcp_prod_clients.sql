-- Applications OAuth des agents en production, liées à l'adresse publique du serveur MCP.
-- La ligne n'est créée que si l'application existe dans le projet : sans effet sur Dev et Préprod.
insert into public.himjlean_mcp_clients (client_id, audience, kind)
select c.id, 'https://www.himjconception.com/mcp', v.kind
from (values
  ('8e61d1a5-7f08-4e7e-93ee-bc8e82f127b3'::uuid, 'codex'),
  ('f7ce08eb-3be9-4a12-a7c2-32b43c00c834'::uuid, 'claude-code'),
  ('33418133-8264-49f5-b955-ffe5cf95171b'::uuid, 'opencode')
) as v(id, kind)
join auth.oauth_clients c on c.id = v.id
on conflict (client_id) do update set audience = excluded.audience, kind = excluded.kind;
