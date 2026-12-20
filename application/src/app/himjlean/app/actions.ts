"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPath, isId, organisationPath, projectPath } from "@/lib/himjlean/paths";
import { nameConfirmed } from "@/lib/himjlean/confirm";
import { roleRefusal, teamError } from "@/lib/himjlean/roles";
import { requireUser } from "@/lib/himjlean/supabase";

type Target = { kind: "organisation"; id?: string; shared?: boolean } | { kind: "project"; organisation: string; id?: string };
const writeError = { error: "Impossible d’enregistrer. Vérifiez vos accès ou réessayez." };
const deleteError = { error: "Impossible de supprimer. Vérifiez vos accès ou réessayez." };
const nameError = { error: "Le nom saisi ne correspond pas." };

// Quotas d'organisations (HJ429) et refus de rôle (RLS ou déclencheur) gardent un message précis.
function writeFailure(error: { code?: string; message?: string } | null) {
  if (error?.code === "HJ429") return { error: teamError(error.message) };
  if (error?.code === "HJ403" || error?.code === "42501") return { error: roleRefusal };
  return writeError;
}

export async function saveWorkspace(target: Target, _: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const { client } = await requireUser();
  const name = String(form.get("name") ?? "").trim();
  const summary = String(form.get("summary") ?? "").trim() || null;
  if (!name || name.length > 100) return { error: "Le nom doit comporter entre 1 et 100 caractères." };
  if (summary && summary.length > 1000) return { error: "Le résumé est limité à 1 000 caractères." };

  if (target.kind === "organisation") {
    const table = client.from("himjlean_organisations");
    const query = target.id ? table.update({ name }).eq("id", target.id) : table.insert({ name, shared: target.shared === true });
    const { data, error } = await query.select("id").single();
    if (error || !data) return writeFailure(error);
    revalidatePath(organisationPath(data.id));
    // Une organisation partagée créée directement s'ouvre sur son équipe, pour inviter un membre.
    redirect(target.shared && !target.id ? `${organisationPath(data.id)}/parametres#equipe` : organisationPath(data.id));
  }

  const table = client.from("himjlean_projects");
  const query = target.id
    ? table.update({ name, summary }).eq("id", target.id).eq("organisation_id", target.organisation)
    : table.insert({ name, summary, organisation_id: target.organisation });
  const { data, error } = await query.select("id").single();
  if (error || !data) return writeFailure(error);
  const path = projectPath(target.organisation, data.id);
  revalidatePath(path, "layout");
  redirect(path);
}

export async function rememberOrganisation(id: string) {
  if (!isId(id)) return;
  const { client, user } = await requireUser();
  const jar = await cookies();
  const name = `himjlean-organisation-${user.id}`;
  if (jar.get(name)?.value === id) return;
  const { data } = await client.from("himjlean_organisations").select("id").eq("id", id).maybeSingle();
  if (!data) return;
  jar.set(name, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 90,
    path: appPath,
  });
}

// Nombre de tâches emportées par la suppression, rappelé dans la confirmation.
export async function countTasks(target: { kind: "organisation" | "project"; id: string }) {
  if (!isId(target.id)) return 0;
  const { client } = await requireUser();
  const tasks = client.from("himjlean_tasks").select("id", { count: "exact", head: true });
  if (target.kind === "project") return (await tasks.eq("project_id", target.id)).count ?? 0;
  const { data } = await client.from("himjlean_projects").select("id").eq("organisation_id", target.id);
  const ids = (data ?? []).map(({ id }) => id);
  return ids.length ? (await tasks.in("project_id", ids)).count ?? 0 : 0;
}

export async function deleteProject(organisationId: string, projectId: string, _: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!isId(organisationId) || !isId(projectId)) return deleteError;
  const { client } = await requireUser();
  const table = client.from("himjlean_projects");
  const { data: project } = await table.select("name").eq("id", projectId).eq("organisation_id", organisationId).maybeSingle();
  if (!project) return deleteError;
  if (!nameConfirmed(String(form.get("confirmation") ?? ""), project.name)) return nameError;
  const { error } = await table.delete().eq("id", projectId).eq("organisation_id", organisationId);
  if (error) return deleteError;
  revalidatePath(organisationPath(organisationId), "layout");
  redirect(organisationPath(organisationId));
}

export async function deleteOrganisation(organisationId: string, _: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!isId(organisationId)) return deleteError;
  const { client } = await requireUser();
  const table = client.from("himjlean_organisations");
  const { data: organisation } = await table.select("name").eq("id", organisationId).maybeSingle();
  if (!organisation) return deleteError;
  if (!nameConfirmed(String(form.get("confirmation") ?? ""), organisation.name)) return nameError;
  const { error } = await table.delete().eq("id", organisationId);
  if (error) return deleteError;
  revalidatePath(appPath, "layout");
  redirect(appPath);
}
