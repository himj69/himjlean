"use client";

import { useState } from "react";
import { RestrictedButton, Spinner } from "../../controls";
import { usePendingTracker } from "../../pending-store";
import { writeTask } from "./actions";
import { statuses, type Task } from "./data";
import { canManageTasks, readerCanProgress, type TaskProject } from "./members";
import styles from "./preview.module.css";
import workspaceStyles from "../../workspace.module.css";

// États qu'un Reader peut choisir sur sa tâche : ni Abandonnée ni Validée en prod.
const readerStatuses: Task["status"][] = ["waiting", "doing", "dev"];

export function TaskStatus({ task: snapshot, project, onSaved, onConflict, disabled }: {
  task: Task; project: TaskProject; onSaved: (task: Task) => void; onConflict: (task: Task) => void; disabled?: boolean;
}) {
  const [latest, setLatest] = useState<Task>();
  const task = latest?.id === snapshot.id && (latest.version ?? 0) > (snapshot.version ?? 0) ? latest : snapshot;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  usePendingTracker(busy);
  if (task.status === "prod") return null;
  const manage = canManageTasks(project);
  if (!manage && !readerCanProgress(project, task)) {
    return <RestrictedButton className={styles.restrictedStatus}>{statuses[task.status]}</RestrictedButton>;
  }
  return <div className={styles.statusControl} aria-busy={busy || undefined} data-pending={busy || undefined}>
    <select aria-label={`Changer l’état de ${task.title}`} value={task.status} disabled={busy || disabled} onChange={async event => {
      const status = event.target.value as Task["status"];
      if (status === "prod" && !window.confirm("Valider en prod ? La fiche passera en lecture seule.")) return;
      setBusy(true);
      setError(undefined);
      try {
        const response = await writeTask(project.id, { kind: "status", id: task.id, version: task.version ?? 0, status, confirmed: status === "prod" }, new FormData());
        if (response.task) {
          setLatest(response.task);
          onSaved(response.task);
        }
        else {
          if (response.latest) {
            setLatest(response.latest);
            onConflict(response.latest);
          }
          setError(response.error);
        }
      } catch {
        setError("Impossible de changer l’état. Réessayez.");
      } finally {
        setBusy(false);
      }
    }}>
      {Object.entries(statuses).map(([value, label]) => <option value={value} key={value}
        disabled={!manage && !readerStatuses.includes(value as Task["status"])}>{label}</option>)}
    </select>
    {busy && <><Spinner /><span className={workspaceStyles.srOnly}>Enregistrement de l’état…</span></>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
