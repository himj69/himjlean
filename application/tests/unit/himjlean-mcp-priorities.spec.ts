import { expect, test } from "@playwright/test";
import { labelPriorities, priorities, priorityNumber } from "../../src/lib/himjlean/priorities";

test("les cinq libellés correspondent aux chiffres 0 à 4 de la base", () => {
  expect(priorities).toEqual(["Critique", "Haute", "Moyenne", "Basse", "Indéfinie"]);
  expect(priorities.map(priorityNumber)).toEqual([0, 1, 2, 3, 4]);
});

test("les réponses remplacent le chiffre par le libellé, jusque dans une fiche de conflit", () => {
  const answer = labelPriorities({
    tasks: [{ id: "a", priority: 0 }, { id: "b", priority: 4 }],
    task: { id: "c", priority: 1, version: 3 },
  });
  expect(answer).toEqual({
    tasks: [{ id: "a", priority: "Critique" }, { id: "b", priority: "Indéfinie" }],
    task: { id: "c", priority: "Haute", version: 3 },
  });
});

test("les autres champs numériques restent intacts", () => {
  expect(labelPriorities({ score: 100, rank: 1, estimate_minutes: 30 })).toEqual({ score: 100, rank: 1, estimate_minutes: 30 });
});
