"use client";

import { useId, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Button, Icon } from "./controls";
import styles from "./delete-dialog.module.css";

export function openDeleteDialog(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  dialog.showModal();
  // Viser le champ par son nom : le premier input du formulaire est celui que React ajoute
  // pour ses actions serveur, et le focus y disparaît sans effet.
  dialog.querySelector<HTMLInputElement>("input[name='confirmation']")?.focus();
}

export function DeleteButton({ children, onClick, disabled }: {
  children: ReactNode; onClick: (event: MouseEvent<HTMLButtonElement>) => void; disabled?: boolean;
}) {
  return <Button className={styles.trigger} disabled={disabled} onClick={onClick}>{children}</Button>;
}

export function DeleteDialog({
  dialogRef, title, headline, details, nameField, confirmLabel, pendingLabel = "Suppression…", pending, confirmDisabled = false,
  error, formAction, onConfirm, onClose,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  title: string;
  headline: string;
  details?: string;
  nameField?: { value: string; onChange: (value: string) => void; placeholder: string };
  confirmLabel: string;
  pendingLabel?: string;
  pending: boolean;
  confirmDisabled?: boolean;
  error?: string;
  formAction?: (data: FormData) => void;
  onConfirm?: () => void;
  onClose?: () => void;
}) {
  const titleId = useId();

  return (
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId} onClose={onClose}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>{title}</h2>
        <Button className={styles.close} aria-label="Fermer" onClick={() => dialogRef.current?.close()}>
          <Icon name="close" />
        </Button>
      </div>
      <div className={styles.notice}>
        <p className={styles.headline}>{headline}</p>
        {details && <p className={styles.details}>{details}</p>}
      </div>
      <form className={styles.form} action={formAction} aria-busy={pending}
        onSubmit={onConfirm && (event => { event.preventDefault(); onConfirm(); })}>
        {nameField && (
          <label className={styles.field}>Nom
            <input name="confirmation" value={nameField.value} placeholder={nameField.placeholder}
              onChange={event => nameField.onChange(event.target.value)} autoComplete="off" maxLength={100} />
          </label>
        )}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <Button type="submit" className={styles.submit} disabled={confirmDisabled} pending={pending}>
          {pending ? pendingLabel : confirmLabel}
        </Button>
      </form>
    </dialog>
  );
}
