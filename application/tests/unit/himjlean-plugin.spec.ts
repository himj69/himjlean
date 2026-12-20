import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { journal } from "../../src/lib/himjlean/mcp-versions";

const read = (path: string) => JSON.parse(readFileSync(`${__dirname}/../../../${path}`, "utf8"));

// Le plugin porte sa version à cinq endroits ; le serveur compare l'en-tête au journal.
// Une version oubliée quelque part ferait croire au serveur qu'un plugin à jour est en retard.
test("la version du plugin est la même partout et suit le journal du serveur", () => {
  const latest = journal.releases.at(-1)?.version;
  expect(latest).toBe(journal.recommended);
  const versions = [
    read("plugins/himjlean/.codex-plugin/plugin.json").version,
    read("plugins/himjlean/.claude-plugin/plugin.json").version,
    read(".claude-plugin/marketplace.json").plugins[0].version,
    read("plugins/himjlean/.mcp.json").mcpServers.himjlean.headers["X-Himjlean-Plugin-Version"],
    read("plugins/himjlean/.codex-mcp.json").mcpServers.himjlean.http_headers["X-Himjlean-Plugin-Version"],
    read("opencode/opencode.json").mcp.servers.himjlean.headers["X-Himjlean-Plugin-Version"],
  ];
  expect(new Set(versions)).toEqual(new Set([latest]));
  expect(readFileSync(`${__dirname}/../../../CHANGELOG.md`, "utf8")).toContain(`## ${latest} `);
});

test("chaque client garde son port de retour figé", () => {
  expect(read("plugins/himjlean/.codex-mcp.json").mcpServers.himjlean.oauth.callback_port).toBe(3116);
  expect(read("plugins/himjlean/.mcp.json").mcpServers.himjlean.oauth.callbackPort).toBe(3117);
  expect(read("opencode/opencode.json").mcp.servers.himjlean.oauth.callback_port).toBe(3118);
});

