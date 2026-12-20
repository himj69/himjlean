import { getSupabaseConfig } from "./supabase-config";

// Hôtes locaux, et projet Supabase Dev hébergé, acceptés pendant le développement.
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const DEV_SUPABASE_HOST = "ybesqazuaqjltycbziws.supabase.co";

// Clients MCP autorisés (Codex, Claude Code, OpenCode…), chacun déclaré comme application OAuth dans Supabase.
// HIMJLEAN_MCP_CLIENT_IDS liste leurs identifiants ; l'ancienne variable à un seul client reste acceptée.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function mcpClientIds(env: Record<string, string | undefined> = process.env) {
  return (env.HIMJLEAN_MCP_CLIENT_IDS ?? env.HIMJLEAN_MCP_CLIENT_ID ?? "")
    .split(",").map(value => value.trim()).filter(value => uuid.test(value));
}

export type McpConfig = {
  local: boolean;
  supabase: { url: string; key: string };
  origin: string;
  resource: string;
  issuer: string;
  metadata: string;
};

// Le serveur MCP n'existe que si son adresse est connue et sûre.
// En développement : HIMJLEAN_MCP_LOCAL=1, l'application sur le poste, et Supabase en local ou sur Dev.
// En hébergé : une adresse publique en HTTPS et au moins une application OAuth autorisée.
// Sans cela, la route, la page de consentement et les écrans de connexions restent fermés.
export function getMcpConfig(env: Record<string, string | undefined> = process.env): McpConfig | null {
  const supabase = getSupabaseConfig(env);
  const origin = env.HIMJLEAN_SITE_URL;
  if (!supabase || !origin) return null;

  let app: URL;
  let api: URL;
  try {
    app = new URL(origin);
    api = new URL(supabase.url);
  } catch {
    return null;
  }

  const local = env.NODE_ENV === "development";
  if (local) {
    if (env.HIMJLEAN_MCP_LOCAL !== "1") return null;
    if (!LOCAL_HOSTS.includes(app.hostname)) return null;
    if (!LOCAL_HOSTS.includes(api.hostname) && api.hostname !== DEV_SUPABASE_HOST) return null;
  } else {
    // Un jeton est lié à l'adresse exacte du serveur : elle doit être publique et chiffrée.
    if (app.protocol !== "https:" || api.protocol !== "https:") return null;
    if (LOCAL_HOSTS.includes(app.hostname) || !app.hostname.includes(".")) return null;
    if (!mcpClientIds(env).length) return null;
  }

  return {
    local,
    supabase,
    origin: app.origin,
    resource: new URL("/mcp", app).href,
    issuer: new URL("/auth/v1", api).href,
    metadata: new URL("/.well-known/oauth-protected-resource/mcp", app).href,
  };
}
