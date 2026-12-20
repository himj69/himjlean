import { appPath, isId, organisationPath, projectPath } from "./paths";

export async function workspaceDestination(
  organisationId: string | null,
  projectId: string | null,
  canReadOrganisation: (id: string) => Promise<boolean>,
  canReadProject: (orgId: string, id: string) => Promise<boolean>,
) {
  if (!organisationId || !isId(organisationId) || !await canReadOrganisation(organisationId)) return appPath;
  if (projectId && isId(projectId) && await canReadProject(organisationId, projectId)) return projectPath(organisationId, projectId);
  return organisationPath(organisationId);
}
