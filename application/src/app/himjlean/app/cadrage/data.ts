import type { CadrageAnswer } from "@/lib/himjlean/cadrage";
import type { requireUser } from "@/lib/himjlean/supabase";

export const answerFields = "question_id,answer,applicable,version,updated_at";
type Row = { question_id: number; answer: string | null; applicable: boolean; version: number; updated_at: string | null };
export function mapAnswer(row: Row): CadrageAnswer {
  return { questionId: row.question_id, answer: row.answer, applicable: row.applicable, version: row.version, updatedAt: row.updated_at };
}

export async function readCadrage(client: Awaited<ReturnType<typeof requireUser>>["client"], projectId: string) {
  const { data, error } = await client.from("himjlean_cadrage_answers").select(answerFields).eq("project_id", projectId);
  return error ? null : data.map(mapAnswer);
}

// Réponses proposées par les Admins, en attente de validation par le Propriétaire.
export type CadrageSuggestion = { questionId: number; authorId: string; answer: string; updatedAt: string };

export async function readSuggestions(client: Awaited<ReturnType<typeof requireUser>>["client"], projectId: string): Promise<CadrageSuggestion[]> {
  const { data } = await client.from("himjlean_cadrage_suggestions")
    .select("question_id,author_id,answer,updated_at").eq("project_id", projectId).order("updated_at", { ascending: false });
  return (data ?? []).map(row => ({ questionId: row.question_id, authorId: row.author_id, answer: row.answer, updatedAt: row.updated_at }));
}
