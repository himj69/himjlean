import { appPath } from "@/lib/himjlean/paths";
import { loadClientStates, needsUpdate } from "@/lib/himjlean/mcp-client-states";
import { getSupabase } from "@/lib/himjlean/supabase";
import { getMcpConfig, mcpClientIds } from "@/lib/himjlean/mcp-config";
import { ActionLink } from "../controls";
import styles from "../workspace.module.css";

// Reste affiché tant qu'un client MCP du compte utilise une version du plugin en retard.
export async function UpdateBadge() {
  if (!getMcpConfig()) return null;
  const client = await getSupabase();
  if (!client) return null;
  const states = await loadClientStates(client);
  const allowed = mcpClientIds();
  const candidates = states?.filter(state => allowed.includes(state.client_id) && needsUpdate(state));
  if (!candidates?.length) return null;
  const { data, error } = await client.auth.oauth.listGrants();
  if (error || !data?.some(grant => candidates.some(state => state.client_id === grant.client.id))) return null;
  return <ActionLink href={`${appPath}/connexions-mcp`} className={styles.updateBadge}>Mise à jour disponible</ActionLink>;
}

