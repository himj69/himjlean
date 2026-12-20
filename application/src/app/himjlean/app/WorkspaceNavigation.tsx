"use client";

import { useParams, usePathname } from "next/navigation";
import { organisationPath, projectPath } from "@/lib/himjlean/paths";
import { ActionLink, CrumbSeparator, Disclosure, Icon } from "../controls";
import styles from "../workspace.module.css";

type Named = { id: string; name: string };

const projectSections = [
  { label: "Vue d’ensemble", icon: "overview", suffix: "" },
  { label: "Diagnostics", icon: "diagnostic", suffix: "/diagnostics" },
  { label: "Tâches", icon: "tasks", suffix: "/taches" },
  { label: "Paramètres du projet", icon: "settings", suffix: "/parametres" },
] as const;
const organisationSections = [
  { label: "Projets", icon: "folder", suffix: "" },
  { label: "Paramètres de l’organisation", icon: "settings", suffix: "/parametres" },
] as const;

// Projet ouvert d’après l’URL : la coque reste montée quand on change de projet ou de section.
export function useCurrentProject(projects: Named[]) {
  const { projectId } = useParams<{ projectId?: string }>();
  return projects.find(({ id }) => id === projectId);
}

export function WorkspaceNavigation({ orgUrl, projects }: { orgUrl: string; projects: Named[] }) {
  const pathname = usePathname();
  const project = useCurrentProject(projects);
  const base = project ? `${orgUrl}/projets/${project.id}` : orgUrl;
  const items = project ? projectSections : organisationSections;

  // Les réglages suivent les autres entrées, séparés par un trait horizontal.
  const link = ({ label, icon, suffix }: typeof items[number]) => {
    const href = base + suffix;
    return (
      <ActionLink key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
        <Icon name={icon} />{label}
      </ActionLink>
    );
  };
  return <>
    {items.filter(({ icon }) => icon !== "settings").map(link)}
    <hr className={styles.navDivider} />
    {items.filter(({ icon }) => icon === "settings").map(link)}
  </>;
}

export function ProjectSwitcher({ organisationId, projects }: { organisationId: string; projects: Named[] }) {
  const project = useCurrentProject(projects);
  if (!project) return null;
  return <><CrumbSeparator /><Disclosure name={`Projet : ${project.name}`} label={<><Icon name="folder" /><span>{project.name}</span><Icon name="chevron" /></>}>
    <ActionLink className={styles.currentChoice} href={projectPath(organisationId, project.id)}>{project.name}</ActionLink>
    {projects.filter(({ id }) => id !== project.id).map(({ id, name }) => <ActionLink href={projectPath(organisationId, id)} key={id}>{name}</ActionLink>)}
    <ActionLink className={styles.menuFooter} href={organisationPath(organisationId)}>Tous les projets</ActionLink>
  </Disclosure></>;
}
