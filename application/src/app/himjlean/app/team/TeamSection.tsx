"use client";

import { useActionState, useRef, useState, useTransition, type MouseEvent } from "react";
import { invitationPath } from "@/lib/himjlean/paths";
import { roleLabels, type Member, type Role } from "@/lib/himjlean/roles";
import { Button, CopyButton, Disclosure, Icon, SubmitButton } from "../../controls";
import { DeleteButton, DeleteDialog, openDeleteDialog } from "../../DeleteDialog";
import { usePendingTracker } from "../../pending-store";
import styles from "../../workspace.module.css";
import type { Organisation } from "../workspace-data";
import {
  inviteMember, leaveOrganisation, removeMember, resendInvitation, retryInvitationEmail, revokeInvitation, setMemberRole,
  type InvitationResult, type InvitationState,
} from "./actions";
import { OrganisationAlert, RoleBadge } from "./RoleBadge";
import teamStyles from "./team.module.css";

export type PendingInvitation = { id: string; email: string; role: Role; sentAt: string; expiresAt: string };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });
const formatDate = (date: string) => dateFormat.format(new Date(date));
const hasExpired = (date: string) => new Date(date).getTime() <= Date.now();

// Résultat du dernier envoi. Si l'e-mail n'est pas parti, le lien reste à copier et l'envoi peut être relancé.
function InvitationOutcome({ organisationId, invitation, onResult }: {
  organisationId: string; invitation: InvitationResult; onResult: (invitation: InvitationResult) => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string>();
  usePendingTracker(retrying);

  if (invitation.sent || !invitation.token) {
    return <div className={teamStyles.inviteLink} role="status">
      <p>E-mail d’invitation envoyé à <strong>{invitation.email}</strong>. Le lien est valable jusqu’au {formatDate(invitation.expiresAt)}.</p>
    </div>;
  }

  const token = invitation.token;
  const url = new URL(invitationPath(token), window.location.origin).href;
  async function retry() {
    setRetrying(true);
    setError(undefined);
    try {
      const result = await retryInvitationEmail(organisationId, token);
      if (result.invitation) onResult(result.invitation);
      setError(result.error ?? (result.invitation?.sent ? undefined : "L’e-mail n’est toujours pas parti. Transmettez le lien."));
    } catch {
      setError("Impossible de relancer l’envoi. Réessayez.");
    } finally {
      setRetrying(false);
    }
  }

  return <div className={teamStyles.inviteLink} role="status">
    <p>L’e-mail n’a pas pu partir vers <strong>{invitation.email}</strong>. Réessayez l’envoi ou transmettez ce lien, valable jusqu’au {formatDate(invitation.expiresAt)}.</p>
    <div className={teamStyles.linkRow}>
      <code className={teamStyles.linkValue}>{url}</code>
      <CopyButton value={url} name="Lien d’invitation" />
      <Button pending={retrying} disabled={retrying} onClick={retry}>{retrying ? "Envoi…" : "Réessayer l’envoi"}</Button>
    </div>
    {error && <p role="alert" className={teamStyles.error}>{error}</p>}
  </div>;
}

function MemberRow({ organisationId, member, manage, self }: { organisationId: string; member: Member; manage: boolean; self: boolean }) {
  const [pending, startTransition] = useTransition();
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLElement | null>(null);
  usePendingTracker(pending);
  const editable = manage && member.role !== "owner";

  function changeRole(role: Role) {
    setError(undefined);
    startTransition(async () => {
      const result = await setMemberRole(organisationId, member.id, role);
      if (result.error) setError(result.error);
    });
  }

  async function remove() {
    setRemoving(true);
    setError(undefined);
    try {
      const result = await removeMember(organisationId, member.id);
      if (result.error) setError(result.error);
      else dialog.current?.close();
    } catch {
      setError("Impossible de retirer ce membre. Réessayez.");
    } finally {
      setRemoving(false);
    }
  }

  function openConfirmation(event: MouseEvent<HTMLButtonElement>) {
    menuTrigger.current = event.currentTarget.closest<HTMLElement>("[data-disclosure]")?.querySelector("summary") ?? null;
    setError(undefined);
    openDeleteDialog(dialog.current);
  }

  return <li>
    <span className={teamStyles.memberEmail}>{member.email}{self && <span className={teamStyles.you}>(vous)</span>}</span>
    <span className={teamStyles.memberActions}>
      {editable ? <>
        <select aria-label={`Rôle de ${member.email}`} value={member.role} disabled={pending} onChange={event => changeRole(event.target.value as Role)}>
          <option value="admin">{roleLabels.admin}</option>
          <option value="reader">{roleLabels.reader}</option>
        </select>
        <Disclosure className={teamStyles.memberMenu} floating name={`Actions pour ${member.email}`} label={<Icon name="more" />}>
          <Button data-disclosure-select className={styles.destructive} onClick={openConfirmation}>Retirer</Button>
        </Disclosure>
      </> : <RoleBadge role={member.role} />}
    </span>
    {error && <p role="alert" className={teamStyles.error}>{error}</p>}
    {editable && <DeleteDialog dialogRef={dialog} title={`Retirer "${member.email}"`}
      headline="Cette personne n’aura plus accès à l’organisation."
      details="Ses tâches gardent son nom, barré, jusqu’à leur réattribution."
      confirmLabel="Je comprends, retirer ce membre" pendingLabel="Retrait…" pending={removing} error={error}
      onConfirm={remove} onClose={() => { if (menuTrigger.current?.isConnected) menuTrigger.current.focus(); }} />}
  </li>;
}

function InvitationRow({ organisationId, invitation, onResult }: {
  organisationId: string; invitation: PendingInvitation; onResult: (invitation: InvitationResult) => void;
}) {
  const [action, setAction] = useState<"resend" | "revoke">();
  const [error, setError] = useState<string>();
  usePendingTracker(Boolean(action));
  const expired = hasExpired(invitation.expiresAt);

  async function run(kind: "resend" | "revoke") {
    setAction(kind);
    setError(undefined);
    try {
      if (kind === "resend") {
        const result = await resendInvitation(organisationId, invitation.id);
        if (result.invitation) onResult(result.invitation);
        setError(result.error);
      } else {
        setError((await revokeInvitation(organisationId, invitation.id)).error);
      }
    } catch {
      setError("Impossible de mettre à jour l’invitation. Réessayez.");
    } finally {
      setAction(undefined);
    }
  }

  return <li>
    <span className={teamStyles.invitationMeta}>
      <span className={teamStyles.memberEmail}>{invitation.email}</span>
      <small>{roleLabels[invitation.role]} · {expired
        ? <span className={teamStyles.expired}>Expirée le {formatDate(invitation.expiresAt)}</span>
        : <>Envoyée le {formatDate(invitation.sentAt)}</>}</small>
    </span>
    <span className={teamStyles.memberActions}>
      <Button pending={action === "resend"} disabled={Boolean(action)} onClick={() => run("resend")}>{action === "resend" ? "Renvoi…" : "Renvoyer"}</Button>
      <Button pending={action === "revoke"} disabled={Boolean(action)} className={styles.destructive} onClick={() => run("revoke")}>{action === "revoke" ? "Révocation…" : "Révoquer"}</Button>
    </span>
    {error && <p role="alert" className={teamStyles.error}>{error}</p>}
  </li>;
}

function InviteForm({ organisationId, onResult }: { organisationId: string; onResult: (invitation: InvitationResult) => void }) {
  const [state, submit, pending] = useActionState(async (previous: InvitationState, form: FormData) => {
    const next = await inviteMember(organisationId, previous, form);
    if (next.invitation) onResult(next.invitation);
    return next;
  }, {});
  return <>
    <form action={submit} className={teamStyles.inviteForm} aria-busy={pending}>
      <label>Adresse e-mail
        <input name="email" type="email" required maxLength={320} autoComplete="off" spellCheck={false} placeholder="nom@exemple.fr" />
      </label>
      <label>Rôle
        <select name="role" defaultValue="reader">
          <option value="reader">{roleLabels.reader}</option>
          <option value="admin">{roleLabels.admin}</option>
        </select>
      </label>
      <SubmitButton className={styles.primary} pendingLabel="Invitation…">Inviter</SubmitButton>
    </form>
    {state.error && <p role="alert" className={teamStyles.error}>{state.error}</p>}
  </>;
}

function LeaveOrganisation({ organisationId, name }: { organisationId: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function leave() {
    setPending(true);
    setError(undefined);
    try {
      const result = await leaveOrganisation(organisationId);
      if (result?.error) setError(result.error);
    } finally {
      setPending(false);
    }
  }
  return <div className={styles.dangerZone}>
    <DeleteButton onClick={() => { setError(undefined); openDeleteDialog(dialog.current); }}>Quitter l’organisation</DeleteButton>
    <DeleteDialog dialogRef={dialog} title={`Quitter "${name}"`} headline="Vous n’aurez plus accès à cette organisation."
      details="Une nouvelle invitation sera nécessaire pour la rejoindre." confirmLabel="Je comprends, quitter cette organisation"
      pendingLabel="Départ…" pending={pending} error={error} onConfirm={leave} />
  </div>;
}

export function TeamSection({ organisation, userId, members, invitations }: {
  organisation: Organisation; userId: string; members: Member[]; invitations: PendingInvitation[];
}) {
  // Dernière invitation créée ou renvoyée, affichée sous le formulaire.
  const [lastInvitation, setLastInvitation] = useState<InvitationResult>();
  const manage = organisation.role === "owner";
  const active = members.filter(({ left }) => !left);
  return <section id="equipe" className={teamStyles.team} aria-labelledby="equipe-titre">
    <h2 id="equipe-titre">Équipe <OrganisationAlert alert={organisation.alert} /></h2>
    <ul className={teamStyles.memberList}>
      {active.map(member => <MemberRow key={member.id} organisationId={organisation.id} member={member} manage={manage} self={member.id === userId} />)}
    </ul>
    {manage && <>
      {invitations.length > 0 && <>
        <h3>Invitations en attente</h3>
        <ul className={teamStyles.invitationList}>
          {invitations.map(invitation => <InvitationRow key={invitation.id} organisationId={organisation.id} invitation={invitation} onResult={setLastInvitation} />)}
        </ul>
      </>}
      <h3>Inviter un membre</h3>
      <InviteForm organisationId={organisation.id} onResult={setLastInvitation} />
      {lastInvitation && <InvitationOutcome organisationId={organisation.id} invitation={lastInvitation} onResult={setLastInvitation} />}
    </>}
    {!manage && <LeaveOrganisation organisationId={organisation.id} name={organisation.name} />}
  </section>;
}

