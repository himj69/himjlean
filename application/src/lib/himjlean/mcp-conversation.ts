// Codex partage une même connexion OAuth entre tous les chats, mais chaque appel d'outil porte l'identifiant
// du chat dans ses métadonnées. Il sert à mémoriser la sélection de projet par conversation.
export const conversationHeader = "x-himjlean-conversation";

const safe = /^[A-Za-z0-9_-]{1,64}$/;

export function conversationFromBody(body: unknown): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "";
  const params = (body as { params?: { _meta?: Record<string, unknown> } }).params;
  const meta = params?._meta;
  const turn = meta?.["x-codex-turn-metadata"] as { thread_id?: unknown } | undefined;
  // Codex : threadId ; OpenCode : ai.opencode/sessionID. Un client sans identifiant garde une sélection partagée.
  const candidate = meta?.threadId ?? turn?.thread_id ?? meta?.["ai.opencode/sessionID"];
  return typeof candidate === "string" && safe.test(candidate) ? candidate : "";
}
