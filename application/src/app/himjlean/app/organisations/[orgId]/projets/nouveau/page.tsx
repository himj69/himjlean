import { saveWorkspace } from "../../../../actions";
import { WorkspaceForm } from "../../../../WorkspaceForm";

export default async function NewProjectPage({ params }: PageProps<"/himjlean/app/organisations/[orgId]/projets/nouveau">) {
  const { orgId } = await params;
  return <>
    <h1>Nouveau projet</h1>
    <WorkspaceForm action={saveWorkspace.bind(null, { kind: "project", organisation: orgId })} summary={null} label="Créer le projet" />
  </>;
}
