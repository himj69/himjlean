import "server-only";
import codex from "../../../../examples/dev/codex-mcp.json";
import claude from "../../../../examples/dev/claude-mcp.json";
import opencode from "../../../../examples/dev/opencode.json";
import { getMcpConfig, mcpClientIds } from "./mcp-config";
import { agents, type Agent } from "./installation";
import { journal } from "./mcp-versions";

const devIds = {
  codex: codex.mcpServers.himjlean.oauth.client_id,
  "claude-code": claude.mcpServers.himjlean.oauth.clientId,
  opencode: opencode.mcp.servers.himjlean.oauth.client_id,
};

export function configuredAgents() {
  const allowed = mcpClientIds();
  const local = Boolean(getMcpConfig()?.local);
  const ids = {
    codex: process.env.HIMJLEAN_MCP_CODEX_CLIENT_ID ?? (local ? devIds.codex : undefined),
    "claude-code": process.env.HIMJLEAN_MCP_CLAUDE_CLIENT_ID ?? (local ? devIds["claude-code"] : undefined),
    opencode: process.env.HIMJLEAN_MCP_OPENCODE_CLIENT_ID ?? (local ? devIds.opencode : undefined),
  };
  return Object.fromEntries(agents.map(agent => {
    const id = ids[agent];
    const unique = id && agents.filter(other => ids[other] === id).length === 1;
    return [agent, unique && allowed.includes(id) ? id : undefined];
  })) as Record<Agent, string | undefined>;
}

export function installationGuide() {
  const config = getMcpConfig();
  const slots = configuredAgents();
  // En hébergé, le guide ne s'affiche qu'une fois la recette faite. L'adresse vient toujours
  // du serveur lui-même : une adresse annoncée différente de la vraie casserait l'autorisation.
  const url = config && (config.local || process.env.HIMJLEAN_INSTALLATION_PUBLIC === "1") ? config.resource : null;
  if (!url) return { dev: false, commands: null, skill: "" };
  const github = "himj69/himjlean";
  const skill = `npx skills add ${github} --skill himjlean`;
  const openCodeConfig = (versioned: boolean) => JSON.stringify({ mcp: { servers: { himjlean: {
    type: "remote", url,
    ...(versioned ? { headers: { "X-Himjlean-Plugin-Version": journal.recommended } } : {}),
    oauth: { ...opencode.mcp.servers.himjlean.oauth, client_id: slots.opencode },
  } } } }, null, 2);
  const commands = {
    codex: slots.codex ? {
      setup: `codex plugin marketplace add ${github}\ncodex plugin add himjlean@himjlean`,
      mcp: `[mcp_servers.himjlean]\nurl = "${url}"\n\n[mcp_servers.himjlean.oauth]\nclient_id = "${slots.codex}"\ncallback_port = 3116\ncallback_url = "http://127.0.0.1:3116/callback"`,
    } : null,
    "claude-code": slots["claude-code"] ? {
      setup: `claude plugin marketplace add ${github}\nclaude plugin install himjlean@himjlean`,
      mcp: `claude mcp add --transport http --client-id ${slots["claude-code"]} --callback-port 3117 himjlean ${url}`,
    } : null,
    opencode: slots.opencode ? {
      setup: openCodeConfig(true),
      mcp: openCodeConfig(false),
    } : null,
  };
  return { dev: config!.local, commands, skill };
}
