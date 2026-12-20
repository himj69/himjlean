import { expect, test } from "@playwright/test";
import { canDeleteTask } from "../../src/app/himjlean/app/task-preview/data";
import { nameConfirmed } from "../../src/lib/himjlean/confirm";

test("seules les tâches en attente, en cours ou abandonnées se suppriment", () => {
  expect(canDeleteTask("waiting")).toBe(true);
  expect(canDeleteTask("doing")).toBe(true);
  expect(canDeleteTask("abandoned")).toBe(true);
  expect(canDeleteTask("dev")).toBe(false);
  expect(canDeleteTask("prod")).toBe(false);
});

test("la confirmation par le nom ignore les espaces de bordure et respecte la casse", () => {
  expect(nameConfirmed("  Projet de test ", "Projet de test")).toBe(true);
  expect(nameConfirmed("projet de test", "Projet de test")).toBe(false);
  expect(nameConfirmed("Projet", "Projet de test")).toBe(false);
  expect(nameConfirmed("", "")).toBe(false);
});
