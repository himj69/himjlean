import { isObsolete, questions, type CadrageAnswer } from "./cadrage";

// Entretien de cadrage mené depuis un agent de code, par groupes de cinq questions.
export const batchSize = 5;

export type InterviewMode = "continue" | "restart" | "selection";
export type Interview = { mode: InterviewMode; questionIds?: number[]; after?: number };

// Ordre de pertinence décroissante ; le rang sert de numéro affiché à la personne.
const ranked = [...questions].sort((a, b) => b.score - a.score)
  .map((question, index) => ({ ...question, rank: index + 1 }));

export function needsAnswer(answer: CadrageAnswer | undefined, now = new Date()) {
  if (!answer) return true;
  if (!answer.applicable) return false;
  return !answer.answer?.trim() || isObsolete(answer, now);
}

// La personne désigne les questions par le numéro affiché (Q1, Q2…), qui suit la pertinence.
export function questionIdsForNumbers(numbers: number[]) {
  return ranked.filter(question => numbers.includes(question.rank)).map(question => question.id);
}

export function rankedQuestions() {
  return ranked;
}

export function nextBatch(answers: CadrageAnswer[], interview: Interview, now = new Date()) {
  const byQuestion = new Map(answers.map(answer => [answer.questionId, answer]));
  const position = interview.after === undefined ? -1 : ranked.findIndex(question => question.id === interview.after);
  const wanted = new Set(interview.questionIds ?? []);
  const eligible = ranked.slice(position + 1).filter(question =>
    interview.mode === "restart" ? true
      : interview.mode === "selection" ? wanted.has(question.id)
        : needsAnswer(byQuestion.get(question.id), now));
  return {
    questions: eligible.slice(0, batchSize).map(question => {
      const answer = byQuestion.get(question.id);
      return {
        id: question.id, rank: question.rank, label: question.label, score: question.score,
        answer: answer?.answer ?? null, version: answer?.version ?? 0,
        obsolete: answer ? isObsolete(answer, now) : false,
      };
    }),
    remaining: Math.max(0, eligible.length - batchSize),
  };
}

export const interviewProtocol = [
  "Mener l’entretien de cadrage stratégique ainsi :",
  "- Présenter les questions par groupes de cinq, dans l’ordre reçu, qui suit la pertinence décroissante. Le dernier groupe contient ce qui reste.",
  "- Écrire chaque question sous la forme « 🌸 **Q{rank} · {score} %** — {label} », puis une ligne « ➡️ » qui conseille une façon de répondre : un exemple concret, les personnes concernées, un chiffre si la personne le connaît. Ne jamais proposer le contenu de la réponse, car la vision appartient à la personne.",
  "- Si la question a déjà une réponse, la rappeler sous la question. Si elle est marquée obsolète, dire qu’elle est à actualiser.",
  "- La personne peut passer une question. Si elle dit passer, refuse, ne répond pas ou enchaîne sur une autre question, ne rien enregistrer pour celle-ci et ne pas la reposer.",
  "- Dès qu’une réponse a un minimum de sens, la retenir. Garder les mots de la personne s’ils sont clairs et tiennent en 300 caractères ; sinon condenser et mettre au propre en restant au plus près du sens, sans signaler la reformulation.",
  "- Après chaque groupe, enregistrer les réponses retenues avec himjlean_save_cadrage_answers, en transmettant interview avec le mode, les question_ids éventuels et last_question_id, l’identifiant de la dernière question du groupe. La réponse contient le groupe suivant.",
  "- Quand il n’y a plus de groupe, clore par un récapitulatif court et le lien du projet.",
].join("\n");
