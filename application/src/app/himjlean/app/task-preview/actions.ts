"use server";

import type { ActiveTaskFilter, TaskDateOrder, TaskPeople } from "./data";

import { isId } from "@/lib/himjlean/paths";
import { roleRefusal } from "@/lib/himjlean/roles";
import { requireUser } from "@/lib/himjlean/supabase";
import { priorities, statuses, type Group, type Priority, type Task } from "./data";

const fields = "id,title,description,status,priority,created_at,created_by,estimate_minutes,requested_by,dev_date,previous_dev_date,spent_minutes,realised_by,result,source_id,version,updated_by,updated_at";
const pageSize = 25;
const unavailable = "Impossible de charger les tâches. Réessayez.";
const writeError = "Impossible d’enregistrer la tâche. Vérifiez vos accès ou réessayez.";
const deleteError = "Impossible de supprimer la tâche. Vérifiez vos accès ou réessayez.";
const lockedError = "Une tâche validée en dev ou en prod ne peut pas être supprimée.";
const changedError = "Cette tâche a changé. Rechargez avant de supprimer.";
const memberError = "Cette personne ne fait plus partie de l’organisation.";

// Refus de rôle (HJ403) et attribution à une personne absente de l'organisation.
function writeFailure(error: { code?: string; message?: string }) {
  if (error.code === "HJ403") return { error: roleRefusal };
  if (error.code === "42501" && error.message?.includes("member")) return { error: memberError };
  return { error: writeError };
}

type TaskRow = {
  id: string; title: string; description: string | null; status: Task["status"]; priority: number;
  created_at: string; created_by: string; estimate_minutes: number | null; requested_by: string | null;
  dev_date: string | null; previous_dev_date: string | null; spent_minutes: number | null;
  realised_by: string | null; result: string | null; source_id: string | null; version: number;
  updated_by: string | null; updated_at: string | null;
};

function duration(minutes: number | null) {
  if (minutes === null) return undefined;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, (rest || !hours) && `${rest} min`].filter(Boolean).join(" ");
}

function mapTask(row: TaskRow): Task {
  return {
    id: row.id, title: row.title, description: row.description ?? "", status: row.status,
    priority: priorities[row.priority], created: row.created_at, createdBy: row.created_by,
    estimate: duration(row.estimate_minutes), estimateMinutes: row.estimate_minutes,
    requestedBy: row.requested_by, devDate: row.dev_date ?? undefined,
    previousDevDate: row.previous_dev_date ?? undefined, duration: duration(row.spent_minutes),
    spentMinutes: row.spent_minutes, realisedBy: row.realised_by, result: row.result ?? undefined,
    sourceId: row.source_id ?? undefined, version: row.version,
    updatedBy: row.updated_by, updatedAt: row.updated_at,
  };
}

const validPeople = (people: TaskPeople) => ["all", "mine", "assigned"].includes(people.scope)
  && [people.createdBy, people.realisedBy].every(id => id === undefined || isId(id));

export async function loadTasks(projectId: string, view: "dashboard" | "main" | Group, priority: Priority | "Toutes", offset = 0, state: ActiveTaskFilter = "all", dateOrder: TaskDateOrder = "recent", people: TaskPeople = { scope: "all" }) {
  if (!["all", "waiting", "doing"].includes(state) || !["recent", "oldest"].includes(dateOrder)
    || !isId(projectId) || !validPeople(people)
    || !["dashboard", "main", "dev", "prod", "abandoned"].includes(view)
    || !Number.isSafeInteger(offset) || offset < 0) return { error: unavailable };
  const { client, user } = await requireUser();
  const table = client.from("himjlean_tasks");
  const dashboard = view === "dashboard";
  let query = table.select(fields).eq("project_id", projectId);
  query = view === "main" || dashboard ? query.in("status", ["waiting", "doing"]) : query.eq("status", view);
  if (view === "main" && state !== "all") query = query.eq("status", state);
  if (view === "main" && people.scope === "mine") query = query.eq("realised_by", user.id);
  if (view === "main" && people.scope === "assigned") query = query.eq("created_by", user.id).not("realised_by", "is", null).neq("realised_by", user.id);
  if (view === "main" && people.createdBy) query = query.eq("created_by", people.createdBy);
  if (view === "main" && people.realisedBy) query = query.eq("realised_by", people.realisedBy);
  if (!dashboard && priority !== "Toutes") query = query.eq("priority", priorities.indexOf(priority));
  if (view === "main") query = query.order("created_at", { ascending: dateOrder === "oldest" });
  else if (view === "prod") query = query.order("dev_date", { ascending: false, nullsFirst: false });
  else query = query.order("priority").order("created_at");
  const [rows, count] = await Promise.all([
    query.order("id").range(offset, offset + (dashboard ? 2 : pageSize)),
    dashboard ? table.select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("status", "dev") : null,
  ]);
  if (rows.error || count?.error) return { error: unavailable };
  return {
    tasks: (rows.data as TaskRow[]).slice(0, dashboard ? 3 : pageSize).map(mapTask),
    more: !dashboard && rows.data.length > pageSize, devCount: count?.count ?? 0, fetchedAt: Date.now(),
  };
}

export async function loadTask(projectId: string, taskId: string) {
  if (!isId(projectId) || !isId(taskId)) return null;
  const { client } = await requireUser();
  const { data } = await client.from("himjlean_tasks").select(fields).eq("project_id", projectId).eq("id", taskId).maybeSingle();
  return data ? mapTask(data as TaskRow) : null;
}

export type TaskWrite =
  | { kind: "create"; id: string; sourceId?: string }
  | { kind: "configuration" | "realisation"; id: string; version: number }
  | { kind: "status"; id: string; version: number; status: Task["status"]; confirmed?: boolean };

function readDuration(form: FormData, name: string) {
  const hours = String(form.get(`${name}Hours`) ?? "");
  const minutes = String(form.get(`${name}Minutes`) ?? "");
  if (!hours && !minutes) return null;
  if (!/^\d{0,7}$/.test(hours) || !/^\d{0,2}$/.test(minutes) || Number(minutes) > 59) return NaN;
  return Number(hours) * 60 + Number(minutes);
}

export async function writeTask(projectId: string, target: TaskWrite, form: FormData): Promise<{ task?: Task; latest?: Task; error?: string }> {
  if (!isId(projectId) || !isId(target.id)) return { error: writeError };
  const { client, user } = await requireUser();
  const table = client.from("himjlean_tasks");
  const existing = () => table.select(fields).eq("project_id", projectId).eq("id", target.id).maybeSingle();
  // Attributions : un membre de l'organisation ou personne. La base vérifie l'appartenance.
  const person = (field: string) => {
    const value = String(form.get(field) ?? "");
    return isId(value) ? value : null;
  };
  let values: Record<string, string | number | null>;
  if (target.kind === "status") {
    if (!Object.hasOwn(statuses, target.status) || (target.status === "prod" && target.confirmed !== true)) return { error: writeError };
    values = { status: target.status };
  } else if (target.kind === "realisation") {
    const result = String(form.get("result") ?? "").trim();
    const devDate = String(form.get("devDate") ?? "");
    const spent = readDuration(form, "spent");
    if (result.length > 500 || Number.isNaN(spent) || (devDate && !/^\d{4}-\d{2}-\d{2}$/.test(devDate))) return { error: "Vérifiez la date, la durée et la description (500 caractères maximum)." };
    values = { result: result || null, dev_date: devDate || null, spent_minutes: spent };
    // Un Reader ne change pas l'attribution : son formulaire n'envoie pas ce champ.
    if (form.has("realisedBy")) values.realised_by = person("realisedBy");
  } else if (target.kind === "create" || target.kind === "configuration") {
    const title = String(form.get("title") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const priority = priorities.indexOf(String(form.get("priority") ?? "Indéfinie") as Priority);
    const estimate = readDuration(form, "estimate");
    if (!title || title.length > 50 || description.length > 500 || priority < 0 || Number.isNaN(estimate)) return { error: "Vérifiez le titre (50 caractères), la description (500 caractères) et l’estimation." };
    values = { title, description: description || null, priority, estimate_minutes: estimate, requested_by: person("requestedBy") };
    if (target.kind === "create" && form.has("realisedBy")) values.realised_by = person("realisedBy");
  } else {
    return { error: writeError };
  }

  if (target.kind === "create") {
    if (target.sourceId && !isId(target.sourceId)) return { error: writeError };
    const { data, error } = await table.insert({ ...values, id: target.id, project_id: projectId, source_id: target.sourceId ?? null }).select(fields).single();
    if (data) return { task: mapTask(data as TaskRow) };
    if (error?.code === "23505") {
      const { data: saved } = await existing();
      if (saved && saved.created_by === user.id) return { task: mapTask(saved as TaskRow) };
    }
    return error ? writeFailure(error) : { error: writeError };
  }

  if (!Number.isSafeInteger(target.version) || target.version < 1) return { error: writeError };
  const { data, error } = await table.update(values).eq("project_id", projectId).eq("id", target.id)
    .eq("version", target.version).neq("status", "prod").select(fields).maybeSingle();
  if (error) return writeFailure(error);
  if (data) return { task: mapTask(data as TaskRow) };
  const { data: latest } = await existing();
  return latest ? { latest: mapTask(latest as TaskRow), error: "Cette tâche a changé. Comparez votre saisie avec la version enregistrée." } : { error: writeError };
}

export async function deleteTask(projectId: string, taskId: string, version: number): Promise<{ deleted?: true; latest?: Task; error?: string }> {
  if (!isId(projectId) || !isId(taskId) || !Number.isSafeInteger(version) || version < 1) return { error: deleteError };
  const { client } = await requireUser();
  const table = client.from("himjlean_tasks");
  const { data, error } = await table.delete().eq("project_id", projectId).eq("id", taskId)
    .eq("version", version).select(fields).maybeSingle();
  if (data) return { deleted: true };
  if (error) return { error: error.code === "HJ403" ? roleRefusal : error.code === "42501" ? lockedError : deleteError };
  const { data: latest } = await table.select(fields).eq("project_id", projectId).eq("id", taskId).maybeSingle();
  return latest ? { latest: mapTask(latest as TaskRow), error: changedError } : { error: deleteError };
}
