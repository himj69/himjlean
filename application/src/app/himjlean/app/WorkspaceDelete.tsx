"use client";

import { useActionState, useEffect, useRef, useState, type MouseEvent } from "react";
import { Button, Disclosure, Icon } from "../controls";
import { DeleteButton, DeleteDialog, openDeleteDialog } from "../DeleteDialog";
import styles from "../workspace.module.css";
import { countTasks } from "./actions";

export function WorkspaceDelete({ kind, id, name, action, placement = "page" }: {
  kind: "organisation" | "project";
  id: string;
  name: string;
  action: (state: { error?: string }, data: FormData) => Promise<{ error?: string }>;
  placement?: "page" | "card";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLElement | null>(null);
  const [state, submit, pending] = useActionState(action, {});
  const [typed, setTyped] = useState("");
  const [tasks, setTasks] = useState<number>();
  const [open, setOpen] = useState(false);
  const label = kind === "project" ? "Supprimer le projet" : "Supprimer l’organisation";
  const noun = kind === "project" ? "projet" : "organisation";

  useEffect(() => {
    if (!open) return;
    let current = true;
    void countTasks({ kind, id }).then(value => { if (current) setTasks(value); }).catch(() => {});
    return () => { current = false; };
  }, [open, kind, id]);

  function show() {
    setTyped("");
    setOpen(true);
    openDeleteDialog(dialog.current);
  }

  function showFromMenu(event: MouseEvent<HTMLButtonElement>) {
    menuTrigger.current = event.currentTarget.closest<HTMLElement>("[data-disclosure]")?.querySelector("button") ?? null;
    show();
  }

  function restoreFocus() {
    setOpen(false);
    if (menuTrigger.current?.isConnected) menuTrigger.current.focus();
  }

  return <>
    {placement === "card" ? (
      <Disclosure className={styles.cardMenu} name={`Actions de ${name}`} label={<Icon name="more" />}>
        <Button data-disclosure-select className={styles.destructive} onClick={showFromMenu}>Supprimer</Button>
      </Disclosure>
    ) : (
      <div className={styles.dangerZone}>
        <DeleteButton onClick={show}>{label}</DeleteButton>
      </div>
    )}
    <DeleteDialog
      dialogRef={dialog}
      title={`Supprimer "${name}"`}
      headline={tasks === undefined ? "Décompte des tâches en cours…" : `Toutes les tâches seront supprimées : ${tasks}`}
      details="Cette suppression est définitive. Retapez le nom pour confirmer."
      nameField={{ value: typed, onChange: setTyped, placeholder: kind === "project" ? "Nom du projet" : "Nom de l’organisation" }}
      confirmLabel={`Je comprends, supprimer ${kind === "project" ? "ce" : "cette"} ${noun}`}
      pending={pending}
      confirmDisabled={typed.trim() !== name.trim()}
      error={state.error}
      formAction={submit}
      onClose={restoreFocus}
    />
  </>;
}
