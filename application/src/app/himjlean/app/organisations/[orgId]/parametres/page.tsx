import { notFound } from "next/navigation";
import { requireUser } from "@/lib/himjlean/supabase";
import type { Role } from "@/lib/himjlean/roles";
import { deleteOrganisation, saveWorkspace } from "../../../actions";
import { TeamSection, type PendingInvitation } from "../../../team/TeamSection";
import { WorkspaceDelete } from "../../../WorkspaceDelete";
import { WorkspaceForm } from "../../../WorkspaceForm";
import { getMembers, getWorkspace } from "../../../workspace-data";

type InvitationRow = { id: string; email: string; role: Role; sent_at: string; expires_at: string };

export default async function OrganisationSettingsPage({ params }: PageProps<"/himjlean/app/organisations/[orgId]/parametres">) {
  const { orgId } = await params;
  const [{ user, organisation }, members, { client }] = await Promise.all([getWorkspace(orgId), getMembers(orgId), requireUser()]);
  if (!organisation) notFound();
  const current = organisation;
  const owner = current.role === "owner";
  // Seul le Propriétaire lit les invitations : la base n'en renvoie aucune aux autres rôles.
  const { data } = owner
    ? await client.from("himjlean_invitations").select("id,email,role,sent_at,expires_at")
      .eq("organisation_id", orgId).eq("status", "pending").order("sent_at", { ascending: false })
    : { data: [] };
  const invitations: PendingInvitation[] = ((data ?? []) as InvitationRow[]).map(row => ({
    id: row.id, email: row.email, role: row.role, sentAt: row.sent_at, expiresAt: row.expires_at,
  }));

  return <>
    <h1>Paramètres de l’organisation</h1>
    <WorkspaceForm action={saveWorkspace.bind(null, { kind: "organisation", id: orgId })} name={current.name} label="Enregistrer" restricted={!owner} />
    <TeamSection organisation={current} userId={user.id} members={members} invitations={invitations} />
    {owner && <WorkspaceDelete kind="organisation" id={orgId} name={current.name} action={deleteOrganisation.bind(null, orgId)} />}
  </>;
}

