// Source unique des priorités : le web et le MCP affichent le libellé, la base stocke le rang de 0 à 4.
export const priorities = ["Critique", "Haute", "Moyenne", "Basse", "Indéfinie"] as const;
export type Priority = typeof priorities[number];

export const priorityNumber = (label: Priority) => priorities.indexOf(label);

// Remplace chaque champ priority numérique d'une réponse par son libellé, à toute profondeur.
export function labelPriorities<T>(value: T): T {
  if (Array.isArray(value)) return value.map(labelPriorities) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
      key,
      key === "priority" && typeof entry === "number" && priorities[entry] ? priorities[entry] : labelPriorities(entry),
    ])) as T;
  }
  return value;
}
