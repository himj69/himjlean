import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getSupabaseConfig } from "./supabase-config";
import { loginPath } from "./paths";

export const getSupabase = cache(async () => {
  const config = getSupabaseConfig();
  if (!config) return null;

  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values) jar.set(name, value, options);
        } catch {
          // Server Components read cookies. The proxy refreshes them before rendering.
        }
      },
    },
  });
});

export type SessionUser = { id: string; email?: string };

// Les jetons sont signés en ES256 : getClaims vérifie la signature localement avec la clé publique
// mise en cache, sans aller-retour vers le serveur d'authentification à chaque rendu.
// Le proxy rafraîchit la session avant le rendu ; la base applique toujours ses règles RLS.
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const client = await getSupabase();
  if (!client) return null;
  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" && claims.email ? claims.email : undefined };
});

export async function requireUser() {
  const [client, user] = await Promise.all([getSupabase(), getUser()]);
  if (!client || !user) redirect(loginPath);
  return { client, user };
}
