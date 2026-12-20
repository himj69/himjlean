import { organisationPath, projectPath } from "@/lib/himjlean/paths";
import { ActionLink, Icon, RestrictedButton } from "../../../controls";
import styles from "../../../workspace.module.css";
import { deleteProject } from "../../actions";
import { WorkspaceDelete } from "../../WorkspaceDelete";
import { getProjects, getWorkspace } from "../../workspace-data";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

export default async function ProjectsPage({ params }: PageProps<"/himjlean/app/organisations/[orgId]">) {
  const { orgId } = await params;
  const [projects, { organisation }] = await Promise.all([getProjects(orgId), getWorkspace(orgId)]);
  // Seul le Propriétaire crée et supprime les projets.
  const owner = organisation?.role === "owner";
  const newProjectLink = owner
    ? <ActionLink className={styles.primary} href={`${organisationPath(orgId)}/projets/nouveau`}>Nouveau projet</ActionLink>
    : <RestrictedButton>Nouveau projet</RestrictedButton>;

  return <>
    <div className={styles.heading}><h1>Projets</h1>{projects.length > 0 && newProjectLink}</div>
    {projects.length ? <ul className={styles.projectGrid}>{projects.map(({ id, name, updated_at }) => <li key={id} className={styles.cardItem}>
      <ActionLink className={styles.card} href={projectPath(orgId, id)}>
        <span className={styles.cardIcon}><Icon name="folder" /></span>
        <span><strong>{name}</strong><small>Mis à jour le <time dateTime={updated_at}>{dateFormat.format(new Date(updated_at))}</time></small></span>
      </ActionLink>
      {owner && <WorkspaceDelete kind="project" id={id} name={name} action={deleteProject.bind(null, orgId, id)} placement="card" />}
    </li>)}</ul> : <section className={styles.empty}><h2>Aucun projet pour le moment</h2><p>Créez votre premier projet pour commencer à structurer vos décisions UX.</p>{newProjectLink}</section>}
  </>;
}
