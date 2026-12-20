import { TaskPreview } from "../../../../task-preview/Preview";
import { TaskFeedCache } from "../../../../task-preview/useTaskFeed";
import { getMembers, getProjectWorkspace } from "../../../../workspace-data";

// La coque vient du layout de l’organisation. Ce layout vérifie le projet et garde,
// d’une section à l’autre, les dernières listes de tâches affichées.
export default async function ProjectLayout({ params, children }: LayoutProps<"/himjlean/app/organisations/[orgId]/projets/[projectId]">) {
  const { orgId, projectId } = await params;
  const [{ user, organisation }, members] = await Promise.all([getProjectWorkspace(orgId, projectId), getMembers(orgId)]);
  // Le rôle règle l'affichage. La base applique les mêmes règles à chaque écriture.
  const role = organisation?.role ?? "reader";

  return (
    <TaskFeedCache key={`${user.id}/${orgId}/${projectId}`}>
      <TaskPreview project={{ id: projectId, userId: user.id, role, members }}>
        {children}
      </TaskPreview>
    </TaskFeedCache>
  );
}
