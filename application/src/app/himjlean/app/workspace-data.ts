import { notFound } from "next/navigation";
import { cache } from "react";
import { isId } from "@/lib/himjlean/paths";
import type { Member, Role } from "@/lib/himjlean/roles";
import { requireUser } from "@/lib/himjlean/supabase";

export type Organisation = {
  id: string;
  name: string;
  shared: boolean;
  role: Role;
  memberCount: number;
  projectCount: number;
  // Pastille rouge d’une organisation partagée réduite à son Propriétaire.
  alert: "no_member" | "member_left" | null;
};

type OrganisationRow = {
  id: string; name: string; shared: boolean; role: Role;
  member_count: number; project_count: number; alert: Organisation["alert"];
};

// Projets d’une organisation, partagés dans une même requête entre la coque et la page.
export const getProjects = cache(async (orgId: string) => {
  if (!isId(orgId)) notFound();
  const { client } = await requireUser();
  const { data, error } = await client.from("himjlean_projects").select("id,name,updated_at").eq("organisation_id", orgId).order("name");
  if (error) throw error;
  return data;
});

export const getWorkspace = cache(async (orgId?: string) => {
  if (orgId && !isId(orgId)) notFound();
  const { client, user } = await requireUser();
  const [organisationsResult, projects] = await Promise.all([
    client.rpc("himjlean_my_organisations"),
    orgId ? getProjects(orgId) : [],
  ]);
  if (organisationsResult.error) throw organisationsResult.error;
  const organisations: Organisation[] = (organisationsResult.data as OrganisationRow[]).map(row => ({
    id: row.id, name: row.name, shared: row.shared, role: row.role,
    memberCount: row.member_count, projectCount: row.project_count, alert: row.alert,
  }));
  const organisation = organisations.find(({ id }) => id === orgId);
  if (orgId && !organisation) notFound();
  return { user, organisations, organisation, projects };
});

// Membres de l’organisation, partis compris : leur nom reste affiché, barré, sur leurs tâches.
export const getMembers = cache(async (orgId: string): Promise<Member[]> => {
  const { client } = await requireUser();
  const { data, error } = await client.from("himjlean_members")
    .select("user_id,role,email,left_at").eq("organisation_id", orgId).order("joined_at");
  if (error) throw error;
  return data.map(row => ({ id: row.user_id, email: row.email, role: row.role, left: row.left_at !== null }));
});

export async function getProjectWorkspace(orgId: string, projectId: string) {
  if (!isId(projectId)) notFound();
  const workspace = await getWorkspace(orgId);
  const project = workspace.projects.find(({ id }) => id === projectId);
  if (!project) notFound();
  return { ...workspace, project };
}

export async function readProject(client: Awaited<ReturnType<typeof requireUser>>["client"], orgId: string, projectId: string) {
  const { data, error } = await client.from("himjlean_projects")
    .select("id,name,summary,updated_at").eq("organisation_id", orgId).eq("id", projectId).maybeSingle();
  return { data, error, fetchedAt: Date.now() };
}
