import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { documentationGroups, documentationSections } from "@/lib/himjlean/documentation";

// Fichiers qui déclarent les outils du serveur MCP.
const servers = [
  "src/lib/himjlean/mcp-tools.ts",
  "src/lib/himjlean/mcp-cadrage.ts",
  "src/lib/himjlean/mcp-team.ts",
  "src/app/mcp/route.ts",
];

function registeredTools() {
  return servers.flatMap(file =>
    [...readFileSync(`${__dirname}/../../${file}`, "utf8").matchAll(/registerTool\("([a-z_]+)"/g)].map(found => found[1]));
}

const documentedTools = documentationSections.flatMap(section => section.tools ?? []);

// Un outil ajouté au serveur sans sa ligne de documentation resterait invisible pour la personne.
test("chaque outil du serveur MCP est documenté une seule fois", () => {
  const names = documentedTools.map(tool => tool.name);
  expect(new Set(names).size).toBe(names.length);
  expect(names.sort()).toEqual(registeredTools().sort());
});

test("chaque rubrique a une ancre unique et figure dans un seul groupe", () => {
  const ids = documentationSections.map(section => section.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  const listed = documentationGroups.flatMap(group => group.items.map(item => item.id));
  expect(listed.sort()).toEqual([...ids].sort());
  expect(documentationSections[0].id).toBe("installation");
});

test("chaque rubrique apporte un contenu, et les écritures d’équipe demandent un accord", () => {
  for (const section of documentationSections.slice(1)) {
    const content = section.tools ?? section.rights ?? section.problems ?? (section.updates ? [true] : []);
    expect(content.length, section.id).toBeGreaterThan(0);
    expect(section.intro.length, section.id).toBeGreaterThan(0);
  }
  const team = documentedTools.filter(tool => tool.role === "owner");
  expect(team.length).toBeGreaterThan(0);
  for (const tool of team) expect(tool.consent, tool.name).toBe(true);
});
