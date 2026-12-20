import { appPath } from "@/lib/himjlean/paths";
import { ActionLink } from "../../../controls";
import styles from "../../../workspace.module.css";
import { saveWorkspace } from "../../actions";
import { WorkspaceForm } from "../../WorkspaceForm";
import { WorkspaceShell } from "../../WorkspaceShell";
import { getWorkspace } from "../../workspace-data";

export default async function NewOrganisationPage({ searchParams }: PageProps<"/himjlean/app/organisations/nouvelle">) {
  // Ouverte depuis la fenêtre du quota solo plein : l'organisation est partagée dès sa création.
  const shared = (await searchParams).partagee === "1";
  const { user, organisations } = await getWorkspace();
  return (
    <WorkspaceShell accountId={user.id} email={user.email ?? "Compte himjlean"} organisations={organisations}>
      <div className={styles.heading}>
        <h1>{shared ? "Nouvelle organisation partagée" : "Nouvelle organisation"}</h1>
        <ActionLink href={appPath}>Fermer</ActionLink>
      </div>
      {shared && <p>Après la création, invitez un membre depuis la section Équipe.</p>}
      <WorkspaceForm action={saveWorkspace.bind(null, { kind: "organisation", shared })} label="Créer l’organisation" />
    </WorkspaceShell>
  );
}
