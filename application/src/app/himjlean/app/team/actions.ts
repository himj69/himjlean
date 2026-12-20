"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendInvitationEmail, type InvitationMail } from "@/lib/himjlean/invitation-email";
import { appPath, isId, isInvitationToken, organisationPath } from "@/lib/himjlean/paths";
import { teamError, type Role } from "@/lib/himjlean/roles";
import { requireUser } from "@/lib/himjlean/supabase";

// Invitation créée ou renvoyée. Le jeton n'est rendu que si l'e-mail n'a pas pu partir, pour copier le lien.
export type InvitationResult = { email: string; expiresAt: string; sent: boolean; token?: string };
export type InvitationState = { error?: string; invitation?: InvitationResult };
type Result = { error?: string };

const settingsPath = (organisationId: string) => `${organisationPath(organisationId)}/parametres`;

// Les fonctions SQL vérifient le rôle et les limites. Elles renvoient le lien en clair une seule fois.
async function deliver(data: (Partial<InvitationMail> & { error?: string }) | null): Promise<InvitationState> {
  if (!data?.token || !data.email || !data.expires_at || !data.role || !data.organisation_name) return { error: teamError(data?.error) };
  const mail: InvitationMail = {
    token: data.token, email: data.email, role: data.role, expires_at: data.expires_at,
    organisation_name: data.organisation_name, inviter_email: data.inviter_email ?? null,
  };
  const sent = await sendInvitationEmail(mail);
  return { invitation: { email: mail.email, expiresAt: mail.expires_at, sent, token: sent ? undefined : mail.token } };
}

export async function inviteMember(organisationId: string, _: InvitationState, form: FormData): Promise<InvitationState> {
  if (!isId(organisationId)) return { error: teamError("not_found") };
  const role = form.get("role");
  if (role !== "admin" && role !== "reader") return { error: teamError("invalid_role") };
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_create_invitation", {
    organisation: organisationId, invited_email: String(form.get("email") ?? ""), invited_role: role,
  });
  if (error) return { error: teamError(null) };
  revalidatePath(settingsPath(organisationId));
  return deliver(data);
}

export async function resendInvitation(organisationId: string, invitationId: string): Promise<InvitationState> {
  if (!isId(organisationId) || !isId(invitationId)) return { error: teamError("not_found") };
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_resend_invitation", { invitation_id: invitationId });
  if (error) return { error: teamError(null) };
  revalidatePath(settingsPath(organisationId));
  return deliver(data);
}

// Nouvel essai d'envoi du même lien après un échec, sans attendre le délai entre deux invitations.
export async function retryInvitationEmail(organisationId: string, token: string): Promise<InvitationState> {
  if (!isId(organisationId) || !isInvitationToken(token)) return { error: teamError("not_found") };
  const { client } = await requireUser();
  const [invitation, role] = await Promise.all([
    client.rpc("himjlean_invitation", { token }),
    client.rpc("himjlean_role", { organisation: organisationId }),
  ]);
  const data = invitation.data as (InvitationMail & { status: string; organisation_id: string }) | null;
  if (invitation.error || role.error || role.data !== "owner" || data?.organisation_id !== organisationId) {
    return { error: teamError("not_found") };
  }
  if (data.status !== "pending") return { error: teamError("invitation_unavailable") };
  return deliver({ ...data, token });
}

export async function revokeInvitation(organisationId: string, invitationId: string): Promise<Result> {
  if (!isId(organisationId) || !isId(invitationId)) return { error: teamError("not_found") };
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_revoke_invitation", { invitation_id: invitationId });
  if (error || data?.error) return { error: teamError(data?.error) };
  revalidatePath(settingsPath(organisationId));
  return {};
}

export async function setMemberRole(organisationId: string, memberId: string, role: Role): Promise<Result> {
  if (!isId(organisationId) || !isId(memberId)) return { error: teamError("not_found") };
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_set_member_role", { organisation: organisationId, member_id: memberId, new_role: role });
  if (error || data?.error) return { error: teamError(data?.error) };
  revalidatePath(settingsPath(organisationId));
  return {};
}

export async function removeMember(organisationId: string, memberId: string): Promise<Result> {
  if (!isId(organisationId) || !isId(memberId)) return { error: teamError("not_found") };
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_remove_member", { organisation: organisationId, member_id: memberId });
  if (error || data?.error) return { error: teamError(data?.error) };
  revalidatePath(appPath, "layout");
  return {};
}

export async function leaveOrganisation(organisationId: string): Promise<Result> {
  if (!isId(organisationId)) return { error: teamError("not_found") };
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_leave_organisation", { organisation: organisationId });
  if (error || data?.error) return { error: teamError(data?.error) };
  revalidatePath(appPath, "layout");
  redirect(appPath);
}

