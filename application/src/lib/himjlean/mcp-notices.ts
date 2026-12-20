import { afterUpdate, compareVersions, journal as defaultJournal, parseVersion, releasesSince, updateCommand, type ClientKind, type VersionJournal } from "./mcp-versions";

// État de l'avis pour un compte et un client, tel que la base le conserve.
export type NoticeState = {
  plugin_version: string | null;
  call_count: number;
  notice_version: string | null;
  notice_status: "pending" | "dismissed" | null;
  notice_shown: number;
  notice_next_call: number;
  notice_key: string | null;
  tools_seen: string | null;
};

export type NoticePatch = Partial<Pick<NoticeState, "notice_version" | "notice_status" | "notice_shown" | "notice_next_call" | "notice_key" | "tools_seen">>;

export type UpdateNotice = {
  installed: string;
  latest: string;
  breaking: boolean;
  until: string | null;
  changes: string[];
  command: string;
  after: string;
};

export type NoticeDecision = { ask: UpdateNotice | null; written: string[]; patch: NoticePatch };

export type NoticeInput = {
  state: NoticeState;
  kind: ClientKind | null;
  canElicit: boolean;
  readOnly: boolean;
  // Identifiant de la conversation, ou du jour quand le client n'en envoie pas.
  conversationKey: string;
  journal?: VersionJournal;
};

export const maxShows = 3;
export const reminderGap = 10;

export const choiceKey = "himjlean_update";
export const choices = {
  now: "Mettre à jour maintenant",
  later: "Me le rappeler plus tard",
  dismiss: "Ne plus me le rappeler pour cette version",
} as const;
export type Choice = keyof typeof choices;

export function updateNotice(state: NoticeState, kind: ClientKind | null, source: VersionJournal): UpdateNotice | null {
  const installed = parseVersion(state.plugin_version);
  if (!installed) return null;
  const changes = releasesSince(installed, source);
  const breaking = compareVersions(installed, source.minimum) < 0;
  if (!breaking && changes.length === 0) return null;
  const until = source.releases
    .filter(release => release.breakingUntil && compareVersions(release.version, installed) > 0)
    .map(release => release.breakingUntil as string).sort()[0] ?? null;
  return {
    installed, latest: source.recommended, breaking, until,
    changes: changes.map(release => `${release.version} : ${release.summary}`),
    command: updateCommand(kind), after: afterUpdate(kind, source.recommended),
  };
}

// Décide, pour un appel d'outil, s'il faut ouvrir la fenêtre de choix, ajouter un avis écrit, ou rien.
// Fonction pure : la base enregistre ensuite le `patch` renvoyé.
export function decideNotices({ state, kind, canElicit, readOnly, conversationKey, journal = defaultJournal }: NoticeInput): NoticeDecision {
  const patch: NoticePatch = {};
  const written: string[] = [];
  let ask: UpdateNotice | null = null;

  const lastChange = journal.serverChanges.at(-1);
  if (lastChange && state.tools_seen !== lastChange.id) {
    // Un client vu pour la première fois voit déjà tous les outils : rien à annoncer.
    if (state.tools_seen !== null) {
      const index = journal.serverChanges.findIndex(change => change.id === state.tools_seen);
      const fresh = journal.serverChanges.slice(index + 1).map(change => change.summary);
      written.push(toolsText(fresh));
    }
    patch.tools_seen = lastChange.id;
  }

  const notice = updateNotice(state, kind, journal);
  if (!notice) return { ask, written, patch };

  let { notice_status: status, notice_shown: shown, notice_next_call: next, notice_key: key } = state;
  if (state.notice_version !== notice.latest) {
    status = "pending"; shown = 0; next = 0; key = null;
    Object.assign(patch, { notice_version: notice.latest, notice_status: status, notice_shown: 0, notice_next_call: 0, notice_key: null });
  }

  const due = notice.breaking
    ? key !== conversationKey
    : status !== "dismissed" && shown < maxShows && state.call_count >= next;
  // La fenêtre attend un outil de lecture : elle n'interrompt jamais une écriture.
  if (!due || (canElicit && !readOnly)) return { ask, written, patch };

  if (canElicit) ask = notice;
  else written.push(updateText(notice));
  if (notice.breaking) patch.notice_key = conversationKey;
  else Object.assign(patch, { notice_shown: shown + 1, notice_next_call: state.call_count + reminderGap });
  return { ask, written, patch };
}

// Réponse de la personne dans la fenêtre. Une fenêtre fermée sans choix compte comme « plus tard ».
export function applyChoice(choice: Choice | null, notice: UpdateNotice): { patch: NoticePatch; text: string | null } {
  if (choice === "dismiss" && !notice.breaking) return { patch: { notice_status: "dismissed" }, text: null };
  if (choice === "now") {
    return { patch: {}, text: `Avis himjlean pour la personne : elle a choisi de mettre à jour le plugin himjlean vers la version ${notice.latest}. Commande, à lancer avec son accord : ${notice.command}. Ensuite : ${notice.after}` };
  }
  return { patch: {}, text: null };
}

export function choiceMessage(notice: UpdateNotice) {
  const head = notice.breaking
    ? `La version ${notice.installed} du plugin himjlean ne sera plus acceptée${notice.until ? ` après le ${frenchDate(notice.until)}` : ""}. La version ${notice.latest} est disponible.`
    : `La version ${notice.latest} du plugin himjlean est disponible (installée : ${notice.installed}).`;
  return notice.changes.length ? `${head} Nouveautés : ${notice.changes.join(" ; ")}.` : head;
}

export function choiceSchema(notice: UpdateNotice) {
  const options = (Object.keys(choices) as Choice[])
    .filter(choice => !(notice.breaking && choice === "dismiss"))
    .map(choice => ({ const: choice, title: choices[choice] }));
  return {
    type: "object" as const,
    properties: { choice: { type: "string" as const, title: "Mise à jour du plugin himjlean", oneOf: options } },
    required: ["choice"],
  };
}

export function updateText(notice: UpdateNotice) {
  return `Avis himjlean pour la personne : ${choiceMessage(notice)} Mise à jour : ${notice.command}. Ensuite : ${notice.after}`;
}

function toolsText(summaries: string[]) {
  const detail = summaries.length ? ` (${summaries.join(" ; ")})` : "";
  return `Avis himjlean pour la personne : de nouveaux outils himjlean sont disponibles${detail}. Ils apparaissent dans une nouvelle conversation, ou après un redémarrage de l’agent.`;
}

function frenchDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

