// Journal des versions du plugin himjlean (skill et déclaration du serveur) et des nouveautés du serveur.
// Le serveur est hébergé : seule une version du plugin demande une action de la personne.
// Ajouter une entrée à chaque version, puis avancer `recommended` (et `minimum` pour une rupture annoncée).

export type PluginPart = "skill" | "declaration";

export type PluginRelease = {
  version: string;
  date: string;
  touches: PluginPart[];
  summary: string;
  // Rupture annoncée : la version précédente reste acceptée jusqu'à cette date (90 jours au moins).
  breakingUntil?: string;
};

// Nouveaux outils ou nouvelles capacités du serveur : rien à installer, ils arrivent dans la conversation suivante.
export type ServerChange = { id: string; date: string; summary: string };

export type VersionJournal = {
  recommended: string;
  minimum: string;
  releases: PluginRelease[];
  serverChanges: ServerChange[];
};

export const journal: VersionJournal = {
  recommended: "0.3.0",
  minimum: "0.1.0",
  releases: [
    { version: "0.1.0", date: "2026-11-15", touches: ["skill", "declaration"], summary: "Première version : skill himjlean et déclaration du serveur." },
    // Pas une rupture : l'ancienne adresse était le serveur local de développement, sans utilisateur extérieur.
    { version: "0.2.0", date: "2026-11-16", touches: ["declaration"], summary: "Le plugin se connecte au serveur himjlean de production." },
    { version: "0.3.0", date: "2026-11-21", touches: ["skill"], summary: "Le skill suit les rôles des organisations partagées, l’équipe et les notifications." },
  ],
  serverChanges: [
    { id: "2026-11-15-outils-v0", date: "2026-11-15", summary: "navigation, tâches et cadrage stratégique" },
    { id: "2026-11-21-equipe-v2", date: "2026-11-21", summary: "rôles, équipe, invitations, notifications et suggestions de cadrage" },
  ],
};

export const serverVersion = "0.8.0";
export const pluginVersionHeader = "x-himjlean-plugin-version";
export const pluginRepository = "https://github.com/himj69/himjlean";

export type ClientKind = "codex" | "claude-code" | "opencode";

const pattern = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;

// Une version absente ou mal formée vaut « inconnue ».
export function parseVersion(value: unknown): string | null {
  return typeof value === "string" && pattern.test(value.trim()) ? value.trim() : null;
}

export function compareVersions(a: string, b: string) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

// Versions publiées après celle installée, jusqu'à la version recommandée, qui touchent le plugin.
export function releasesSince(installed: string, source: VersionJournal = journal) {
  return source.releases.filter(release => compareVersions(release.version, installed) > 0
    && compareVersions(release.version, source.recommended) <= 0
    && release.touches.length > 0);
}

export function isOutdated(installed: string | null, source: VersionJournal = journal) {
  return installed !== null && (compareVersions(installed, source.minimum) < 0 || releasesSince(installed, source).length > 0);
}

// Une seule commande par client met à jour le skill et la déclaration ensemble.
export function updateCommand(kind: ClientKind | null) {
  switch (kind) {
    case "codex": return "codex plugin marketplace upgrade himjlean && codex plugin add himjlean@himjlean";
    case "claude-code": return "claude plugin marketplace update himjlean && claude plugin update himjlean@himjlean";
    case "opencode": return "npx skills update himjlean";
    default: return `Relancer la commande d’installation du plugin himjlean (${pluginRepository}).`;
  }
}

// Ce qu'il faut faire après la commande pour que la mise à jour s'applique.
export function afterUpdate(kind: ClientKind | null, version: string) {
  switch (kind) {
    case "claude-code": return "Redémarrer Claude Code.";
    case "opencode": return `Passer l’en-tête X-Himjlean-Plugin-Version à ${version} dans opencode.json, puis redémarrer OpenCode.`;
    default: return "Ouvrir une nouvelle conversation.";
  }
}

// Prompt à coller dans l'agent, affiché sur la page Connexions MCP.
export function updatePrompt(kind: ClientKind | null, source: VersionJournal = journal) {
  return `Mets à jour le plugin himjlean vers la version ${source.recommended} : lance \`${updateCommand(kind)}\` après mon accord. ${afterUpdate(kind, source.recommended)}`;
}

