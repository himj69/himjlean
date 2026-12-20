import { organisationPath } from "@/lib/himjlean/paths";
import { organisationLimits } from "@/lib/himjlean/roles";
import { ActionLink, Icon } from "../controls";
import styles from "../workspace.module.css";
import { deleteOrganisation } from "./actions";
import { NewOrganisationButton } from "./team/NewOrganisationButton";
import { OrganisationAlert, RoleBadge } from "./team/RoleBadge";
import teamStyles from "./team/team.module.css";
import { WorkspaceDelete } from "./WorkspaceDelete";
import { WorkspaceShell } from "./WorkspaceShell";
import { getWorkspace, type Organisation } from "./workspace-data";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function OrganisationCard({ organisation }: { organisation: Organisation }) {
  const { id, name, shared, role, memberCount, projectCount, alert } = organisation;
  return <li className={styles.cardItem}>
    <ActionLink className={`${styles.card} ${teamStyles.orgCard}`} href={organisationPath(id)}>
      <span className={styles.cardIcon}><Icon name="building" /></span>
      <span className={teamStyles.cardText}>
        <strong>{name}</strong>
        <small>{plural(projectCount, "projet", "projets")}{shared && ` · ${plural(memberCount, "membre", "membres")}`}</small>
      </span>
      {shared && <span className={teamStyles.cardEnd}><OrganisationAlert alert={alert} /><RoleBadge role={role} /></span>}
    </ActionLink>
    {role === "owner" && <WorkspaceDelete kind="organisation" id={id} name={name} action={deleteOrganisation.bind(null, id)} placement="card" />}
  </li>;
}

function OrganisationSection({ title, created, limit, organisations, empty }: {
  title: string; created: number; limit: number; organisations: Organisation[]; empty: string;
}) {
  return <section aria-label={title}>
    <div className={teamStyles.sectionHeading}>
      <h2>{title}</h2>
      <span className={teamStyles.quota}>{created} / {limit}<span className={styles.srOnly}> créées par vous</span></span>
    </div>
    {organisations.length
      ? <ul className={styles.organisationList}>{organisations.map(organisation => <OrganisationCard key={organisation.id} organisation={organisation} />)}</ul>
      : <p className={teamStyles.emptyLine}>{empty}</p>}
  </section>;
}

export default async function OrganisationsPage() {
  const { user, organisations } = await getWorkspace();
  const owned = organisations.filter(({ role }) => role === "owner");
  const soloCount = owned.filter(({ shared }) => !shared).length;
  const sharedCount = owned.filter(({ shared }) => shared).length;
  const newOrganisation = <NewOrganisationButton soloCount={soloCount} sharedCount={sharedCount} />;

  return (
    <WorkspaceShell accountId={user.id} email={user.email ?? "Compte himjlean"} organisations={organisations}>
      <div className={styles.heading}><h1>Vos organisations</h1>{organisations.length > 0 && newOrganisation}</div>
      {organisations.length ? <>
        <OrganisationSection title="Orga solo" created={soloCount} limit={organisationLimits.solo}
          organisations={organisations.filter(({ shared }) => !shared)} empty="Aucune organisation solo." />
        <hr className={teamStyles.sectionDivider} />
        <OrganisationSection title="Orga partagées" created={sharedCount} limit={organisationLimits.shared}
          organisations={organisations.filter(({ shared }) => shared)}
          empty="Aucune organisation partagée. Une organisation solo devient partagée dès qu’un membre invité la rejoint." />
      </> : <section className={styles.empty}><h2>Aucune organisation pour le moment</h2><p>Créez votre première organisation pour y regrouper vos projets.</p>{newOrganisation}</section>}
    </WorkspaceShell>
  );
}

