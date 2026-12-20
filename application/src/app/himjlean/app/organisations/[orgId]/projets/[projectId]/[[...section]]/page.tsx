import { notFound } from "next/navigation";
import { CadrageReminder, Questionnaire } from "../../../../../cadrage/Questionnaire";
import { readCadrage, readSuggestions } from "../../../../../cadrage/data";
import { isId, projectPath } from "@/lib/himjlean/paths";
import { requireUser } from "@/lib/himjlean/supabase";
import { loadTasks } from "../../../../../task-preview/actions";
import { DashboardTasks, TaskPagePreview } from "../../../../../task-preview/Preview";
import styles from "../../../../../../workspace.module.css";
import { deleteProject, saveWorkspace } from "../../../../../actions";
import { WorkspaceDelete } from "../../../../../WorkspaceDelete";
import { WorkspaceForm } from "../../../../../WorkspaceForm";
import { getMembers, getWorkspace, readProject } from "../../../../../workspace-data";

// Chaque section attend ses données sur le serveur : pendant une navigation, l’écran actuel
// reste affiché. Seules les tâches arrivent en flux, car le client garde leur dernière liste.
export default async function ProjectPage({ params, searchParams }: PageProps<"/himjlean/app/organisations/[orgId]/projets/[projectId]/[[...section]]">) {
  const { orgId, projectId, section = [] } = await params;
  const [view] = section;
  if (section.length > 1 || (view && !["diagnostics", "taches", "parametres"].includes(view))) notFound();
  if (!isId(orgId) || !isId(projectId)) notFound();
  return <ProjectSection key={view ?? "apercu"} orgId={orgId} projectId={projectId} view={view} searchParams={searchParams} />;
}

async function ProjectSection({ orgId, projectId, view, searchParams }: {
  orgId: string; projectId: string; view?: string; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (view === "diagnostics") {
    return <><h1>Diagnostics</h1><div className={styles.panel}><p>En cours de développement</p></div></>;
  }
  if (view === "taches") return <TaskPagePreview initial={loadTasks(projectId, "main", "Toutes")} />;

  const { client } = await requireUser();
  if (view !== "parametres") {
    const tasks = loadTasks(projectId, "dashboard", "Toutes");
    const answers = await readCadrage(client, projectId);
    return <>
      <h1>Vue d’ensemble</h1>
      <CadrageReminder answers={answers} href={`${projectPath(orgId, projectId)}/parametres?cadrage=ouvert`} />
      <DashboardTasks initial={tasks} />
    </>;
  }

  const [{ data: project, error }, answers, query, { user, organisation }, members, suggestions] = await Promise.all([
    readProject(client, orgId, projectId),
    readCadrage(client, projectId),
    searchParams,
    getWorkspace(orgId),
    getMembers(orgId),
    readSuggestions(client, projectId),
  ]);
  if (error) throw error;
  if (!project || !organisation) notFound();
  // Propriétaire et Admin modifient les paramètres. Seul le Propriétaire supprime le projet.
  const role = organisation.role;
  return <div className={styles.settingsPage}>
    <h1>Paramètres du projet</h1>
    <WorkspaceForm action={saveWorkspace.bind(null, { kind: "project", organisation: orgId, id: project.id })}
      name={project.name} summary={project.summary} label="Enregistrer" identifier={project.id} restricted={role === "reader"} />
    {role === "owner" && <WorkspaceDelete kind="project" id={project.id} name={project.name} action={deleteProject.bind(null, orgId, project.id)} />}
    <Questionnaire answers={answers} orgId={orgId} projectId={projectId} projectName={project.name}
      openFromReminder={query.cadrage === "ouvert"} access={{ role, userId: user.id, members, suggestions }} />
  </div>;
}
