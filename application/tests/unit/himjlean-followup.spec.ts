import { expect, test } from "@playwright/test";
import { followUpTitle } from "../../src/app/himjlean/app/task-preview/data";

test("le titre de suivi garde le titre d’origine tant qu’il tient dans 50 caractères", () => {
  expect(followUpTitle("Clarifier la confirmation")).toBe("Tâche de suivi : Clarifier la confirmation");
  const limit = "a".repeat(33);
  expect(followUpTitle(limit)).toBe(`Tâche de suivi : ${limit}`);
  expect(followUpTitle(limit)).toHaveLength(50);
});

test("le titre de suivi raccourcit un titre d’origine trop long", () => {
  const title = followUpTitle("b".repeat(50));
  expect(title).toBe(`Tâche de suivi : ${"b".repeat(32)}…`);
  expect(title).toHaveLength(50);
});
