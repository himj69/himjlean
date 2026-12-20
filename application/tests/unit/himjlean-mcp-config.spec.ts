import { expect, test } from "@playwright/test";
import { getMcpConfig } from "../../src/lib/himjlean/mcp-config";

const client = "22f64b46-a803-45d1-8170-04ea0d36ffd0";
const local = {
  NODE_ENV: "development",
  HIMJLEAN_MCP_LOCAL: "1",
  HIMJLEAN_SITE_URL: "http://localhost:3000",
  SUPABASE_URL: "http://127.0.0.1:55321",
  SUPABASE_PUBLISHABLE_KEY: "cle",
};
const hosted = {
  NODE_ENV: "production",
  HIMJLEAN_SITE_URL: "https://www.himjconception.com",
  SUPABASE_URL: "https://hhbsxmknkpsxesnwytyy.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "cle",
  HIMJLEAN_MCP_CLIENT_IDS: client,
};

test("en développement, le MCP n’existe que derrière son garde-fou et en local", () => {
  expect(getMcpConfig({ ...local, HIMJLEAN_MCP_LOCAL: undefined })).toBeNull();
  expect(getMcpConfig({ ...local, HIMJLEAN_SITE_URL: "https://www.himjconception.com" })).toBeNull();
  expect(getMcpConfig({ ...local, SUPABASE_URL: "https://ehszxcphmxhuiavzcrvq.supabase.co" })).toBeNull();
  expect(getMcpConfig(local)).toMatchObject({ local: true, resource: "http://localhost:3000/mcp" });
});

test("en hébergé, le MCP s’ouvre avec une adresse publique chiffrée et au moins un client", () => {
  expect(getMcpConfig(hosted)).toMatchObject({
    local: false,
    origin: "https://www.himjconception.com",
    resource: "https://www.himjconception.com/mcp",
    issuer: "https://hhbsxmknkpsxesnwytyy.supabase.co/auth/v1",
    metadata: "https://www.himjconception.com/.well-known/oauth-protected-resource/mcp",
  });
  // Le garde-fou de développement n’a plus d’effet une fois hébergé.
  expect(getMcpConfig({ ...hosted, HIMJLEAN_MCP_LOCAL: "1" })).not.toBeNull();
});

test("en hébergé, rien ne s’ouvre sans HTTPS, sans client déclaré ou sur une adresse locale", () => {
  expect(getMcpConfig({ ...hosted, HIMJLEAN_MCP_CLIENT_IDS: undefined })).toBeNull();
  expect(getMcpConfig({ ...hosted, HIMJLEAN_MCP_CLIENT_IDS: "pas-un-identifiant" })).toBeNull();
  expect(getMcpConfig({ ...hosted, HIMJLEAN_SITE_URL: "http://www.himjconception.com" })).toBeNull();
  expect(getMcpConfig({ ...hosted, HIMJLEAN_SITE_URL: "https://localhost" })).toBeNull();
  expect(getMcpConfig({ ...hosted, SUPABASE_URL: "http://127.0.0.1:55321" })).toBeNull();
  expect(getMcpConfig({ ...hosted, HIMJLEAN_SITE_URL: undefined })).toBeNull();
  expect(getMcpConfig({ ...hosted, SUPABASE_PUBLISHABLE_KEY: undefined })).toBeNull();
});
