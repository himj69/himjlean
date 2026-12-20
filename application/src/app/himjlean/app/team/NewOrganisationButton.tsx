"use client";

import { useId, useRef } from "react";
import { appPath } from "@/lib/himjlean/paths";
import { organisationLimits } from "@/lib/himjlean/roles";
import { ActionLink, Button, Icon } from "../../controls";
import dialogStyles from "../../delete-dialog.module.css";
import styles from "../../workspace.module.css";
import teamStyles from "./team.module.css";

// Le bouton reste toujours actif. Quand le quota solo est plein, il explique la règle
// et propose de créer directement une organisation partagée, si ce quota le permet.
export function NewOrganisationButton({ soloCount, sharedCount }: { soloCount: number; sharedCount: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  if (soloCount < organisationLimits.solo) {
    return <ActionLink className={styles.primary} href={`${appPath}/organisations/nouvelle`}>Nouvelle organisation</ActionLink>;
  }
  const canShare = sharedCount < organisationLimits.shared;
  return <>
    <Button className={styles.primary} onClick={event => {
      trigger.current = event.currentTarget;
      dialog.current?.showModal();
    }}>Nouvelle organisation</Button>
    <dialog ref={dialog} className={dialogStyles.dialog} aria-labelledby={titleId}
      onClose={() => trigger.current?.focus()}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={dialogStyles.header}>
        <h2 id={titleId} className={dialogStyles.title}>Vos organisations solo sont au complet</h2>
        <Button className={dialogStyles.close} aria-label="Fermer" onClick={() => dialog.current?.close()}><Icon name="close" /></Button>
      </div>
      <div className={teamStyles.dialogBody}>
        <p>Vous avez déjà {organisationLimits.solo} organisations solo.</p>
        {canShare
          ? <p>Créez directement une organisation partagée, puis invitez un membre depuis sa section Équipe.</p>
          : <p>Vous avez aussi {organisationLimits.shared} organisations partagées. Supprimez une organisation pour en créer une nouvelle.</p>}
        <div className={teamStyles.dialogActions}>
          <Button onClick={() => dialog.current?.close()}>Fermer</Button>
          {canShare && <ActionLink className={styles.primary} href={`${appPath}/organisations/nouvelle?partagee=1`}>Créer une organisation partagée</ActionLink>}
        </div>
      </div>
    </dialog>
  </>;
}

