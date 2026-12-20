import { expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createToolKit, describeRefusal } from "../../src/lib/himjlean/mcp-tools";

// Codes renvoyés par les fonctions SQL du MCP (supabase/migrations/*himjlean_mcp*).
const databaseCodes = [
  "not_found", "bad_cursor", "conflict", "confirmation_required", "locked",
  "invalid_source", "invalid_field", "invalid_value", "invalid_status", "no_changes",
  "forbidden_role", "unknown_member", "invalid_email", "invalid_role", "already_member",
  "member_limit", "pending_limit", "rate_limit", "hourly_limit", "shared_quota", "invitation_unavailable",
];

const fakeClient = (response: { data: unknown; error: { code: string } | null }) =>
  ({ rpc: async () => response }) as unknown as SupabaseClient;
const errorCode = (result: { content?: { text: string }[] }) => JSON.parse(result.content?.[0]?.text ?? "{}").code;

test("chaque refus de la base indique à l’agent quoi faire", () => {
  const fallback = describeRefusal("code_inconnu");
  for (const code of databaseCodes) expect(describeRefusal(code), code).not.toBe(fallback);
});

test("un passage en dev ou en prod sans accord renvoie vers la personne", () => {
  expect(describeRefusal("confirmation_required")).toContain("confirmed_by_human");
});

test("un refus de rôle des déclencheurs devient forbidden_role", async () => {
  const { run } = createToolKit(fakeClient({ data: null, error: { code: "HJ403" } }));
  const result = await run("himjlean_mcp_delete_task", {});
  expect(errorCode(result as never)).toBe("forbidden_role");
  expect(describeRefusal("forbidden_role")).toContain("Votre rôle ne permet pas cette action.");
});

test("le refus forbidden des fonctions d’équipe devient forbidden_role", async () => {
  const { run } = createToolKit(fakeClient({ data: { error: "forbidden" }, error: null }));
  expect(errorCode(await run("himjlean_mcp_invite_member", {}) as never)).toBe("forbidden_role");
});

test("une autre erreur SQL reste une indisponibilité", async () => {
  const { run } = createToolKit(fakeClient({ data: null, error: { code: "57014" } }));
  expect(errorCode(await run("himjlean_mcp_list_tasks", {}) as never)).toBe("unavailable");
});
