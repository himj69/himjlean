import { productPath } from "./paths";

export const agentNames = {
  codex: "Codex",
  "claude-code": "Claude Code",
  opencode: "OpenCode",
} as const;
export type Agent = keyof typeof agentNames;
export const agents = Object.keys(agentNames) as Agent[];

export function installationPath(agent?: Agent) {
  return `${productPath}${agent ? `?client=${agent}` : ""}#installation`;
}

// Haut de la documentation, cible du bouton d'aide de l'espace connecté.
export function documentationPath() {
  return `${productPath}#documentation`;
}

export function connectionStatus(authorized: boolean, lastSeen: string | null, now = Date.now()) {
  if (!authorized) return "disconnected";
  if (!lastSeen || !Number.isFinite(Date.parse(lastSeen))) return "unused";
  return now - Date.parse(lastSeen) < 7 * 24 * 60 * 60 * 1000 ? "recent" : "inactive";
}
