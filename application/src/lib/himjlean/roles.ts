// Rôles des organisations partagées. Les droits sont imposés par la base : ces valeurs
// servent à l’affichage et aux messages.
export type Role = "owner" | "admin" | "reader";
export type Member = { id: string; email: string; role: Role; left: boolean };

export const roleLabels: Record<Role, string> = { owner: "Propriétaire", admin: "Admin", reader: "Reader" };
export const restrictedLabel = "Votre rôle le restreint";
export const roleRefusal = "Votre rôle ne permet pas cette action.";

// Mêmes valeurs que la fonction SQL himjlean_limit.
export const organisationLimits = { solo: 3, shared: 2 };

// Refus prévus par les fonctions d’équipe et par les quotas d’organisations.
export const teamErrors: Record<string, string> = {
  forbidden: roleRefusal,
  invalid_email: "Saisissez une adresse e-mail valide.",
  invalid_role: "Choisissez le rôle Admin ou Reader.",
  already_member: "Cette personne fait déjà partie de l’organisation.",
  member_limit: "L’organisation compte déjà 10 membres. Retirez un membre pour en inviter un autre.",
  pending_limit: "20 invitations sont déjà en attente. Révoquez-en une pour inviter quelqu’un d’autre.",
  rate_limit: "Patientez une minute entre deux invitations.",
  hourly_limit: "Vous avez envoyé 10 invitations dans l’heure. Réessayez plus tard.",
  shared_quota: "Vous avez déjà 2 organisations partagées. Supprimez-en une pour partager celle-ci.",
  solo_quota: "Vous avez déjà 3 organisations solo.",
  solo_first: "Une organisation partagée se crée quand vos 3 organisations solo sont occupées.",
  invitation_unavailable: "Cette invitation n’est plus valable.",
  wrong_email: "Cette invitation a été envoyée à une autre adresse.",
  not_found: "Cet élément n’existe plus.",
};

export function teamError(code: unknown) {
  return (typeof code === "string" && teamErrors[code]) || "Impossible d’enregistrer. Réessayez.";
}

export function memberEmail(members: Member[], id?: string | null) {
  return members.find(member => member.id === id)?.email;
}

