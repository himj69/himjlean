import { expect, test } from "@playwright/test";
import { launchPrompt } from "../../src/app/himjlean/app/cadrage/Questionnaire";

test("le prompt de lancement nomme le projet et rappelle son identifiant", () => {
  const id = "ff5dfe33-dc8b-4843-ace5-8ab3f7981055";
  const prompt = launchPrompt("test new compte projet", id);
  expect(prompt).toContain("« test new compte projet »");
  expect(prompt).toContain(id);
  expect(prompt).toContain("himjlean_start_cadrage");
});
