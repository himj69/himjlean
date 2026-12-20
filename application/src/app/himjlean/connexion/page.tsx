import { redirect } from "next/navigation";
import { PageWrapper } from "@/components/layout";
import { appPath, invitationPath, isInvitationToken, isMcpAuthorizationId, productPath } from "@/lib/himjlean/paths";
import { getSupabase, getUser } from "@/lib/himjlean/supabase";
import { ActionLink } from "../controls";
import styles from "../workspace.module.css";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Connexion | himjlean", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: PageProps<"/himjlean/connexion">) {
  const [query, client] = await Promise.all([searchParams, getSupabase()]);

  const mcp = typeof query.mcp === "string" && isMcpAuthorizationId(query.mcp) ? query.mcp : undefined;
  const invitation = isInvitationToken(query.invitation) ? query.invitation : undefined;
  const returnPath = typeof query.retour === "string" && (
    query.retour === productPath
    || query.retour.startsWith(`${productPath}?`)
    || query.retour.startsWith(`${productPath}#`)
  ) ? query.retour : productPath;
  if (await getUser()) redirect(mcp ? `/himjlean/auth/mcp?authorization_id=${mcp}` : invitation ? invitationPath(invitation) : appPath);
  // L'invitation impose son adresse : le champ e-mail est pré-rempli et non modifiable.
  const invitedEmail = invitation && client
    ? (await client.rpc("himjlean_invitation", { token: invitation })).data?.email as string | undefined
    : undefined;

  return (
    <div className={styles.page}>
      <header><PageWrapper className={styles.topbar}>
        <ActionLink href={productPath} className={styles.brand}>himjlean</ActionLink>
        <ActionLink href={returnPath}>Retour</ActionLink>
      </PageWrapper></header>
      <PageWrapper as="main" className={styles.login}>
        <LoginForm mcp={mcp} invitation={invitation} invitedEmail={invitedEmail} failed={query.erreur === "lien"} configured={Boolean(client)} />
      </PageWrapper>
    </div>
  );
}
