import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getMcpConfig } from "./mcp-config";
import { isOutdated, parseVersion } from "./mcp-versions";

const stateSchema = z.object({
  client_id: z.uuid(),
  kind: z.enum(["codex", "claude-code", "opencode"]).nullable(),
  plugin_version: z.string().nullable(),
  last_seen_at: z.string(),
});

export type ClientStateView = z.infer<typeof stateSchema>;

// Clients MCP du compte connecté, tels que le serveur les a vus. Liste vide si le MCP n'est pas activé.
export async function loadClientStates(client: SupabaseClient): Promise<ClientStateView[] | null> {
  if (!getMcpConfig()) return [];
  const { data, error } = await client.rpc("himjlean_mcp_client_states");
  if (error) return null;
  const parsed = z.array(stateSchema).safeParse(data ?? []);
  return parsed.success ? parsed.data : null;
}

export function needsUpdate(state: Pick<ClientStateView, "plugin_version">) {
  return isOutdated(parseVersion(state.plugin_version));
}

