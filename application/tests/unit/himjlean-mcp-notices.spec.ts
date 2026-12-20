import { expect, test } from "@playwright/test";
import { applyChoice, choiceSchema, decideNotices, type NoticeInput, type NoticeState } from "../../src/lib/himjlean/mcp-notices";
import { compareVersions, isOutdated, parseVersion, type VersionJournal } from "../../src/lib/himjlean/mcp-versions";
import { withNotices } from "../../src/lib/himjlean/mcp-notice-tools";
import type { McpServer } from "@modelcontextprotocol/server";

const journal: VersionJournal = {
  recommended: "0.3.0",
  minimum: "0.1.0",
  releases: [
    { version: "0.1.0", date: "2026-11-15", touches: ["skill", "declaration"], summary: "Première version" },
    { version: "0.2.0", date: "2026-12-01", touches: ["skill"], summary: "Descriptions de tâches" },
    { version: "0.3.0", date: "2026-12-10", touches: ["declaration"], summary: "Nouvel en-tête" },
  ],
  serverChanges: [{ id: "a", date: "2026-11-15", summary: "outils V0" }],
};

const base: NoticeState = {
  plugin_version: "0.2.0", call_count: 1, notice_version: null, notice_status: null,
  notice_shown: 0, notice_next_call: 0, notice_key: null, tools_seen: "a",
};

const decide = (state: Partial<NoticeState>, input: Partial<NoticeInput> = {}) => decideNotices({
  state: { ...base, ...state }, kind: "codex", canElicit: false, readOnly: true, conversationKey: "chat-1", journal, ...input,
});

// Rejoue les appels d'un client sans fenêtre, en appliquant chaque décision comme le ferait la base.
function replay(calls: number, state: Partial<NoticeState> = {}) {
  let current: NoticeState = { ...base, ...state, call_count: 0 };
  const shownAt: number[] = [];
  for (let call = 1; call <= calls; call += 1) {
    current = { ...current, call_count: call };
    const decision = decideNotices({ state: current, kind: "codex", canElicit: false, readOnly: true, conversationKey: "chat-1", journal });
    if (decision.written.some(text => text.includes("version 0.3.0"))) shownAt.push(call);
    current = { ...current, ...decision.patch };
  }
  return shownAt;
}

test("les versions se lisent sur trois chiffres et une valeur mal formée vaut « inconnue »", () => {
  expect(parseVersion(" 1.2.3 ")).toBe("1.2.3");
  expect(parseVersion("1.2")).toBeNull();
  expect(parseVersion(undefined)).toBeNull();
  expect(compareVersions("0.10.0", "0.9.9")).toBe(1);
  expect(isOutdated(null, journal)).toBe(false);
  expect(isOutdated("0.2.0", journal)).toBe(true);
  expect(isOutdated("0.3.0", journal)).toBe(false);
});

test("une version inconnue ne reçoit aucun avis ciblé", () => {
  const decision = decide({ plugin_version: null });
  expect(decision.ask).toBeNull();
  expect(decision.written).toEqual([]);
});

test("un client à jour ne reçoit rien", () => {
  expect(decide({ plugin_version: "0.3.0" })).toEqual({ ask: null, written: [], patch: {} });
});

test("une correction du serveur seul ne déclenche aucun avis", () => {
  const serverOnly: VersionJournal = { ...journal, recommended: "0.2.1", releases: [...journal.releases.slice(0, 2), { version: "0.2.1", date: "2026-12-02", touches: [], summary: "Correction" }] };
  expect(decide({}, { journal: serverOnly }).written).toEqual([]);
});

test("l’avis écrit donne les versions, les nouveautés et la commande du client", () => {
  const decision = decide({});
  expect(decision.written).toHaveLength(1);
  expect(decision.written[0]).toContain("version 0.3.0");
  expect(decision.written[0]).toContain("installée : 0.2.0");
  expect(decision.written[0]).toContain("0.3.0 : Nouvel en-tête");
  expect(decision.written[0]).toContain("codex plugin marketplace upgrade himjlean");
  expect(decision.patch).toMatchObject({ notice_version: "0.3.0", notice_shown: 1, notice_next_call: 11 });
});

test("sans fenêtre, l’avis écrit revient au 10e et au 20e appel, puis se tait", () => {
  expect(replay(40)).toEqual([1, 11, 21]);
});

test("« ne plus me le rappeler » vaut pour cette version seulement", () => {
  expect(decide({ notice_version: "0.3.0", notice_status: "dismissed", call_count: 50 }).written).toEqual([]);
  const next: VersionJournal = { ...journal, recommended: "0.4.0", releases: [...journal.releases, { version: "0.4.0", date: "2027-01-01", touches: ["skill"], summary: "Suggestions" }] };
  const decision = decide({ notice_version: "0.3.0", notice_status: "dismissed", notice_shown: 3, call_count: 50 }, { journal: next });
  expect(decision.written).toHaveLength(1);
  expect(decision.patch).toMatchObject({ notice_version: "0.4.0", notice_status: "pending", notice_shown: 1 });
});

test("la fenêtre s’ouvre sur un outil de lecture, jamais au milieu d’une écriture", () => {
  const read = decide({}, { canElicit: true });
  expect(read.ask?.latest).toBe("0.3.0");
  expect(read.written).toEqual([]);
  const write = decide({}, { canElicit: true, readOnly: false });
  expect(write.ask).toBeNull();
  expect(write.written).toEqual([]);
  // Seule la remise à zéro pour la nouvelle version est enregistrée : aucun affichage n'est compté.
  expect(write.patch.notice_shown).toBe(0);
  expect(write.patch.notice_next_call).toBe(0);
});

test("les trois choix de la fenêtre", () => {
  const notice = decide({}, { canElicit: true }).ask!;
  expect(choiceSchema(notice).properties.choice.oneOf.map(option => option.const)).toEqual(["now", "later", "dismiss"]);
  expect(applyChoice("dismiss", notice).patch).toEqual({ notice_status: "dismissed" });
  expect(applyChoice("now", notice).text).toContain("codex plugin marketplace upgrade himjlean");
  expect(applyChoice("later", notice)).toEqual({ patch: {}, text: null });
  expect(applyChoice(null, notice)).toEqual({ patch: {}, text: null });
  // « Plus tard » : la question revient au bout de 10 appels.
  expect(decide({ notice_version: "0.3.0", notice_status: "pending", notice_shown: 1, notice_next_call: 11, call_count: 5 }, { canElicit: true }).ask).toBeNull();
  expect(decide({ notice_version: "0.3.0", notice_status: "pending", notice_shown: 1, notice_next_call: 11, call_count: 11 }, { canElicit: true }).ask).not.toBeNull();
});

test("une rupture revient une fois par conversation et ne se refuse pas", () => {
  const breaking: VersionJournal = { ...journal, minimum: "0.3.0", releases: journal.releases.map(release => release.version === "0.3.0" ? { ...release, breakingUntil: "2027-03-10" } : release) };
  const first = decide({ notice_shown: 3, call_count: 99 }, { journal: breaking });
  expect(first.written[0]).toContain("ne sera plus acceptée après le 10 mars 2027");
  expect(first.patch.notice_key).toBe("chat-1");
  expect(decide({ notice_version: "0.3.0", notice_status: "pending", notice_key: "chat-1" }, { journal: breaking }).written).toEqual([]);
  expect(decide({ notice_version: "0.3.0", notice_status: "dismissed", notice_key: "chat-1" }, { journal: breaking, conversationKey: "chat-2" }).written).toHaveLength(1);
  const ask = decide({}, { journal: breaking, canElicit: true }).ask!;
  expect(choiceSchema(ask).properties.choice.oneOf.map(option => option.const)).toEqual(["now", "later"]);
  expect(applyChoice("dismiss", ask).patch).toEqual({});
});

test("les nouveaux outils s’annoncent une seule fois, et jamais à un client neuf", () => {
  const more: VersionJournal = { ...journal, serverChanges: [...journal.serverChanges, { id: "b", date: "2026-12-05", summary: "regroupement des doublons" }] };
  const upToDate = { plugin_version: "0.3.0" };
  const first = decide({ ...upToDate, tools_seen: "a" }, { journal: more });
  expect(first.written).toEqual([expect.stringContaining("regroupement des doublons")]);
  expect(first.patch).toEqual({ tools_seen: "b" });
  expect(decide({ ...upToDate, tools_seen: "b" }, { journal: more }).written).toEqual([]);
  const fresh = decide({ ...upToDate, tools_seen: null }, { journal: more });
  expect(fresh.written).toEqual([]);
  expect(fresh.patch).toEqual({ tools_seen: "b" });
});

test("l’avis s’ajoute aux outils sans changer leur nom ni leur définition", async () => {
  const registered: { name: string; config: unknown; callback: (...args: unknown[]) => Promise<unknown> }[] = [];
  const server = { registerTool: (name: string, config: unknown, callback: (...args: unknown[]) => Promise<unknown>) => registered.push({ name, config, callback }) };
  const saved: unknown[] = [];
  withNotices(server as unknown as McpServer, {
    decide: () => ({ ask: null, written: ["Avis himjlean pour la personne : test"], patch: { notice_shown: 1 } }),
    pending: () => null,
    save: async patch => { saved.push(patch); },
  });
  const config = { description: "Lire", annotations: { readOnlyHint: true } };
  (server as unknown as McpServer).registerTool("himjlean_get_project", config as never, (async () => ({ content: [{ type: "text", text: "{}" }] })) as never);
  expect(registered[0].name).toBe("himjlean_get_project");
  expect(registered[0].config).toBe(config);
  const result = await registered[0].callback({}, {}) as { content: { text: string }[]; structuredContent?: unknown };
  expect(result.content.map(item => item.text)).toEqual(["{}", "Avis himjlean pour la personne : test"]);
  expect(result.structuredContent).toBeUndefined();
  expect(saved).toEqual([{ notice_shown: 1 }]);
});

