import { cookies } from "next/headers";
import { RememberOrganisation } from "./WorkspaceForm";
import type { ReactNode } from "react";
import { appPath, organisationPath, productPath } from "@/lib/himjlean/paths";
import { AccountMenu } from "../AccountMenu";
import { ActionLink, BrandMark, CrumbSeparator, Disclosure, HelpButton, Icon, ProgressBar, ThemeToggle } from "../controls";
import styles from "../workspace.module.css";
import { ProjectSwitcher, WorkspaceNavigation } from "./WorkspaceNavigation";
import { UpdateBadge } from "./UpdateBadge";
import { NotificationCenter } from "./notifications/NotificationCenter";
import { RememberWorkspace } from "../WorkspaceShortcut";

type Named = { id: string; name: string };

// Rendue par le layout de l’organisation : elle reste montée d’une page à l’autre.
// Le projet courant se lit dans l’URL, côté client.
export async function WorkspaceShell({ children, email, accountId, organisations, organisation, projects = [] }: {
  children: ReactNode;
  email: string;
  accountId: string;
  organisations: Named[];
  organisation?: Named;
  projects?: Named[];
}) {
  const remember = organisation && (await cookies()).get(`himjlean-organisation-${accountId}`)?.value !== organisation.id;
  const orgUrl = organisation ? organisationPath(organisation.id) : undefined;
  const items = orgUrl && <WorkspaceNavigation orgUrl={orgUrl} projects={projects} />;

  return (
    <div className={styles.page}>
      <ProgressBar />
      {remember && <RememberOrganisation id={organisation.id} />}
      {organisation && <RememberWorkspace accountId={accountId} organisationId={organisation.id} projects={projects} />}
      <div className={`${styles.shell} ${orgUrl ? styles.withSidebar : ""}`}>
        <header className={styles.topbar} data-workspace-topbar>
          <div className={styles.context}>
            <ActionLink href={productPath} aria-label="himjlean" className={`${styles.brand} ${orgUrl ? styles.contextBrand : ""}`}><BrandMark /></ActionLink>
            {organisation && <CrumbSeparator />}
            {organisation && <Disclosure name={`Organisation : ${organisation.name}`} label={<><Icon name="building" /><span>{organisation.name}</span><Icon name="chevron" /></>}>
              <ActionLink className={styles.currentChoice} href={organisationPath(organisation.id)}>{organisation.name}</ActionLink>
              {organisations.filter(({ id }) => id !== organisation.id).map(({ id, name }) => <ActionLink href={organisationPath(id)} key={id}>{name}</ActionLink>)}
              <ActionLink className={styles.menuFooter} href={appPath}>Toutes les organisations</ActionLink>
            </Disclosure>}
            {organisation && <ProjectSwitcher organisationId={organisation.id} projects={projects} />}
          </div>
          <div className={styles.headerActions}>
            {orgUrl && <Disclosure name="Navigation" label={<Icon name="menu" />} className={styles.mobileNav}>{items}</Disclosure>}
            <UpdateBadge />
            <NotificationCenter organisationId={organisation?.id} organisations={organisations.map(({ id, name }) => ({ id, name }))} />
            <ThemeToggle />
            <HelpButton />
            <AccountMenu email={email} />
          </div>
        </header>
        {orgUrl && <aside className={styles.sidebar}>
          <ActionLink href={productPath} className={styles.brand}>himjlean</ActionLink>
          <nav aria-label="Navigation de l’espace">{items}</nav>
        </aside>}
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
}
