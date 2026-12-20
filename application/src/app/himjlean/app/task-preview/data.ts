import { priorities, type Priority } from "@/lib/himjlean/priorities";

export type ActiveTaskFilter = "all" | "waiting" | "doing";
export type TaskDateOrder = "recent" | "oldest";
// Tâches par personne : toutes, attribuées à moi, ou que j'ai créées pour quelqu'un d'autre.
export type TaskPeople = { scope: "all" | "mine" | "assigned"; createdBy?: string; realisedBy?: string };
export const allPeople: TaskPeople = { scope: "all" };

const followUpPrefix = "Tâche de suivi : ";
const taskTitleLimit = 50;

export function followUpTitle(sourceTitle: string) {
  const room = taskTitleLimit - followUpPrefix.length;
  const title = sourceTitle.length > room ? `${sourceTitle.slice(0, room - 1)}…` : sourceTitle;
  return followUpPrefix + title;
}

export { priorities, type Priority };
export const groups = {
  dev: "Validées en dev",
  prod: "Validées en prod",
  abandoned: "Abandonnées",
} as const;
export type Group = keyof typeof groups;

export type Task = {
  id: string;
  title: string;
  status: "waiting" | "doing" | Group;
  priority: Priority;
  created: string;
  description: string;
  estimate?: string;
  devDate?: string;
  previousDevDate?: string;
  duration?: string;
  result?: string;
  suggestion?: string;
  estimateMinutes?: number | null;
  spentMinutes?: number | null;
  requestedBy?: string | null;
  realisedBy?: string | null;
  createdBy?: string;
  updatedBy?: string | null;
  updatedAt?: string | null;
  sourceId?: string;
  version?: number;
};

export const statuses = {
  waiting: "En attente",
  doing: "En cours",
  dev: "Validée en dev",
  prod: "Validée en prod",
  abandoned: "Abandonnée",
};

// Une tâche validée en dev ou en prod ne part qu'avec son projet.
export function canDeleteTask(status: Task["status"]) {
  return status === "waiting" || status === "doing" || status === "abandoned";
}

const base = { description: "Clarifier le parcours pour que la prochaine action soit facile à repérer." };
export const demoTasks: Task[] = [
  { ...base, id: "continue", title: "Clarifier le bouton Continuer", status: "doing", priority: "Critique", created: "2026-11-04", estimate: "45 min", previousDevDate: "2026-11-06", suggestion: "Préciser la prochaine étape dans le libellé du bouton." },
  { ...base, id: "signup", title: "Réduire les étapes d’inscription", status: "waiting", priority: "Critique", created: "2026-11-05", estimate: "2 h" },
  { ...base, id: "errors", title: "Rendre les erreurs de formulaire plus claires", status: "waiting", priority: "Haute", created: "2026-11-03" },
  { ...base, id: "confirmation", title: "Revoir l’écran de confirmation", status: "doing", priority: "Moyenne", created: "2026-11-07", estimate: "1 h" },
  { ...base, id: "navigation", title: "Préciser les libellés de navigation", status: "dev", priority: "Haute", created: "2026-11-01", devDate: "2026-11-07", duration: "1 h 15", result: "Les libellés nomment maintenant la destination de chaque lien." },
  { ...base, id: "empty", title: "Expliquer le premier pas dans une liste vide", status: "dev", priority: "Moyenne", created: "2026-11-02", devDate: "2026-11-06", result: "Une phrase explique quand la liste se remplira." },
  ...Array.from({ length: 12 }, (_, index): Task => ({
    ...base,
    id: `prod-${index}`,
    title: ["Distinguer les liens des boutons", "Rendre le focus visible", "Clarifier l’état de chargement", "Simplifier le menu du compte", "Aligner les intitulés des champs", "Préciser le retour après connexion", "Adapter les marges sur mobile", "Clarifier le message de déconnexion", "Rendre la sélection du projet visible", "Ajouter un retour à la liste", "Ajuster les contrastes de la navigation", "Harmoniser les titres du projet"][index],
    status: "prod",
    priority: index < 10 ? "Haute" : "Basse",
    created: "2026-10-18",
    devDate: `2026-10-${30 - index}`,
    duration: "45 min",
    result: "L’ajustement a été vérifié sur ordinateur et sur mobile.",
  })),
  { ...base, id: "tour", title: "Ajouter une visite guidée à l’ouverture", status: "abandoned", priority: "Basse", created: "2026-10-25" },
];

export function sortTasks(tasks: Task[], group?: Group) {
  return tasks.filter(task => group ? task.status === group : task.status === "waiting" || task.status === "doing")
    .sort((a, b) => group === "prod"
      ? (b.devDate ?? "").localeCompare(a.devDate ?? "")
      : priorities.indexOf(a.priority) - priorities.indexOf(b.priority) || a.created.localeCompare(b.created));
}
