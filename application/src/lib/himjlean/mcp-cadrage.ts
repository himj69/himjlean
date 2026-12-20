import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { cadrageProgress, isObsolete, type CadrageAnswer } from "./cadrage";
import {
  batchSize, interviewProtocol, needsAnswer, nextBatch, questionIdsForNumbers, rankedQuestions, type Interview,
} from "./cadrage-interview";
import { createToolKit, ok, toolError } from "./mcp-tools";
import { projectPath } from "./paths";

type Row = { question_id: number; answer: string | null; applicable: boolean; version: number; updated_at: string | null };
type Suggestion = { question_id: number; author: string | null; answer: string; updated_at: string };
type Config = { origin: string };

const modes = ["continue", "restart", "selection"] as const;
const interviewInput = z.strictObject({
  mode: z.enum(modes).optional(),
  question_numbers: z.array(z.number().int().min(1)).min(1).optional(),
  last_question_id: z.number().int().min(1).optional(),
});

function toAnswer(row: Row): CadrageAnswer {
  return { questionId: row.question_id, answer: row.answer, applicable: row.applicable, version: row.version, updatedAt: row.updated_at };
}

function progress(answers: CadrageAnswer[]) {
  const priority = cadrageProgress(answers, "priority");
  const all = cadrageProgress(answers, "all");
  return { priority_answered: priority.completed, priority_total: priority.total, answered: all.completed, total: all.total };
}

function toInterview(input: z.infer<typeof interviewInput> | undefined): Interview {
  const mode = input?.mode ?? "continue";
  return {
    mode,
    questionIds: input?.question_numbers ? questionIdsForNumbers(input.question_numbers) : undefined,
    after: input?.last_question_id,
  };
}

export function registerCadrageTools(server: McpServer, client: SupabaseClient, config: Config) {
  const { call, refusal, run, rememberedProject } = createToolKit(client);

  const load = async (projectId?: string) => {
    const result = await call("himjlean_mcp_cadrage_answers", { requested_project_id: projectId ?? null });
    if (result.failure) return { failure: result.failure };
    if (result.data.error) return { failure: await refusal(result.data) };
    const data = result.data as { project_id: string; organisation_id: string; my_role: string; answers: Row[]; suggestions: Suggestion[] };
    return {
      answers: data.answers.map(toAnswer),
      suggestions: data.suggestions,
      role: data.my_role,
      project: data.project_id,
      url: new URL(`${projectPath(data.organisation_id, data.project_id)}/parametres?cadrage=ouvert`, config.origin).href,
    };
  };

  const batchResult = (answers: CadrageAnswer[], interview: Interview) => {
    const batch = nextBatch(answers, interview);
    return batch.questions.length
      ? { batch: batch.questions, remaining_after_batch: batch.remaining, complete: false }
      : { batch: [], remaining_after_batch: 0, complete: true };
  };

  server.registerTool("himjlean_start_cadrage", {
    description: `Lancer l’entretien de cadrage stratégique du projet mémorisé. Renvoie le protocole d’entretien à suivre et le premier groupe de ${batchSize} questions. Mode continue par défaut (questions sans réponse valable), restart pour tout reprendre, selection avec les numéros affichés.`,
    inputSchema: z.strictObject({
      mode: z.enum(modes).optional(),
      question_numbers: z.array(z.number().int().min(1)).min(1).optional(),
      project_id: z.uuid().optional(),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ mode, question_numbers, project_id }) => {
    if (mode === "selection" && !question_numbers) {
      return toolError("invalid_value", "Une sélection demande au moins un numéro de question, par exemple [1, 3, 6].");
    }
    const state = await load(project_id);
    if (state.failure) return state.failure;
    const interview = toInterview({ mode, question_numbers });
    return ok({
      project_id: state.project, project_url: state.url, mode: interview.mode,
      progress: progress(state.answers), protocol: interviewProtocol,
      ...batchResult(state.answers, interview),
    });
  });

  server.registerTool("himjlean_get_cadrage", {
    description: "Lire tout le cadrage stratégique du projet : chaque question avec sa pertinence, sa réponse, sa date, son état et les suggestions d’Admin en attente, plus la progression et votre rôle.",
    inputSchema: z.strictObject({ project_id: z.uuid().optional() }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ project_id }) => {
    const state = await load(project_id);
    if (state.failure) return state.failure;
    const byQuestion = new Map(state.answers.map(answer => [answer.questionId, answer]));
    return ok({
      project_id: state.project, project_url: state.url, my_role: state.role, progress: progress(state.answers),
      questions: rankedQuestions().map(question => {
        const answer = byQuestion.get(question.id);
        return {
          id: question.id, rank: question.rank, label: question.label, score: question.score,
          answer: answer?.answer ?? null, applicable: answer?.applicable ?? true,
          version: answer?.version ?? 0, updated_at: answer?.updatedAt ?? null,
          obsolete: answer ? isObsolete(answer) : false, to_answer: needsAnswer(answer),
          suggestions: state.suggestions
            .filter(suggestion => suggestion.question_id === question.id)
            .map(({ author, answer: proposed, updated_at }) => ({ author, answer: proposed, updated_at })),
        };
      }),
    });
  });

  server.registerTool("himjlean_save_cadrage_answers", {
    description: `Enregistrer jusqu’à ${batchSize} réponses de cadrage, chacune avec la version lue (0 pour une première réponse). Une question passée est simplement omise. Pour un Admin, chaque réponse devient une suggestion (status suggested) que le Propriétaire applique ou refuse : le dire à la personne. Transmettre interview pour recevoir le groupe suivant. Quand la réponse contient in_project, nommer ce projet à la personne : une autre session peut avoir changé la sélection.`,
    inputSchema: z.strictObject({
      answers: z.array(z.strictObject({
        question_id: z.number().int().min(1),
        answer: z.string().trim().min(1).max(300),
        version: z.number().int().min(0),
      })).min(1).max(batchSize),
      interview: interviewInput.optional(),
      project_id: z.uuid().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ answers, interview, project_id }) => {
    const saved = await call("himjlean_mcp_save_cadrage_answers", { entries: answers, requested_project_id: project_id ?? null });
    if (saved.failure) return saved.failure;
    if (saved.data.error) return refusal(saved.data);
    const state = await load(project_id);
    if (state.failure) return state.failure;
    const remembered = project_id ? null : await rememberedProject();
    return ok({
      project_id: state.project, project_url: state.url, results: saved.data.results,
      progress: progress(state.answers),
      ...(remembered ? { in_project: remembered } : {}),
      ...(interview ? batchResult(state.answers, toInterview(interview)) : {}),
    });
  });

  server.registerTool("himjlean_review_cadrage_suggestion", {
    description: "Appliquer ou refuser la suggestion d’un Admin sur une question de cadrage (Propriétaire seulement). L’auteur se désigne par son adresse e-mail, lue dans himjlean_get_cadrage. Appliquer remplace la réponse actuelle.",
    inputSchema: z.strictObject({
      question_id: z.number().int().min(1),
      author: z.string().trim().min(1).max(320),
      decision: z.enum(["apply", "refuse"]),
      project_id: z.uuid().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async ({ question_id, author, decision, project_id }) => run("himjlean_mcp_review_cadrage_suggestion", {
    question: question_id, author, decision, requested_project_id: project_id ?? null,
  }));
}
