import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { sendInvitationEmail, type InvitationMail } from "./invitation-email";
import { createToolKit, memberReference, ok, toolError } from "./mcp-tools";
import { organisationPath } from "./paths";

type Config = { origin: string };

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const writes = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const destructive = { ...writes, destructiveHint: true } as const;
const organisationInput = { organisation_id: z.uuid().optional() };

export function registerTeamTools(server: McpServer, client: SupabaseClient, config: Config) {
  const { call, refusal, run } = createToolKit(client);

  // Le lien d'invitation part par e-mail et n'est jamais montré à l'agent.
  // Si l'envoi échoue, l'invitation reste en attente et le Propriétaire la renvoie depuis le web.
  const deliver = async (name: string, args: Record<string, unknown>) => {
    const result = await call(name, args);
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    const mail = result.data as InvitationMail;
    const summary = { email: mail.email, role: mail.role, organisation_name: mail.organisation_name, expires_at: mail.expires_at };
    if (await sendInvitationEmail(mail)) return ok({ ...summary, email_sent: true });
    const invitation = await call("himjlean_invitation", { token: mail.token });
    const organisationId = invitation.data?.organisation_id;
    const settings = typeof organisationId === "string"
      ? new URL(`${organisationPath(organisationId)}/parametres`, config.origin).href
      : null;
    return toolError("email_failed",
      "L’invitation est enregistrée, mais l’e-mail n’a pas pu partir. Demandez à la personne de la renvoyer depuis les paramètres de l’organisation sur le web.",
      { ...summary, settings_url: settings });
  };

  server.registerTool("himjlean_get_team", {
    description: "Lire l’équipe de l’organisation mémorisée ou donnée : membres actifs avec leur adresse e-mail et leur rôle (owner, admin, reader), votre rôle, et les invitations en attente pour le Propriétaire. À lire avant d’attribuer une tâche à quelqu’un.",
    inputSchema: z.strictObject(organisationInput),
    annotations: readOnly,
  }, async ({ organisation_id }) => run("himjlean_mcp_get_team", { target_organisation: organisation_id ?? null }));

  server.registerTool("himjlean_invite_member", {
    description: "Inviter une personne par e-mail dans l’organisation (Propriétaire seulement), avec le rôle admin ou reader. L’e-mail part directement depuis himjlean. Inviter à nouveau une adresse en attente remplace son lien. Demander l’accord de la personne avant d’inviter.",
    inputSchema: z.strictObject({
      email: z.email().max(320),
      role: z.enum(["admin", "reader"]),
      ...organisationInput,
    }),
    annotations: { ...writes, openWorldHint: true },
  }, async ({ email, role, organisation_id }) => deliver("himjlean_mcp_invite_member", {
    invited_email: email, invited_role: role, target_organisation: organisation_id ?? null,
  }));

  server.registerTool("himjlean_resend_invitation", {
    description: "Renvoyer l’e-mail d’une invitation en attente, avec un nouveau lien valable 7 jours (Propriétaire seulement). Une minute au moins entre deux envois.",
    inputSchema: z.strictObject({ email: z.email().max(320), ...organisationInput }),
    annotations: { ...writes, openWorldHint: true },
  }, async ({ email, organisation_id }) => deliver("himjlean_mcp_resend_invitation", {
    invited_email: email, target_organisation: organisation_id ?? null,
  }));

  server.registerTool("himjlean_revoke_invitation", {
    description: "Révoquer une invitation en attente (Propriétaire seulement). Son lien cesse de fonctionner.",
    inputSchema: z.strictObject({ email: z.email().max(320), ...organisationInput }),
    annotations: { ...destructive, idempotentHint: true },
  }, async ({ email, organisation_id }) => run("himjlean_mcp_revoke_invitation", {
    invited_email: email, target_organisation: organisation_id ?? null,
  }));

  server.registerTool("himjlean_set_member_role", {
    description: "Passer un membre en admin ou en reader (Propriétaire seulement). Les tâches qu’il a créées restent inchangées. Demander l’accord de la personne avant.",
    inputSchema: z.strictObject({ member: memberReference, role: z.enum(["admin", "reader"]), ...organisationInput }),
    annotations: { ...destructive, idempotentHint: true },
  }, async ({ member, role, organisation_id }) => run("himjlean_mcp_set_member_role", {
    member, new_role: role, target_organisation: organisation_id ?? null,
  }));

  server.registerTool("himjlean_remove_member", {
    description: "Retirer un membre de l’organisation (Propriétaire seulement). Ses tâches gardent son nom jusqu’à leur réattribution. Nommer la personne et demander l’accord avant de retirer.",
    inputSchema: z.strictObject({ member: memberReference, ...organisationInput }),
    annotations: destructive,
  }, async ({ member, organisation_id }) => run("himjlean_mcp_remove_member", {
    member, target_organisation: organisation_id ?? null,
  }));

  server.registerTool("himjlean_list_notifications", {
    description: "Lister vingt notifications, les plus récentes d’abord, sans les marquer comme lues. scope general garde les notifications hors organisation (mises à jour du plugin, retrait). Filtres organisation_id, project_id et read (all, unread, read). Commencer la réponse à la personne par le résumé fourni, qui compte les non lues en tout et dans le projet mémorisé.",
    inputSchema: z.strictObject({
      scope: z.enum(["all", "general"]).optional(),
      organisation_id: z.uuid().optional(),
      project_id: z.uuid().optional(),
      read: z.enum(["all", "unread", "read"]).optional(),
      cursor: z.string().min(1).optional(),
    }),
    annotations: readOnly,
  }, async (input) => {
    const result = await call("himjlean_mcp_list_notifications", {
      scope: input.scope ?? "all",
      target_organisation: input.organisation_id ?? null,
      target_project: input.project_id ?? null,
      read_filter: input.read ?? "all",
      cursor_token: input.cursor ?? null,
    });
    if (result.failure) return result.failure;
    if (result.data.error) return refusal(result.data);
    const { unread_total: total, unread_in_selected_project: inProject, selected_project_name: projectName } = result.data;
    const summary = inProject === null || inProject === undefined
      ? `${total} notifications non lues en tout.`
      : `${total} notifications non lues en tout, ${inProject} dans ce projet (${projectName}).`;
    const data = { summary, ...result.data };
    return {
      structuredContent: data,
      content: [{ type: "text" as const, text: summary }, { type: "text" as const, text: JSON.stringify(data) }],
    };
  });

  server.registerTool("himjlean_mark_notifications_read", {
    description: "Marquer comme lues des notifications précises (notification_ids) ou toutes celles d’un filtre (all à true, avec scope, organisation_id et project_id facultatifs).",
    inputSchema: z.strictObject({
      notification_ids: z.array(z.uuid()).min(1).max(100).optional(),
      all: z.boolean().optional(),
      scope: z.enum(["all", "general"]).optional(),
      organisation_id: z.uuid().optional(),
      project_id: z.uuid().optional(),
    }),
    annotations: { ...writes, idempotentHint: true },
  }, async (input) => run("himjlean_mcp_mark_notifications_read", {
    notification_ids: input.notification_ids ?? null,
    mark_all: input.all ?? false,
    scope: input.scope ?? "all",
    target_organisation: input.organisation_id ?? null,
    target_project: input.project_id ?? null,
  }));
}
