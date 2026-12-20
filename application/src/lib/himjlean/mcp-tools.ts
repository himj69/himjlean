import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { projectPath } from "./paths";
import { labelPriorities, priorities, priorityNumber } from "./priorities";
import { roleRefusal, teamErrors } from "./roles";

type Config = { origin: string };

const unavailable = "Service indisponible. Réessayez dans un instant.";
const statusValues = ["waiting", "doing", "dev", "prod", "abandoned"] as const;
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const writes = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
// Un membre se désigne par son adresse e-mail ou son identifiant, tels que renvoyés par himjlean_get_team.
export const memberReference = z.string().trim().min(1).max(320);

export function toolError(code: string, message: string, extra?: Record<string, unknown>) {
  return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ code, message, ...labelPriorities(extra) }) }] };
}

// Chaque refus de la base devient une phrase qui dit à l'agent quoi faire ensuite.
const refusals: Record<string, string> = {
  ...teamErrors,
  not_found: "Introuvable ou inaccessible. Vérifiez l’identifiant.",
  bad_cursor: "Curseur invalide. Relancez la liste sans curseur.",
  conflict: "Cette tâche a changé depuis votre lecture. Relisez-la avec himjlean_get_task, puis réessayez avec la nouvelle version.",
  confirmation_required: "Ce passage demande l’accord explicite de la personne. Demandez-le, puis relancez avec confirmed_by_human à true.",
  locked: "Tâche verrouillée. Une tâche validée en prod est figée, et une tâche validée en dev ou en prod ne se supprime pas : repassez une tâche en dev en cours avant de la supprimer.",
  invalid_source: "Une tâche de suivi doit partir d’une tâche validée en dev ou en prod du même projet.",
  invalid_field: "Champ non modifiable. Champs acceptés : title, description, priority, estimate_minutes, dev_date, spent_minutes, result, requested_by, realised_by.",
  invalid_value: "Valeur refusée. Vérifiez le titre (1 à 50 caractères), les textes (500 caractères au plus), les dates et les nombres.",
  invalid_status: "Statut inconnu. Utilisez waiting, doing, dev, prod ou abandoned.",
  no_changes: "Aucun changement fourni. Indiquez au moins un champ à modifier.",
  forbidden_role: `${roleRefusal} Expliquez-le à la personne sans réessayer. Un Reader fait avancer ses tâches attribuées (En attente, En cours, Validée en dev, temps passé, résultat) ; un Admin gère les tâches et propose le cadrage ; le Propriétaire gère aussi l’équipe.`,
  unknown_member: "Membre introuvable dans cette organisation. Lisez l’équipe avec himjlean_get_team et désignez la personne par son adresse e-mail.",
};

export function describeRefusal(code: string) {
  return refusals[code] ?? unavailable;
}

export function ok(result: unknown) {
  const labelled = labelPriorities(result);
  return {
    structuredContent: labelled as Record<string, unknown>,
    content: [{ type: "text" as const, text: JSON.stringify(labelled) }],
  };
}

// Aides partagées par les outils : appel SQL, traduction des refus et relance après sélection manquante.
export function createToolKit(client: SupabaseClient) {
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await client.rpc(name, args);
    // Les déclencheurs refusent une écriture interdite au rôle avec le code SQL HJ403.
    if (error?.code === "HJ403") return { failure: toolError("forbidden_role", describeRefusal("forbidden_role")) };
    if (error) return { failure: toolError("unavailable", unavailable) };
    if (data === null) return { failure: toolError("unauthorized", "Session MCP expirée. Reconnectez-vous à himjlean.") };
    return { data: data as Record<string, unknown> };
  };

  // Une erreur de sélection rappelle ce qui est disponible, pour que l'agent enchaîne seul.
  const missingSelection = async (code: string) => {
    if (code === "no_organisation") {
      const list = await call("himjlean_mcp_list_organisations");
      return toolError("no_organisation",
        "Aucune organisation sélectionnée. Choisissez-en une avec himjlean_select_organisation.",
        { organisations: list.data ?? [] });
    }
    const projects = await call("himjlean_mcp_list_projects");
    if (projects.data && !projects.data.error) {
      return toolError("no_project",
        "Aucun projet sélectionné. Choisissez-en un avec himjlean_select_project.",
        { projects: projects.data.projects });
    }
    const organisations = await call("himjlean_mcp_list_organisations");
    return toolError("no_project",
      "Aucune organisation ni projet sélectionné. Commencez par himjlean_select_organisation.",
      { organisations: organisations.data ?? [] });
  };

  const refusal = async (data: Record<string, unknown>) => {
    // Les fonctions d'équipe partagées avec le web disent forbidden : l'agent reçoit le même code que les tâches.
    const code = data.error === "forbidden" ? "forbidden_role" : String(data.error);
    if (code === "no_organisation" || code === "no_project") return missingSelection(code);
    const extra = code === "conflict" && data.version !== undefined
      ? { version: data.version, task: data.task }
      : code === "forbidden_role" && data.role ? { role: data.role } : undefined;
    return toolError(code in refusals ? code : "unavailable", describeRefusal(code), extra);
  };

  const run = async (name: string, args: Record<string, unknown>) => {
    const result = await call(name, args);
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    return ok(result.data);
  };

  // Claude Code n'envoie aucun identifiant de conversation : deux de ses sessions partagent la même
  // sélection. Une écriture dans le projet mémorisé rappelle donc son nom, pour que l'agent le nomme
  // à la personne et qu'une erreur de projet se voie tout de suite.
  const rememberedProject = async () => {
    const selection = await call("himjlean_mcp_selection");
    const data = selection.data as { project_name?: unknown; organisation_name?: unknown } | undefined;
    return typeof data?.project_name === "string"
      ? { name: data.project_name, organisation: data.organisation_name ?? null }
      : null;
  };

  const runInProject = async (name: string, args: Record<string, unknown>, explicitProject?: string) => {
    const result = await call(name, args);
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    if (explicitProject) return ok(result.data);
    const remembered = await rememberedProject();
    return ok(remembered ? { ...result.data, in_project: remembered } : result.data);
  };

  return { call, refusal, run, runInProject, rememberedProject };
}

export function registerTaskTools(server: McpServer, client: SupabaseClient, config: Config) {
  const { call, refusal, run, runInProject } = createToolKit(client);

  server.registerTool("himjlean_list_organisations", {
    description: "Lister les organisations HIMJ de la personne connectée, avec son rôle (owner, admin, reader), le partage, le nombre de membres et de projets.",
    inputSchema: z.strictObject({}),
    annotations: readOnly,
  }, async () => {
    const result = await call("himjlean_mcp_list_organisations");
    return result.failure ?? ok({ organisations: result.data });
  });

  server.registerTool("himjlean_select_organisation", {
    description: "Mémoriser l’organisation de travail pour les appels suivants. Oublie le projet déjà choisi.",
    inputSchema: z.strictObject({ organisation_id: z.uuid() }),
    annotations: writes,
  }, async ({ organisation_id }) => {
    const result = await call("himjlean_mcp_select_organisation", { target: organisation_id });
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    return ok(result.data);
  });

  server.registerTool("himjlean_select_project", {
    description: "Mémoriser le projet de travail pour les appels suivants. Mémorise aussi son organisation.",
    inputSchema: z.strictObject({ project_id: z.uuid() }),
    annotations: writes,
  }, async ({ project_id }) => {
    const result = await call("himjlean_mcp_select_project", { target: project_id });
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    const url = new URL(projectPath(String(result.data.organisation_id), String(result.data.project_id)), config.origin).href;
    return ok({ ...result.data, url });
  });

  server.registerTool("himjlean_list_projects", {
    description: "Lister les projets de l’organisation mémorisée, ou d’une organisation donnée.",
    inputSchema: z.strictObject({ organisation_id: z.uuid().optional() }),
    annotations: readOnly,
  }, async ({ organisation_id }) => {
    const result = await call("himjlean_mcp_list_projects", { target_organisation: organisation_id ?? null });
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    return ok(result.data);
  });

  server.registerTool("himjlean_find_projects", {
    description: "Chercher un projet par un fragment de son nom, dans toutes les organisations. Cinq résultats au plus.",
    inputSchema: z.strictObject({ name: z.string().min(1).max(100) }),
    annotations: readOnly,
  }, async ({ name }) => {
    const result = await call("himjlean_mcp_find_projects", { fragment: name });
    if (result.failure) return result.failure;
    const projects = (result.data.projects ?? []) as Record<string, unknown>[];
    if (!projects.length) {
      return toolError("not_found", "Aucun projet ne correspond. Vérifiez le nom ou listez les organisations.");
    }
    return ok({ projects });
  });

  server.registerTool("himjlean_list_tasks", {
    description: "Lister dix tâches du projet mémorisé, filtrées et paginées. Renvoie un curseur pour la suite et votre rôle. Filtres par personne : assigned_to_me, assigned_by_me (tâches que vous avez attribuées à d’autres), created_by et realised_by (adresse e-mail d’un membre).",
    inputSchema: z.strictObject({
      project_id: z.uuid().optional(),
      statuses: z.array(z.enum(statusValues)).min(1).optional(),
      priorities: z.array(z.enum(priorities)).min(1).optional(),
      title: z.string().min(1).max(50).optional(),
      date_order: z.enum(["oldest", "recent"]).optional(),
      dev_date_from: z.iso.date().optional(),
      dev_date_to: z.iso.date().optional(),
      created_from: z.iso.date().optional(),
      created_to: z.iso.date().optional(),
      estimate_min: z.number().int().min(0).optional(),
      estimate_max: z.number().int().min(0).optional(),
      spent_min: z.number().int().min(0).optional(),
      spent_max: z.number().int().min(0).optional(),
      has_description: z.boolean().optional(),
      follow_ups_only: z.boolean().optional(),
      details: z.boolean().optional(),
      cursor: z.string().min(1).optional(),
      assigned_to_me: z.boolean().optional(),
      assigned_by_me: z.boolean().optional(),
      created_by: memberReference.optional(),
      realised_by: memberReference.optional(),
    }),
    annotations: readOnly,
  }, async (input) => {
    const result = await call("himjlean_mcp_list_tasks", {
      requested_project_id: input.project_id ?? null,
      statuses: input.statuses ?? null,
      task_priorities: input.priorities?.map(priorityNumber) ?? null,
      title_fragment: input.title ?? null,
      date_order: input.date_order ?? "oldest",
      dev_date_from: input.dev_date_from ?? null,
      dev_date_to: input.dev_date_to ?? null,
      created_from: input.created_from ?? null,
      created_to: input.created_to ?? null,
      estimate_min: input.estimate_min ?? null,
      estimate_max: input.estimate_max ?? null,
      spent_min: input.spent_min ?? null,
      spent_max: input.spent_max ?? null,
      has_description: input.has_description ?? null,
      follow_ups_only: input.follow_ups_only ?? false,
      with_details: input.details ?? false,
      cursor_token: input.cursor ?? null,
      assigned_to_me: input.assigned_to_me ?? false,
      assigned_by_me: input.assigned_by_me ?? false,
      created_by_member: input.created_by ?? null,
      realised_by_member: input.realised_by ?? null,
    });
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    return ok(result.data);
  });

  server.registerTool("himjlean_get_task", {
    description: "Lire une tâche en entier, y compris sa réalisation en cours et sa tâche source.",
    inputSchema: z.strictObject({ task_id: z.uuid(), project_id: z.uuid().optional() }),
    annotations: readOnly,
  }, async ({ task_id, project_id }) => {
    const { data, error } = await client.rpc("himjlean_mcp_get_task", {
      task_id, requested_project_id: project_id ?? null,
    });
    if (error) return toolError("unavailable", unavailable);
    if (data === null) return toolError("not_found", "Tâche introuvable ou inaccessible. Vérifiez son identifiant.");
    return ok(data);
  });

  server.registerTool("himjlean_create_task", {
    description: "Créer une tâche En attente dans le projet mémorisé (Propriétaire et Admin). Fournir un identifiant neuf : le rejouer après une coupure renvoie la même tâche sans doublon. Chercher d’abord les doublons avec himjlean_find_similar_tasks. Pour attribuer la tâche, passer realised_by avec l’adresse e-mail lue par himjlean_get_team. Quand la réponse contient in_project, nommer ce projet à la personne : une autre session peut avoir changé la sélection.",
    inputSchema: z.strictObject({
      task_id: z.uuid(),
      title: z.string().trim().min(1).max(50),
      description: z.string().max(500).optional(),
      priority: z.enum(priorities).optional(),
      estimate_minutes: z.number().int().min(0).optional(),
      source_id: z.uuid().optional(),
      project_id: z.uuid().optional(),
      requested_by: memberReference.optional(),
      realised_by: memberReference.optional(),
    }),
    annotations: { ...writes, idempotentHint: true },
  }, async (input) => runInProject("himjlean_mcp_create_task", {
    task_id: input.task_id,
    title: input.title,
    description: input.description ?? null,
    task_priority: priorityNumber(input.priority ?? "Indéfinie"),
    estimate_minutes: input.estimate_minutes ?? null,
    source_id: input.source_id ?? null,
    requested_project_id: input.project_id ?? null,
    requested_by: input.requested_by ?? null,
    realised_by: input.realised_by ?? null,
  }, input.project_id));

  server.registerTool("himjlean_set_task_status", {
    description: "Changer le statut d’une tâche à partir de sa version lue. Les passages en dev et en prod exigent confirmed_by_human à true après accord de la personne ; la prod fige la fiche. Un Reader passe seulement ses tâches entre En attente, En cours et Validée en dev, sans retour après dev.",
    inputSchema: z.strictObject({
      task_id: z.uuid(),
      version: z.number().int().min(1),
      status: z.enum(statusValues),
      confirmed_by_human: z.boolean().optional(),
      project_id: z.uuid().optional(),
    }),
    annotations: { ...writes, destructiveHint: true },
  }, async (input) => run("himjlean_mcp_set_task_status", {
    task_id: input.task_id,
    expected_version: input.version,
    new_status: input.status,
    confirmed_by_human: input.confirmed_by_human ?? false,
    requested_project_id: input.project_id ?? null,
  }));

  server.registerTool("himjlean_update_task", {
    description: "Modifier certains champs d’une tâche à partir de sa version lue. Un champ absent est conservé ; un champ à null est vidé. Une tâche en prod ne se modifie plus. Un Reader ne modifie que dev_date, spent_minutes et result de ses tâches. requested_by et realised_by prennent l’adresse e-mail d’un membre.",
    inputSchema: z.strictObject({
      task_id: z.uuid(),
      version: z.number().int().min(1),
      changes: z.strictObject({
        title: z.string().trim().min(1).max(50).optional(),
        description: z.string().max(500).nullable().optional(),
        priority: z.enum(priorities).optional(),
        estimate_minutes: z.number().int().min(0).nullable().optional(),
        dev_date: z.iso.date().nullable().optional(),
        spent_minutes: z.number().int().min(0).nullable().optional(),
        result: z.string().max(500).nullable().optional(),
        requested_by: memberReference.nullable().optional(),
        realised_by: memberReference.nullable().optional(),
      }),
      project_id: z.uuid().optional(),
    }),
    annotations: writes,
  }, async (input) => run("himjlean_mcp_update_task", {
    task_id: input.task_id,
    expected_version: input.version,
    changes: input.changes.priority === undefined
      ? input.changes
      : { ...input.changes, priority: priorityNumber(input.changes.priority) },
    requested_project_id: input.project_id ?? null,
  }));

  server.registerTool("himjlean_delete_task", {
    description: "Supprimer définitivement une tâche En attente, En cours ou Abandonnée, à partir de sa version lue (Propriétaire et Admin). Nommer la tâche à la personne avant de supprimer.",
    inputSchema: z.strictObject({
      task_id: z.uuid(),
      version: z.number().int().min(1),
      project_id: z.uuid().optional(),
    }),
    annotations: { ...writes, destructiveHint: true },
  }, async (input) => run("himjlean_mcp_delete_task", {
    task_id: input.task_id,
    expected_version: input.version,
    requested_project_id: input.project_id ?? null,
  }));

  server.registerTool("himjlean_find_similar_tasks", {
    description: "Chercher jusqu’à cinq tâches proches d’un titre envisagé, tous statuts confondus, avec la raison de la ressemblance. À utiliser avant de créer.",
    inputSchema: z.strictObject({ title: z.string().trim().min(1).max(50), project_id: z.uuid().optional() }),
    annotations: readOnly,
  }, async ({ title, project_id }) => run("himjlean_mcp_find_similar_tasks", {
    title, requested_project_id: project_id ?? null,
  }));
}
