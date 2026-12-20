import { expect, test } from "@playwright/test";
import { cadrageProgress, questions, remainingQuestions } from "../../src/lib/himjlean/cadrage";

const answered = Array.from({ length: 11 }, (_, index) => ({ questionId: [...Array.from({ length: 9 }, (_, i) => i + 1), 16, 17][index], answer: "Réponse", applicable: true }));
test("le rappel applique le seuil strict aux questions applicables sans réponse", () => {
  expect(remainingQuestions([])).toBe(12);
  expect(remainingQuestions(answered)).toBe(1);
  expect(remainingQuestions([...answered, { questionId: 10, answer: "   ", applicable: true }])).toBe(1);
  expect(remainingQuestions([...answered, { questionId: 10, answer: null, applicable: false }])).toBe(0);
  expect(remainingQuestions([...answered, { questionId: 10, answer: "Réponse", applicable: true }])).toBe(0);
  expect(remainingQuestions([...answered, { questionId: 10, answer: null, applicable: true }])).toBe(1);
});

test("les questions suivent la grille de pertinence dans l’ordre décroissant", () => {
  expect(questions.map(({ score }) => score)).toEqual([100, 98, 95, 92, 87, 83, 78, 73, 70, 67, 60, 56, 50, 43, 34, 24, 10]);
});

test("la progression reste sur douze et compte uniquement les réponses prioritaires traitées", () => {
  expect(cadrageProgress([])).toEqual({ total: 12, completed: 0 });
  expect(cadrageProgress([
    ...answered.slice(0, 2),
    { questionId: 10, answer: null, applicable: false },
    { questionId: 11, answer: "Facultative", applicable: true },
  ])).toEqual({ total: 12, completed: 3 });
  expect(cadrageProgress([...answered, { questionId: 10, answer: "Dernière réponse", applicable: true }])).toEqual({ total: 12, completed: 12 });
  expect(cadrageProgress([...answered, { questionId: 10, answer: null, applicable: true }])).toEqual({ total: 12, completed: 11 });
});

test("les échéances calendaires retirent seulement les réponses datées et obsolètes", () => {
  const answers = [
    { questionId: 7, answer: "Objectif à trois mois", applicable: true, updatedAt: "2025-01-31T12:00:00Z" },
    { questionId: 16, answer: "Objectif à un an", applicable: true, updatedAt: "2024-02-29T12:00:00Z" },
    { questionId: 17, answer: "Objectif durable", applicable: true },
  ];
  expect(cadrageProgress([], "all")).toEqual({ total: 17, completed: 0 });
  for (const [date, completed] of [
    ["2025-02-28T11:59:59Z", 3],
    ["2025-02-28T12:00:00Z", 2],
    ["2025-04-30T12:00:00Z", 1],
  ] as const) {
    expect(cadrageProgress(answers, "all", new Date(date))).toEqual({ total: 17, completed });
  }
  const now = new Date("2025-04-30T12:00:00Z");
  expect(cadrageProgress([{ ...answers[0], updatedAt: now.toISOString() }], "all", now).completed).toBe(1);
});
