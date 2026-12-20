import { acceptedContent, inputRequired, type McpServer } from "@modelcontextprotocol/server";
import { applyChoice, choiceKey, choiceMessage, choices, choiceSchema, type Choice, type NoticeDecision, type NoticePatch, type UpdateNotice } from "./mcp-notices";

export type NoticeContext = {
  decide: (readOnly: boolean) => NoticeDecision;
  pending: () => UpdateNotice | null;
  save: (patch: NoticePatch) => Promise<void>;
};

type ToolResult = { isError?: boolean; content?: unknown[] };
type AnyCallback = (...args: unknown[]) => unknown;

const isChoice = (value: unknown): value is Choice => typeof value === "string" && value in choices;

// Ajoute l'avis de mise à jour aux outils existants, sans toucher à leur nom, leur description ni leurs schémas :
// une définition d'outil modifiée déclencherait les alertes de confiance des clients.
export function withNotices(server: McpServer, context: NoticeContext) {
  const register = server.registerTool.bind(server) as unknown as (name: string, config: unknown, callback: AnyCallback) => unknown;
  (server as unknown as { registerTool: typeof register }).registerTool = (name, config, callback) =>
    register(name, config, async (...args: unknown[]) => {
      const ctx = args.at(-1) as { mcpReq?: { inputResponses?: Record<string, unknown> } } | undefined;
      const responses = ctx?.mcpReq?.inputResponses;
      const extra: string[] = [];
      let patch: NoticePatch = {};

      if (responses && choiceKey in responses) {
        const notice = context.pending();
        const answer = acceptedContent(responses, choiceKey) as { choice?: unknown } | undefined;
        if (notice) {
          const outcome = applyChoice(isChoice(answer?.choice) ? answer.choice : null, notice);
          await context.save(outcome.patch);
          if (outcome.text) extra.push(outcome.text);
        }
      } else {
        const readOnly = (config as { annotations?: { readOnlyHint?: boolean } }).annotations?.readOnlyHint === true;
        const decision = context.decide(readOnly);
        if (decision.ask) {
          await context.save(decision.patch);
          return inputRequired({ inputRequests: { [choiceKey]: inputRequired.elicit({
            message: choiceMessage(decision.ask),
            requestedSchema: choiceSchema(decision.ask) as never,
          }) } });
        }
        patch = decision.patch;
        extra.push(...decision.written);
      }

      const result = await callback(...args) as ToolResult;
      // Un outil en échec ne porte pas d'avis : il sera repris au prochain appel réussi.
      if (result?.isError || !Array.isArray(result?.content)) return result;
      if (Object.keys(patch).length) await context.save(patch);
      if (!extra.length) return result;
      return { ...result, content: [...result.content, ...extra.map(text => ({ type: "text" as const, text }))] };
    });
}

