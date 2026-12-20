export const questions = [
  { id: 1, label: "Quel problème concret votre produit cherche-t-il à résoudre ?", score: 100 },
  { id: 2, label: "Quels profils d’utilisateurs votre produit doit-il servir en priorité ?", score: 98 },
  { id: 3, label: "Quel résultat ces utilisateurs veulent-ils obtenir grâce au produit ?", score: 95 },
  { id: 4, label: "Quelles observations ou données montrent que ce problème existe ?", score: 92 },
  { id: 5, label: "En une phrase, que propose votre produit et à qui ?", score: 87 },
  { id: 6, label: "Comment les utilisateurs concernés résolvent-ils ce problème aujourd’hui ?", score: 83 },
  { id: 7, label: "Quel résultat concret voulez-vous obtenir dans les trois prochains mois ?", score: 78 },
  { id: 8, label: "À quel stade de développement ou d’usage se trouve le produit ?", score: 73 },
  { id: 16, label: "Où voyez-vous votre projet dans un an ?", score: 70 },
  { id: 9, label: "Quels obstacles freinent le plus le projet aujourd’hui ?", score: 67 },
  { id: 17, label: "Quel est l’objectif à long terme de votre application ?", score: 60 },
  { id: 10, label: "Pourquoi les utilisateurs choisiraient-ils votre produit plutôt qu’une autre solution ?", score: 56 },
  { id: 11, label: "Quelle décision de conception ou de priorisation vous freine le plus aujourd’hui ?", score: 50 },
  { id: 12, label: "Qui décide d’adopter ou d’acheter le produit ?", score: 43 },
  { id: 13, label: "Sur quoi travaillez-vous principalement en ce moment ?", score: 34 },
  { id: 14, label: "Sur quelles plateformes le produit doit-il être disponible dans les douze prochains mois ?", score: 24 },
  { id: 15, label: "Combien de temps les utilisateurs passent-ils sur le produit, si vous le savez ?", score: 10 },
];

export type CadrageAnswer = { questionId: number; answer: string | null; applicable: boolean; version: number; updatedAt?: string | null };

export function answerHorizon(questionId: number) {
  return questionId === 7 ? 3 : questionId === 16 ? 12 : 0;
}

export function isObsolete(answer: Omit<CadrageAnswer, "version">, now = new Date()) {
  const months = answerHorizon(answer.questionId);
  if (!months || !answer.applicable || !answer.answer?.trim() || !answer.updatedAt) return false;
  const deadline = new Date(answer.updatedAt);
  const day = deadline.getUTCDate();
  deadline.setUTCDate(1);
  deadline.setUTCMonth(deadline.getUTCMonth() + months);
  const endOfMonth = new Date(deadline);
  endOfMonth.setUTCMonth(endOfMonth.getUTCMonth() + 1, 0);
  deadline.setUTCDate(Math.min(day, endOfMonth.getUTCDate()));
  return now >= deadline;
}

export function remainingQuestions(answers: Omit<CadrageAnswer, "version">[]) {
  const { total, completed } = cadrageProgress(answers);
  return total - completed;
}

export function cadrageProgress(answers: Omit<CadrageAnswer, "version">[], scope: "priority" | "all" = "priority", now = new Date()) {
  const byQuestion = new Map(answers.map(answer => [answer.questionId, answer]));
  const selected = scope === "all" ? questions : questions.filter(question => question.score > 50);
  const completed = selected.filter(question => {
    const answer = byQuestion.get(question.id);
    return answer && (!answer.applicable || (answer.answer?.trim() && !isObsolete(answer, now)));
  }).length;
  return { total: selected.length, completed };
}
