"use client";

import type { Member, Role } from "@/lib/himjlean/roles";
import type { Task } from "./data";
import styles from "./preview.module.css";

export type TaskProject = { id: string; userId: string; role: Role; members: Member[] };

export const canManageTasks = (project: TaskProject) => project.role !== "reader";

// Un Reader fait avancer ses tâches attribuées tant qu'elles sont En attente ou En cours.
export function readerCanProgress(project: TaskProject, task: Task) {
  return task.realisedBy === project.userId && (task.status === "waiting" || task.status === "doing");
}

export function canEditRealisation(project: TaskProject, task: Task) {
  return task.status !== "prod" && (canManageTasks(project) || readerCanProgress(project, task));
}

// Nom d'un membre. Un membre parti reste affiché, barré en rouge.
export function MemberName({ members, id, empty = "Non renseignée" }: { members: Member[]; id?: string | null; empty?: string }) {
  if (!id) return <>{empty}</>;
  const member = members.find(entry => entry.id === id);
  if (!member || member.left) return <del className={styles.departed} title="Ancien membre">{member?.email ?? "Ancien membre"}</del>;
  return <>{member.email}</>;
}

// Membres actifs, plus la personne déjà choisie si elle a quitté l'organisation.
export function MemberOptions({ members, current }: { members: Member[]; current?: string | null }) {
  const departed = members.find(member => member.id === current && member.left);
  return <>
    {members.filter(member => !member.left).map(member => <option key={member.id} value={member.id}>{member.email}</option>)}
    {departed && <option value={departed.id} disabled>{departed.email} (ancien membre)</option>}
  </>;
}

