import { WorkspaceShell } from "../../WorkspaceShell";
import { getWorkspace } from "../../workspace-data";

// La coque (en-tête, barre latérale, organisation et projet courants) reste montée
// pour toutes les pages de l’organisation, projets compris.
export default async function OrganisationLayout({ children, params }: LayoutProps<"/himjlean/app/organisations/[orgId]">) {
  const { orgId } = await params;
  const { user, organisations, organisation, projects } = await getWorkspace(orgId);
  return (
    <WorkspaceShell accountId={user.id} email={user.email ?? "Compte himjlean"} organisations={organisations}
      organisation={organisation} projects={projects.map(({ id, name }) => ({ id, name }))}>
      {children}
    </WorkspaceShell>
  );
}
