"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { appPath, callbackPath, invitationPath, isInvitationToken, isMcpAuthorizationId, productPath } from "@/lib/himjlean/paths";
import { getSupabase, getUser } from "@/lib/himjlean/supabase";

type LoginState = { error?: string; email?: string };

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const invitation = form.get("invitation");
  if (await getUser()) redirect(isInvitationToken(invitation) ? invitationPath(invitation) : appPath);
  const client = await getSupabase();
  if (!client) return { error: "La connexion est indisponible pour le moment." };

  // Use a configured origin so request headers cannot select the auth callback.
  const requestOrigin = (await headers()).get("origin");
  const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestOrigin ?? "") ? requestOrigin : null;
  const origin = process.env.HIMJLEAN_SITE_URL || (process.env.NODE_ENV !== "production" ? localOrigin : null);
  if (!origin) return { error: "La connexion est indisponible pour le moment." };
  const callback = new URL(callbackPath, origin).href;

  const mcp = form.get("mcp");
  const jar = await cookies();
  if (typeof mcp === "string" && isMcpAuthorizationId(mcp)) {
    jar.set("himjlean-mcp-return", mcp, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: callbackPath, maxAge: 600 });
  } else {
    jar.set("himjlean-mcp-return", "", { path: callbackPath, maxAge: 0 });
  }
  // Après la connexion, le retour ramène sur l'invitation. Le lien e-mail peut arriver plus tard : une heure.
  if (isInvitationToken(invitation)) {
    jar.set("himjlean-invitation-return", invitation, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: callbackPath, maxAge: 3600 });
  } else {
    jar.set("himjlean-invitation-return", "", { path: callbackPath, maxAge: 0 });
  }

  const provider = form.get("provider");
  if (provider === "github" || provider === "google") {
    const { data, error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: callback } });
    if (error || !data.url) return { error: "Impossible de lancer la connexion. Réessayez ou utilisez votre e-mail." };
    redirect(data.url);
  }

  const email = String(form.get("email") ?? "").trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Saisissez une adresse e-mail valide." };
  }
  const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: callback } });
  if (error) return { error: "Le lien n’a pas pu être envoyé. Patientez un instant puis réessayez." };
  return { email };
}

export async function signOut() {
  const client = await getSupabase();
  const { error } = await client?.auth.signOut({ scope: "local" }) ?? {};
  if (error) redirect(`${productPath}?deconnexion=erreur`);
  redirect(productPath);
}
