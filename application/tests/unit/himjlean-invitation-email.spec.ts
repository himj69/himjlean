import { expect, test } from "@playwright/test";
import { invitationEmail, sendInvitationEmail, type InvitationMail } from "../../src/lib/himjlean/invitation-email";

const mail: InvitationMail = {
  token: "a".repeat(64),
  email: "invitee@example.test",
  role: "reader",
  expires_at: "2026-11-28T10:00:00Z",
  organisation_name: "Atelier <Démo>",
  inviter_email: "owner@example.test",
};

test("l’e-mail d’invitation nomme la personne qui invite, l’organisation, le rôle et le lien", () => {
  const { subject, text, html } = invitationEmail(mail, "https://www.himjconception.com");
  const url = `https://www.himjconception.com/himjlean/invitation?jeton=${mail.token}`;
  expect(subject).toBe("owner@example.test vous invite à rejoindre Atelier <Démo> sur himjlean");
  expect(text).toContain(url);
  expect(text).toContain("rôle Reader");
  expect(text).toContain("28 novembre 2026");
  expect(text).toContain("n’accepte pas de réponse");
  expect(html).toContain(url);
  expect(html).toContain("Atelier &#60;Démo&#62;");
  expect(html).not.toContain("<Démo>");
});

test("sans configuration Resend dédiée, l’envoi échoue sans appeler Resend", async () => {
  const saved = process.env.HIMJLEAN_RESEND_API_KEY;
  delete process.env.HIMJLEAN_RESEND_API_KEY;
  try {
    expect(await sendInvitationEmail(mail)).toBe(false);
  } finally {
    if (saved !== undefined) process.env.HIMJLEAN_RESEND_API_KEY = saved;
  }
});
