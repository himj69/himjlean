import { expect, test } from "@playwright/test";
import { conversationFromBody } from "../../src/lib/himjlean/mcp-conversation";

const thread = "01a1d0bb-cd3f-79c3-9d17-57fce3d0ae9b";

test("l’identifiant de conversation vient des métadonnées de l’appel d’outil", () => {
  expect(conversationFromBody({ method: "tools/call", params: { _meta: { threadId: thread } } })).toBe(thread);
});

test("à défaut, il vient des métadonnées de tour de Codex", () => {
  const body = { method: "tools/call", params: { _meta: { "x-codex-turn-metadata": { thread_id: thread } } } };
  expect(conversationFromBody(body)).toBe(thread);
});

test("OpenCode transmet l’identifiant de sa session dans ses métadonnées", () => {
  const body = { method: "tools/call", params: { _meta: { "ai.opencode/sessionID": "ses_3f9a1c2b7d" } } };
  expect(conversationFromBody(body)).toBe("ses_3f9a1c2b7d");
});

test("sans métadonnées ou avec une valeur douteuse, la sélection reste partagée par session", () => {
  // Claude Code n'envoie qu'un identifiant d'appel d'outil, différent à chaque appel : le retenir
  // donnerait une conversation neuve à chaque fois, donc une sélection toujours vide.
  const claudeCode = {
    method: "tools/call",
    params: { _meta: { "claudecode/toolUseId": "toolu_01SfGyWGzo57SDHZX7QkVPUu", progressToken: 1 } },
  };
  expect(conversationFromBody(claudeCode)).toBe("");
  expect(conversationFromBody({ method: "tools/list" })).toBe("");
  expect(conversationFromBody({ method: "tools/call", params: { _meta: { threadId: "../x y" } } })).toBe("");
  expect(conversationFromBody({ method: "tools/call", params: { _meta: { threadId: "a".repeat(65) } } })).toBe("");
  expect(conversationFromBody(null)).toBe("");
  expect(conversationFromBody([{ method: "tools/call" }])).toBe("");
});
