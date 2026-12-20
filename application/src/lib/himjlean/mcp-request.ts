import { conversationFromBody } from "./mcp-conversation";

// Ce que le serveur retient d'une requête MCP pour le suivi des versions.
export type McpRequestInfo = {
  toolCall: boolean;
  conversation: string;
  // Un client de la révision 2026-07-28 déclare ses capacités à chaque appel. Un client 2025 les déclare
  // à l'initialisation seulement, que ce serveur sans état ne garde pas : il reçoit l'avis écrit.
  canElicit: boolean;
  protocol: string | null;
};

const protocolPattern = /^[A-Za-z0-9._-]{1,32}$/;

export function requestInfo(body: unknown, headers: Headers): McpRequestInfo {
  const message = body && typeof body === "object" && !Array.isArray(body)
    ? body as { method?: unknown; params?: { _meta?: Record<string, unknown> } }
    : {};
  const meta = message.params?._meta;
  const capabilities = meta?.["io.modelcontextprotocol/clientCapabilities"] as { elicitation?: unknown } | undefined;
  const elicitation = capabilities?.elicitation;
  // Un objet vide vaut le mode formulaire ; un client qui ne déclare que le mode URL ne peut pas afficher le choix.
  const canElicit = Boolean(elicitation && typeof elicitation === "object"
    && (Object.keys(elicitation).length === 0 || "form" in elicitation));
  const protocol = meta?.["io.modelcontextprotocol/protocolVersion"] ?? headers.get("mcp-protocol-version");
  return {
    toolCall: message.method === "tools/call",
    conversation: conversationFromBody(body),
    canElicit,
    protocol: typeof protocol === "string" && protocolPattern.test(protocol) ? protocol : null,
  };
}

