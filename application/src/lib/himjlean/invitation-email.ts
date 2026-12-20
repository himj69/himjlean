import { Resend } from "resend";
import { invitationPath } from "./paths";
import { roleLabels, type Role } from "./roles";

// Champs renvoyés par les fonctions SQL d'invitation (himjlean_invitation_mail et himjlean_invitation).
export type InvitationMail = {
  token: string;
  email: string;
  role: Role;
  expires_at: string;
  organisation_name: string;
  inviter_email: string | null;
};

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

export function invitationEmail(mail: InvitationMail, origin: string) {
  const url = new URL(invitationPath(mail.token), origin).href;
  const inviter = mail.inviter_email || "Le propriétaire de l’organisation";
  const role = roleLabels[mail.role];
  const expires = dateFormat.format(new Date(mail.expires_at));
  const subject = `${inviter} vous invite à rejoindre ${mail.organisation_name} sur himjlean`;
  const text = [
    `${inviter} vous invite à rejoindre l’organisation « ${mail.organisation_name} » sur himjlean, avec le rôle ${role}.`,
    "",
    `Ouvrez ce lien pour accepter ou refuser l’invitation, avant le ${expires} :`,
    url,
    "",
    `Connectez-vous ou créez votre compte avec l’adresse ${mail.email}. L’invitation ne fonctionne qu’avec elle.`,
    "",
    `Cette adresse n’accepte pas de réponse. Pour toute question, écrivez à ${inviter}.`,
  ].join("\n");
  const html = `<!doctype html>
<html lang="fr"><body style="margin:0;padding:24px;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1d1d1b">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e4e4e0;border-radius:8px">
<p style="margin:0 0 16px;font-size:13px;color:#6b6b66">himjlean</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">Invitation à rejoindre ${escapeHtml(mail.organisation_name)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5">${escapeHtml(inviter)} vous invite à rejoindre l’organisation « ${escapeHtml(mail.organisation_name)} » avec le rôle <strong>${role}</strong>.</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 18px;background:#1d1d1b;color:#ffffff;text-decoration:none;border-radius:6px;font-size:15px">Voir l’invitation</a></p>
<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#4a4a46">Le lien est valable jusqu’au ${expires}. Connectez-vous ou créez votre compte avec l’adresse <strong>${escapeHtml(mail.email)}</strong>. L’invitation ne fonctionne qu’avec elle.</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#6b6b66">Cette adresse n’accepte pas de réponse. Pour toute question, écrivez à ${escapeHtml(inviter)}.</p>
</div></body></html>`;
  return { subject, text, html };
}

// Envoie l'e-mail d'invitation par la clé Resend dédiée à himjlean.
// Renvoie false si la configuration manque ou si Resend refuse : l'invitation reste alors en attente.
export async function sendInvitationEmail(mail: InvitationMail) {
  const apiKey = process.env.HIMJLEAN_RESEND_API_KEY?.trim();
  const from = process.env.HIMJLEAN_INVITATION_FROM_EMAIL?.trim();
  const origin = process.env.HIMJLEAN_SITE_URL?.trim();
  if (!apiKey || !from || !origin) {
    console.error("[himjlean-invitation] configuration Resend incomplète");
    return false;
  }
  try {
    const { error } = await new Resend(apiKey).emails.send({ from, to: mail.email, ...invitationEmail(mail, origin) });
    if (error) console.error("[himjlean-invitation] envoi refusé", error.name);
    return !error;
  } catch {
    console.error("[himjlean-invitation] Resend injoignable");
    return false;
  }
}

