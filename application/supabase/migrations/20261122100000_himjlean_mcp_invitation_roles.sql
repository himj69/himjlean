-- Un Admin ou un Reader qui renvoie ou révoque une invitation par le MCP reçoit un refus de rôle,
-- et non « introuvable » : la fonction web masque l'invitation, le MCP nomme la raison.
create or replace function public.himjlean_mcp_resend_invitation(invited_email text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); invitation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  if public.himjlean_role(organisation) is null then return jsonb_build_object('error', 'not_found'); end if;
  if public.himjlean_role(organisation) <> 'owner' then return jsonb_build_object('error', 'forbidden'); end if;
  invitation := public.himjlean_mcp_pending_invitation(organisation, invited_email);
  if invitation is null then return jsonb_build_object('error', 'not_found'); end if;
  return public.himjlean_resend_invitation(invitation);
end;
$$;

create or replace function public.himjlean_mcp_revoke_invitation(invited_email text, target_organisation uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare organisation uuid := public.himjlean_mcp_target_organisation(target_organisation); invitation uuid;
begin
  if not public.himjlean_mcp_session_active() then return null; end if;
  if organisation is null then return jsonb_build_object('error', 'no_organisation'); end if;
  if public.himjlean_role(organisation) is null then return jsonb_build_object('error', 'not_found'); end if;
  if public.himjlean_role(organisation) <> 'owner' then return jsonb_build_object('error', 'forbidden'); end if;
  invitation := public.himjlean_mcp_pending_invitation(organisation, invited_email);
  if invitation is null then return jsonb_build_object('error', 'not_found'); end if;
  return public.himjlean_revoke_invitation(invitation);
end;
$$;
