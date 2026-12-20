"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, CopyButton, RestrictedButton } from "../controls";
import styles from "../workspace.module.css";
import { rememberOrganisation } from "./actions";

export function RememberOrganisation({ id }: { id: string }) {
  useEffect(() => {
    void rememberOrganisation(id).catch(() => {});
  }, [id]);
  return null;
}

// restricted : le rôle de la personne ne permet pas la modification. Les champs restent lisibles.
export function WorkspaceForm({ action, name = "", summary, label, identifier, restricted = false }: {
  action: (state: { error?: string }, data: FormData) => Promise<{ error?: string }>;
  name?: string;
  summary?: string | null;
  label: string;
  identifier?: string;
  restricted?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [draftName, setDraftName] = useState(name);
  const [draftSummary, setDraftSummary] = useState(summary ?? "");

  return (
    <form action={submit} className={`${styles.form} ${styles.workspaceForm}`} aria-busy={pending}>
      <label>
        <span className={styles.fieldHeading}>
          <span>Nom</span>
          {identifier && <span className={styles.identifier}>
            <span className={styles.identifierValue}>{identifier}</span>
            <CopyButton value={identifier} name="Identifiant du projet" />
          </span>}
        </span>
        <input name="name" value={draftName} onChange={(event) => setDraftName(event.target.value)} maxLength={100} required readOnly={restricted} />
      </label>
      {summary !== undefined && <label><span className={styles.fieldHeading}><span>Résumé</span><span className={styles.optional}>(facultatif)</span></span>
        <textarea name="summary" value={draftSummary} onChange={(event) => setDraftSummary(event.target.value)} maxLength={1000} rows={4} readOnly={restricted} />
      </label>}
      {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      {restricted
        ? <RestrictedButton>{label}</RestrictedButton>
        : <Button type="submit" className={styles.primary} pending={pending}>{pending ? "Enregistrement…" : label}</Button>}
    </form>
  );
}
