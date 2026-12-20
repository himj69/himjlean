"use server";

import { appPath, isId, organisationPath, projectPath } from "@/lib/himjlean/paths";
import { roleLabels, type Role } from "@/lib/himjlean/roles";
import { getSupabaseConfig } from "@/lib/himjlean/supabase-config";
import { requireUser } from "@/lib/himjlean/supabase";

export type NotificationFilter = {
  tab: "all" | "general";
  organisationId?: string;
  projectId?: string;
  read: "all" | "unread" | "read";
};
export type NotificationItem = {
  id: string;
  title: string;
  text: string;
  context?: string;
  at: string;
  read: boolean;
  highlight: boolean;
  href?: string;
  hrefLabel?: string;
};
export type NotificationCounts = { total: number; general: number; organisation: number };

type Row = {
  id: string; kind: string; organisation_id: string | null; project_id: string | null; task_id: string | null;
  actor_id: string | null; payload: Record<string, unknown>; updated_at: string; read_at: string | null;
};
type Client = Awaited<ReturnType<typeof requireUser>>["client"];

const fieldLabels: Record<string, string> = {
  title: "titre", description: "description", priority: "priorité", estimate_minutes: "estimation",
  requested_by: "demandeur", realised_by: "réalisation attribuée", status: "état", dev_date: "date dev",
  spent_minutes: "temps passé", result: "réalisation",
};

const fields = "id,kind,organisation_id,project_id,task_id,actor_id,payload,updated_at,read_at";

function filtered(client: Client, filter: NotificationFilter) {
  let query = client.from("himjlean_notifications").select(fields);
  if (filter.tab === "general") query = query.is("organisation_id", null);
  else if (filter.organisationId && isId(filter.organisationId)) {
    query = query.eq("organisation_id", filter.organisationId);
    if (filter.projectId && isId(filter.projectId)) query = query.eq("project_id", filter.projectId);
  }
  if (filter.read === "unread") query = query.is("read_at", null);
  if (filter.read === "read") query = query.not("read_at", "is", null);
  return query;
}

export async function notificationCounts(organisationId?: string): Promise<NotificationCounts> {
  const { client } = await requireUser();
  const unread = () => client.from("himjlean_notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  const [total, general, organisation] = await Promise.all([
    unread(),
    unread().is("organisation_id", null),
    organisationId && isId(organisationId) ? unread().eq("organisation_id", organisationId) : null,
  ]);
  return { total: total.count ?? 0, general: general.count ?? 0, organisation: organisation?.count ?? 0 };
}

function describe(row: Row, actor: string, organisation: string, project: string): Pick<NotificationItem, "title" | "text" | "href" | "hrefLabel"> {
  const payload = row.payload;
  const task = `« ${String(payload.title ?? "Tâche")} »`;
  const email = String(payload.email ?? "Un membre");
  const organisationName = String(payload.organisation_name ?? organisation);
  const taskHref = row.organisation_id && row.project_id && row.task_id
    ? `${projectPath(row.organisation_id, row.project_id)}/taches?tache=${row.task_id}` : undefined;
  const teamHref = row.organisation_id ? `${organisationPath(row.organisation_id)}/parametres#equipe` : undefined;
  const openTask = { href: taskHref, hrefLabel: "Ouvrir la tâche" };
  const openTeam = { href: teamHref, hrefLabel: "Voir l’équipe" };
  switch (row.kind) {
    case "task_assigned": return { title: "Nouvelle tâche attribuée", text: `${actor} vous a attribué ${task}.`, ...openTask };
    case "task_unassigned": return { title: "Tâche retirée", text: `${actor} ne vous attribue plus ${task}.`, ...openTask };
    case "task_updated": {
      const changed = Array.isArray(payload.fields) ? payload.fields.map(field => fieldLabels[String(field)] ?? String(field)).join(", ") : "";
      return { title: "Tâche modifiée", text: `${actor} a modifié ${task}${changed ? ` : ${changed}` : ""}.`, ...openTask };
    }
    case "task_dev": return { title: "Validée en dev", text: `${actor} a validé ${task} en dev.`, ...openTask };
    case "member_joined": return { title: "Nouveau membre", text: `${email} a rejoint ${organisationName}.`, ...openTeam };
    case "welcome": return { title: "Bienvenue", text: `Vous avez rejoint ${organisationName} en tant que ${roleLabels[payload.role as Role] ?? "membre"}.`, href: row.organisation_id ? organisationPath(row.organisation_id) : undefined, hrefLabel: "Ouvrir l’organisation" };
    case "member_left": return { title: "Départ d’un membre", text: payload.removed ? `${email} a été retiré de ${organisationName}.` : `${email} a quitté ${organisationName}.`, ...openTeam };
    case "member_removed": return { title: "Accès retiré", text: `Vous n’avez plus accès à ${organisationName}.` };
    case "role_changed": return { title: "Rôle modifié", text: `Votre rôle dans ${organisationName} est maintenant ${roleLabels[payload.role as Role] ?? "inconnu"}.`, ...openTeam };
    case "invitation_accepted": return { title: "Invitation acceptée", text: `${email} a rejoint ${organisationName}.`, ...openTeam };
    case "invitation_declined": return { title: "Invitation refusée", text: `${email} a refusé l’invitation à ${organisationName}.`, ...openTeam };
    case "cadrage_suggestion": return {
      title: "Suggestion de cadrage", text: `${actor} propose une réponse au cadrage stratégique de ${project}.`,
      href: row.organisation_id && row.project_id ? `${projectPath(row.organisation_id, row.project_id)}/parametres?cadrage=ouvert` : undefined,
      hrefLabel: "Voir le cadrage",
    };
    case "organisation_deleted": return { title: "Organisation supprimée", text: `${organisationName} a été supprimée.` };
    case "organisation_solo": return {
      title: "Organisation repassée en solo", text: `${organisationName} n’a plus que vous comme membre et redevient solo.`,
      href: typeof payload.organisation_id === "string" ? organisationPath(payload.organisation_id) : undefined, hrefLabel: "Ouvrir l’organisation",
    };
    case "plugin_update": return { title: "Mise à jour disponible", text: String(payload.message ?? "Une nouvelle version du plugin himjlean est disponible."), href: `${appPath}/connexions-mcp`, hrefLabel: "Voir les connexions MCP" };
    default: return { title: "Notification", text: "" };
  }
}

export async function loadNotifications(filter: NotificationFilter): Promise<{ items: NotificationItem[] } | { error: string }> {
  const { client } = await requireUser();
  const { data, error } = await filtered(client, filter).order("updated_at", { ascending: false }).limit(100);
  if (error) return { error: "Impossible de charger les notifications. Réessayez." };
  const rows = data as Row[];
  const projectIds = [...new Set(rows.map(row => row.project_id).filter((id): id is string => Boolean(id)))];
  const actorIds = [...new Set(rows.map(row => row.actor_id).filter((id): id is string => Boolean(id)))];
  const [organisations, projects, actors] = await Promise.all([
    client.rpc("himjlean_my_organisations"),
    projectIds.length ? client.from("himjlean_projects").select("id,name").in("id", projectIds) : { data: [] },
    actorIds.length ? client.from("himjlean_members").select("user_id,email").in("user_id", actorIds) : { data: [] },
  ]);
  const organisationNames = new Map<string, string>((organisations.data ?? []).map((row: { id: string; name: string }) => [row.id, row.name]));
  const projectNames = new Map<string, string>((projects.data ?? []).map((row: { id: string; name: string }) => [row.id, row.name]));
  const actorEmails = new Map<string, string>((actors.data ?? []).map((row: { user_id: string; email: string }) => [row.user_id, row.email]));
  return {
    items: rows.map(row => {
      const organisation = row.organisation_id ? organisationNames.get(row.organisation_id) ?? "" : "";
      const project = row.project_id ? projectNames.get(row.project_id) ?? "" : "";
      return {
        id: row.id,
        ...describe(row, actorEmails.get(row.actor_id ?? "") ?? "Un membre", organisation, project || "ce projet"),
        context: [organisation, project].filter(Boolean).join(" · ") || undefined,
        at: row.updated_at,
        read: row.read_at !== null,
        highlight: row.kind === "task_dev",
      };
    }),
  };
}

export async function loadProjectNames(organisationId: string) {
  if (!isId(organisationId)) return [];
  const { client } = await requireUser();
  const { data } = await client.from("himjlean_projects").select("id,name").eq("organisation_id", organisationId).order("name");
  return (data ?? []) as { id: string; name: string }[];
}

export async function markNotificationsRead(ids: string[]) {
  const valid = ids.filter(isId);
  if (!valid.length) return;
  const { client } = await requireUser();
  await client.from("himjlean_notifications").update({ read_at: new Date().toISOString() }).in("id", valid).is("read_at", null);
}

// Ouvrir une tâche vaut lecture de ses notifications.
export async function markTaskNotificationsRead(taskId: string) {
  if (!isId(taskId)) return;
  const { client } = await requireUser();
  await client.from("himjlean_notifications").update({ read_at: new Date().toISOString() }).eq("task_id", taskId).is("read_at", null);
}

export async function markAllRead(filter: NotificationFilter) {
  const { client } = await requireUser();
  let query = client.from("himjlean_notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (filter.tab === "general") query = query.is("organisation_id", null);
  else if (filter.organisationId && isId(filter.organisationId)) {
    query = query.eq("organisation_id", filter.organisationId);
    if (filter.projectId && isId(filter.projectId)) query = query.eq("project_id", filter.projectId);
  }
  await query;
}

export async function clearRead(filter: NotificationFilter) {
  const { client } = await requireUser();
  let query = client.from("himjlean_notifications").delete().not("read_at", "is", null);
  if (filter.tab === "general") query = query.is("organisation_id", null);
  else if (filter.organisationId && isId(filter.organisationId)) {
    query = query.eq("organisation_id", filter.organisationId);
    if (filter.projectId && isId(filter.projectId)) query = query.eq("project_id", filter.projectId);
  }
  await query;
}

export async function deleteNotification(id: string) {
  if (!isId(id)) return;
  const { client } = await requireUser();
  await client.from("himjlean_notifications").delete().eq("id", id);
}

// Les cookies de session sont httpOnly : le navigateur reçoit ici le jeton d'accès courant,
// le temps d'ouvrir le canal Realtime des notifications. La RLS limite le canal aux siennes.
export async function realtimeAccess() {
  const config = getSupabaseConfig();
  const { client, user } = await requireUser();
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!config || !token) return null;
  return { url: config.url, key: config.key, token, userId: user.id, expiresAt: (data.session?.expires_at ?? 0) * 1000 };
}

