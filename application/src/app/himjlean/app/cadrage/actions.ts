"use server";

import { revalidatePath } from "next/cache";
import { questions, type CadrageAnswer } from "@/lib/himjlean/cadrage";
import { isId, projectPath } from "@/lib/himjlean/paths";
import { roleRefusal } from "@/lib/himjlean/roles";
import { requireUser } from "@/lib/himjlean/supabase";
import { answerFields, mapAnswer } from "./data";

const failure = { error: "Impossible d’enregistrer cette réponse. Réessayez." };

function refresh(orgId: string, projectId: string) {
  const path = projectPath(orgId, projectId);
  revalidatePath(path);
  revalidatePath(`${path}/parametres`);
}

export async function saveCadrage(orgId: string, projectId: string, input: CadrageAnswer): Promise<{ saved?: CadrageAnswer; latest?: CadrageAnswer; error?: string }> {
  if (!isId(orgId) || !isId(projectId) || !questions.some(question => question.id === input.questionId)
    || typeof input.applicable !== "boolean" || !Number.isSafeInteger(input.version) || input.version < 0
    || (input.answer !== null && typeof input.answer !== "string")) return failure;
  const answer = input.answer?.trim() || null;
  if (answer && answer.length > 300) return { error: "La réponse est limitée à 300 caractères." };
  const { client } = await requireUser();
  const { data: project } = await client.from("himjlean_projects").select("id")
    .eq("organisation_id", orgId).eq("id", projectId).maybeSingle();
  if (!project) return failure;

  const table = client.from("himjlean_cadrage_answers");
  const values = { answer, applicable: input.applicable };
  const change = input.version === 0
    ? table.insert({ ...values, project_id: projectId, question_id: input.questionId })
    : table.update(values).eq("project_id", projectId).eq("question_id", input.questionId).eq("version", input.version);
  const { data, error } = await change.select(answerFields).maybeSingle();
  if (data) {
    refresh(orgId, projectId);
    return { saved: mapAnswer(data) };
  }
  if (error?.code === "42501" || error?.code === "HJ403") return { error: roleRefusal };
  if (!error || error.code === "23505") {
    const { data: latest } = await table.select(answerFields).eq("project_id", projectId).eq("question_id", input.questionId).maybeSingle();
    if (latest) return { latest: mapAnswer(latest), error: "Cette réponse a changé dans un autre onglet." };
  }
  return failure;
}

// Un Admin a au plus une suggestion par question, qu'il remplace en proposant à nouveau.
export async function saveSuggestion(orgId: string, projectId: string, questionId: number, input: string): Promise<{ error?: string }> {
  if (!isId(orgId) || !isId(projectId) || !questions.some(question => question.id === questionId)) return failure;
  const answer = input.trim();
  if (!answer) return { error: "Saisissez une réponse à proposer." };
  if (answer.length > 300) return { error: "La réponse est limitée à 300 caractères." };
  const { client, user } = await requireUser();
  const table = client.from("himjlean_cadrage_suggestions");
  const updated = await table.update({ answer }).eq("project_id", projectId).eq("question_id", questionId)
    .eq("author_id", user.id).select("question_id").maybeSingle();
  const { error } = updated.data ? updated : await table.insert({ project_id: projectId, question_id: questionId, answer });
  if (error) return { error: error.code === "42501" ? roleRefusal : failure.error };
  refresh(orgId, projectId);
  return {};
}

// Refus par le Propriétaire, ou retrait par son auteur.
export async function removeSuggestion(orgId: string, projectId: string, questionId: number, authorId: string): Promise<{ error?: string }> {
  if (!isId(orgId) || !isId(projectId) || !isId(authorId)) return failure;
  const { client } = await requireUser();
  const { error } = await client.from("himjlean_cadrage_suggestions").delete()
    .eq("project_id", projectId).eq("question_id", questionId).eq("author_id", authorId);
  if (error) return failure;
  refresh(orgId, projectId);
  return {};
}

export async function applySuggestion(orgId: string, projectId: string, questionId: number, authorId: string): Promise<{ saved?: CadrageAnswer; error?: string }> {
  if (!isId(orgId) || !isId(projectId) || !isId(authorId)) return failure;
  const { client } = await requireUser();
  const { data, error } = await client.rpc("himjlean_apply_cadrage_suggestion", { project: projectId, question: questionId, author: authorId });
  if (error || data?.error) return { error: data?.error === "forbidden" ? roleRefusal : failure.error };
  refresh(orgId, projectId);
  return { saved: mapAnswer(data) };
}
