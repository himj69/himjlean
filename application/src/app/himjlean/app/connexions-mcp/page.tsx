import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getMcpConfig, mcpClientIds } from "@/lib/himjlean/mcp-config";
import { loadClientStates, needsUpdate } from "@/lib/himjlean/mcp-client-states";
import { journal, updatePrompt } from "@/lib/himjlean/mcp-versions";
import { agentNames, agents, connectionStatus, installationPath } from "@/lib/himjlean/installation";
import { configuredAgents } from "@/lib/himjlean/install-config";
import { appPath } from "@/lib/himjlean/paths";
import { requireUser } from "@/lib/himjlean/supabase";
import { ActionLink, CopyButton, RetryButton, SubmitButton } from "../../controls";
import { AgentLogo } from "../../AgentLogo";
import { WorkspaceShortcut } from "../../WorkspaceShortcut";
import styles from "../../workspace.module.css";

const path = `${appPath}/connexions-mcp`;

async function revoke(form: FormData) {
  "use server";
  const clientId = String(form.get("clientId") ?? "");
  if (!getMcpConfig() || !mcpClientIds().includes(clientId)) notFound();
  const { client } = await requireUser();
  const { error } = await client.auth.oauth.revokeGrant({ clientId });
  if (!error) revalidatePath(appPath, "layout");
  redirect(error ? `${path}?error=1` : path);
}

const seenDate = (value: string) => new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const labels = {
  disconnected: "Non connecté",
  unused: "Autorisé · pas encore utilisé",
  recent: "Connecté · vu récemment",
  inactive: "Autorisé · inactif",
};

export default async function McpConnections({ searchParams }: PageProps<"/himjlean/app/connexions-mcp">) {
  if (!getMcpConfig()) notFound();
  const { client, user } = await requireUser();
  const [{ data, error }, states, query] = await Promise.all([client.auth.oauth.listGrants(), loadClientStates(client), searchParams]);
  const slots = configuredAgents();
  const grants = new Set(data?.map(item => item.client.id));
  return <main className={styles.page}>
    <section className={styles.mcpPage}>
      <header className={styles.mcpHeading}>
        <h1>Connexions MCP</h1>
        <WorkspaceShortcut accountId={user.id} />
      </header>
      <p className={styles.mcpIntro}>Gérez les accès de vos agents de code à ce compte himjlean.</p>
      {(error || states === null || query.error) && <div className={styles.mcpFeedback}>
        <p role="alert">{error ? "Impossible de charger les autorisations." : query.error ? "Impossible de révoquer l’accès." : "Impossible de lire l’activité des agents. Les autorisations affichées restent valides."}</p>
        {query.error ? <ActionLink href={path} prefetch={false}>Actualiser les connexions</ActionLink> : <RetryButton />}
      </div>}
      <ul className={styles.mcpClients}>{agents.map(agent => {
          const id = slots[agent];
          const authorized = !error && Boolean(id && grants.has(id));
          const state = authorized ? states?.find(item => item.client_id === id) : undefined;
          const status = connectionStatus(authorized, state?.last_seen_at ?? null);
          const prompt = state && needsUpdate(state) ? updatePrompt(agent) : null;
          return <li className={styles.mcpClient} key={agent}>
            <div className={styles.mcpIdentity}>
              <AgentLogo agent={agent} />
              <div>
                <h2>{agentNames[agent]}</h2>
                <p className={styles.mcpStatus}>
                  <span className={styles.statusDot} data-recent={status === "recent"} aria-hidden="true" />
                  {error ? "État indisponible" : !id ? "Configuration indisponible" : authorized && states === null ? "Autorisé · activité indisponible" : labels[status]}
                </p>
                {state && status !== "unused" && <p>Dernier appel le {seenDate(state.last_seen_at)} · {state.plugin_version ? `Plugin ${state.plugin_version}` : "Version inconnue"}</p>}
                {authorized && states !== null && status === "unused" && <p>Faites une première demande dans votre agent pour vérifier l’accès.</p>}
                {state && !state.plugin_version && <p>Le skill himjlean est disponible dans le guide d’installation.</p>}
              </div>
            </div>
            <div className={styles.mcpActions}>
              {(!authorized || !state?.plugin_version) && <ActionLink href={installationPath(agent)}>Voir l’installation</ActionLink>}
              {authorized && <form action={revoke}>
                <input type="hidden" name="clientId" value={id} />
                <SubmitButton pendingLabel="Révocation…">Révoquer l’accès</SubmitButton>
              </form>}
            </div>
            {prompt && <div className={styles.updateBox}>
              <p>Mise à jour disponible : version {journal.recommended}. Collez ce prompt dans votre agent.</p>
              <div className={styles.identifier}>
                <code className={styles.identifierValue}>{prompt}</code>
                <CopyButton value={prompt} name="Prompt de mise à jour" />
              </div>
            </div>}
          </li>;
        })}</ul>
    </section>
  </main>;
}

