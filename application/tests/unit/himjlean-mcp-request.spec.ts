import { expect, test } from "@playwright/test";
import { requestInfo } from "../../src/lib/himjlean/mcp-request";

const call = (meta: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "x", _meta: meta } });

test("un client 2025 sans capacités par appel reçoit l’avis écrit", () => {
  const info = requestInfo(call({ threadId: "chat-1" }), new Headers({ "mcp-protocol-version": "2025-11-25" }));
  expect(info).toEqual({ toolCall: true, conversation: "chat-1", canElicit: false, protocol: "2025-11-25" });
});

test("un client 2026 qui déclare l’élicitation en formulaire peut recevoir la fenêtre", () => {
  const caps = (elicitation: unknown) => requestInfo(call({ "io.modelcontextprotocol/clientCapabilities": { elicitation }, "io.modelcontextprotocol/protocolVersion": "2026-07-28" }), new Headers());
  expect(caps({})).toMatchObject({ canElicit: true, protocol: "2026-07-28" });
  expect(caps({ form: {} }).canElicit).toBe(true);
  expect(caps({ url: {} }).canElicit).toBe(false);
});

test("une requête qui n’est pas un appel d’outil n’est pas comptée", () => {
  expect(requestInfo({ method: "tools/list" }, new Headers()).toolCall).toBe(false);
  expect(requestInfo([{ method: "tools/call" }], new Headers()).toolCall).toBe(false);
  expect(requestInfo(null, new Headers({ "mcp-protocol-version": "<script>" })).protocol).toBeNull();
});

