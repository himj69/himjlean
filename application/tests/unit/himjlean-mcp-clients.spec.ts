import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mcpClientIds } from "../../src/lib/himjlean/mcp-config";

const a = "22f64b46-a803-45d1-8170-04ea0d36ffd0";
const b = "967150ed-5cf1-4d1b-a965-460ff9ef2b4d";
const c = "d9c5de5c-d864-4e38-83f8-28ff949dfb90";

test("la liste de clients MCP autorisés se lit dans HIMJLEAN_MCP_CLIENT_IDS", () => {
  expect(mcpClientIds({ HIMJLEAN_MCP_CLIENT_IDS: `${a}, ${b} ,${c}` })).toEqual([a, b, c]);
});

test("l’ancienne variable à un seul client reste acceptée", () => {
  expect(mcpClientIds({ HIMJLEAN_MCP_CLIENT_ID: a })).toEqual([a]);
});

test("les valeurs vides ou qui ne sont pas des identifiants sont ignorées", () => {
  expect(mcpClientIds({ HIMJLEAN_MCP_CLIENT_IDS: `${a},,pas-un-uuid, ` })).toEqual([a]);
  expect(mcpClientIds({})).toEqual([]);
});

test(".env.example documente les variables du MCP local", () => {
  const example = readFileSync(`${__dirname}/../../.env.example`, "utf8");
  expect(example).toMatch(/^HIMJLEAN_MCP_LOCAL=$/m);
  expect(example).toMatch(/^HIMJLEAN_MCP_CLIENT_IDS=$/m);
});
