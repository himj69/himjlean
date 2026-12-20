import { expect, test } from "@playwright/test";
import type { CadrageAnswer } from "../../src/lib/himjlean/cadrage";
import { interviewProtocol, nextBatch, questionIdsForNumbers } from "../../src/lib/himjlean/cadrage-interview";

const now = new Date("2026-11-14T12:00:00Z");
const answered = (questionId: number, extra: Partial<CadrageAnswer> = {}): CadrageAnswer =>
  ({ questionId, answer: "Réponse", applicable: true, version: 1, updatedAt: "2026-11-01T00:00:00Z", ...extra });

test("la reprise ne propose que les questions sans réponse valable, par pertinence décroissante", () => {
  const answers = [answered(1), answered(2), answered(3, { applicable: false, answer: null })];
  const batch = nextBatch(answers, { mode: "continue" }, now);
  expect(batch.questions.map(question => question.id)).toEqual([4, 5, 6, 7, 8]);
});

test("une réponse périmée redevient à traiter", () => {
  const answers = [1, 2, 3, 4, 5, 6].map(id => answered(id)).concat(answered(7, { updatedAt: "2026-01-01T00:00:00Z" }));
  const first = nextBatch(answers, { mode: "continue" }, now).questions[0];
  expect(first.id).toBe(7);
  expect(first.obsolete).toBe(true);
});

test("un entretien complet avance par cinq et finit sur le reste", () => {
  const sizes: number[] = [];
  let batch = nextBatch([], { mode: "restart" }, now);
  while (batch.questions.length) {
    sizes.push(batch.questions.length);
    batch = nextBatch([], { mode: "restart", after: batch.questions.at(-1)!.id }, now);
  }
  expect(sizes).toEqual([5, 5, 5, 2]);
});

test("une question passée n’est pas reposée dans le groupe suivant", () => {
  const first = nextBatch([], { mode: "continue" }, now);
  const saved = first.questions.filter(question => question.id !== 3).map(question => answered(question.id));
  const second = nextBatch(saved, { mode: "continue", after: first.questions.at(-1)!.id }, now);
  expect(second.questions.map(question => question.id)).not.toContain(3);
  expect(second.questions[0].id).toBe(6);
});

test("une sélection suit la pertinence quel que soit l’ordre demandé", () => {
  const batch = nextBatch([answered(9)], { mode: "selection", questionIds: [15, 9, 1] }, now);
  expect(batch.questions.map(question => question.id)).toEqual([1, 9, 15]);
});

test("les numéros affichés désignent les questions dans l’ordre de pertinence", () => {
  expect(questionIdsForNumbers([9, 1])).toEqual([1, 16]);
});

test("le protocole impose la signature 🌸 et les groupes de cinq", () => {
  expect(interviewProtocol).toContain("🌸");
  expect(interviewProtocol).toContain("cinq");
});
