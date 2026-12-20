"use client";

import { useRef, useState, type MouseEvent } from "react";
import { Button, Disclosure, Icon } from "../../controls";
import { DeleteButton, DeleteDialog, openDeleteDialog } from "../../DeleteDialog";
import { deleteTask } from "./actions";
import { canDeleteTask, type Task } from "./data";
import { canManageTasks, type TaskProject } from "./members";
import styles from "./preview.module.css";

// Un Reader ne voit aucune entrée Supprimer, comme pour une tâche validée.
export function TaskDelete({ task, project, onDeleted, onConflict, disabled, variant = "menu" }: {
  task: Task; project: TaskProject; onDeleted: (task: Task) => void;
  onConflict: (task: Task) => void; disabled?: boolean; variant?: "menu" | "button";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!canDeleteTask(task.status) || !canManageTasks(project)) return null;

  async function remove() {
    setBusy(true);
    setError(undefined);
    try {
      const response = await deleteTask(project.id, task.id, task.version ?? 0);
      if (response.deleted) {
        dialog.current?.close();
        onDeleted(task);
        return;
      }
      if (response.latest) onConflict(response.latest);
      setError(response.error);
    } catch {
      setError("Impossible de supprimer la tâche. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  function openConfirmation(event: MouseEvent<HTMLButtonElement>) {
    menuTrigger.current = event.currentTarget.closest<HTMLElement>("[data-disclosure]")?.querySelector("button") ?? event.currentTarget;
    setError(undefined);
    openDeleteDialog(dialog.current);
  }

  return <>
    {variant === "button" ? (
      <div className={styles.deleteFooter}>
        <DeleteButton disabled={disabled} onClick={openConfirmation}>Supprimer</DeleteButton>
      </div>
    ) : (
      <Disclosure className={styles.rowMenu} floating name={`Actions de ${task.title}`} label={<Icon name="more" />}>
        <Button data-disclosure-select className={styles.destructive} disabled={disabled} onClick={openConfirmation}>Supprimer</Button>
      </Disclosure>
    )}
    <DeleteDialog
      dialogRef={dialog}
      title={`Supprimer "${task.title}"`}
      headline="Cette suppression est définitive."
      confirmLabel="Je comprends, supprimer cette tâche"
      pending={busy}
      error={error}
      onConfirm={remove}
      onClose={() => { if (menuTrigger.current?.isConnected) menuTrigger.current.focus(); }}
    />
  </>;
}
