import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getMcpConfig } from "@/lib/himjlean/mcp-config";
import { registerTaskTools, toolError } from "@/lib/himjlean/mcp-tools";
import { registerCadrageTools } from "@/lib/himjlean/mcp-cadrage";
import { registerTeamTools } from "@/lib/himjlean/mcp-team";
import { conversationHeader } from "@/lib/himjlean/mcp-conversation";
import { withNotices } from "@/lib/himjlean/mcp-notice-tools";
import { decideNotices, updateNotice, type NoticePatch } from "@/lib/himjlean/mcp-notices";
import { requestInfo, type McpRequestInfo } from "@/lib/himjlean/mcp-request";
import { journal, parseVersion, pluginVersionHeader, serverVersion } from "@/lib/himjlean/mcp-versions";
import { projectPath } from "@/lib/himjlean/paths";

const projectSchema = z.object({
  project_id: z.uuid(),
  name: z.string(),
  summary: z.string().nullable(),
  organisation_id: z.uuid(),
  organisation_name: z.string(),
  role: z.enum(["owner", "admin", "reader"]),
});

// État renvoyé par himjlean_mcp_touch : la session est active et l'appel a été relevé.
const clientStateSchema = z.object({
  kind: z.enum(["codex", "claude-code", "opencode"]).nullable(),
  plugin_version: z.string().nullable(),
  call_count: z.number().int(),
  notice_version: z.string().nullable(),
  notice_status: z.enum(["pending", "dismissed"]).nullable(),
  notice_shown: z.number().int(),
  notice_next_call: z.number().int(),
  notice_key: z.string().nullable(),
  tools_seen: z.string().nullable(),
});

const instructions = "Serveur himjlean : tâches, cadrage stratégique, équipe et notifications des projets HIMJ. Pour himjlean, utilisez toujours les outils de ce serveur, jamais un outil homonyme d’un autre serveur. "
  + "Chaque organisation donne un rôle (owner, admin, reader) : proposez seulement les actions qu’il permet et expliquez un refus forbidden_role sans réessayer. "
  + "Un outil ajouté au serveur apparaît dans une nouvelle conversation.";

async function handle(request: Request) {
  const config = getMcpConfig();
  if (!config) return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== config.origin) {
    return new Response(null, { status: 403 });
  }

  const challenge = () => new Response(null, {
    status: 401,
    headers: { "WWW-Authenticate": `Bearer resource_metadata="${config.metadata}"`, "Cache-Control": "no-store" },
  });
  const token = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return challenge();

  let info: McpRequestInfo = requestInfo(null, request.headers);
  if (request.method === "POST") {
    try { info = requestInfo(JSON.parse(await request.clone().text()), request.headers); } catch { /* sélection partagée, pas d'avis */ }
  }
  const conversation = info.conversation;

  const client = createClient(config.supabase.url, config.supabase.key, {
    accessToken: async () => token,
    global: conversation ? { headers: { [conversationHeader]: conversation } } : undefined,
  });
  // Use a separate client to validate the JWT. The data client forwards it only to its issuer.
  const verifier = createClient(config.supabase.url, config.supabase.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  // Un jeton mal formé fait lever une exception : il reçoit le même refus qu'un jeton invalide.
  const verification = await verifier.auth.getClaims(token).catch(() => null);
  const error = verification?.error ?? (verification ? null : new Error("jeton illisible"));
  const claims = verification?.data?.claims;
  const audience = claims?.aud;
  if (error || !claims?.client_id || !claims.session_id || claims.iss !== config.issuer
    || (audience !== config.resource && !(Array.isArray(audience) && audience.length === 1 && audience[0] === config.resource))) {
    return challenge();
  }
  // Vérifie la session et relève la version du plugin dans le même appel.
  const session = await client.rpc("himjlean_mcp_touch", {
    p_plugin_version: parseVersion(request.headers.get(pluginVersionHeader)),
    p_protocol: info.protocol,
    p_elicitation: info.canElicit,
    p_tool_call: info.toolCall,
  });
  if (session.error) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (session.data === null) return challenge();
  const state = clientStateSchema.safeParse(session.data);
  const conversationKey = conversation || `jour:${new Date().toISOString().slice(0, 10)}`;
  const save = async (patch: NoticePatch) => {
    if (Object.keys(patch).length) await client.rpc("himjlean_mcp_save_notice", { p_patch: patch });
  };

  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: "himjlean", version: serverVersion }, { instructions });
    if (state.success) {
      withNotices(server, {
        decide: readOnly => decideNotices({ state: state.data, kind: state.data.kind, canElicit: info.canElicit, readOnly, conversationKey }),
        pending: () => updateNotice(state.data, state.data.kind, journal),
        save,
      });
    }
    server.registerTool("himjlean_get_project", {
      description: "Lire le résumé d’un projet HIMJ accessible à partir de son identifiant.",
      inputSchema: z.strictObject({ project_id: z.uuid() }),
      outputSchema: projectSchema.extend({ url: z.url() }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async ({ project_id }) => {
      const project = await client.rpc("himjlean_mcp_get_project", { requested_project_id: project_id });
      if (project.error) return toolError("unavailable", "Impossible de lire le projet. Réessayez.");
      if (project.data === null) return toolError("not_found", "Projet introuvable. Vérifiez son identifiant.");
      const parsed = projectSchema.safeParse(project.data);
      if (!parsed.success) return toolError("unavailable", "Impossible de lire le projet. Réessayez.");
      const record = parsed.data;
      const result = { ...record, url: new URL(projectPath(record.organisation_id, record.project_id), config.origin).href };
      return { structuredContent: result, content: [{ type: "text", text: JSON.stringify(result) }] };
    });
    registerTaskTools(server, client, { origin: config.origin });
    registerCadrageTools(server, client, { origin: config.origin });
    registerTeamTools(server, client, { origin: config.origin });
    return server;
  });
  const response = await handler.fetch(request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}

export { handle as POST, handle as GET, handle as DELETE };
