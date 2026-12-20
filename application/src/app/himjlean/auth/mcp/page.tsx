import { notFound, redirect } from "next/navigation";
import { PageWrapper } from "@/components/layout";
import { getMcpConfig, mcpClientIds } from "@/lib/himjlean/mcp-config";
import { isMcpAuthorizationId, loginPath, productPath } from "@/lib/himjlean/paths";
import { getSupabase, getUser, requireUser } from "@/lib/himjlean/supabase";
import { ActionLink, SubmitButton } from "../../controls";
import styles from "../../workspace.module.css";

export default async function McpConsent({ searchParams }: PageProps<"/himjlean/auth/mcp">) {
  const { authorization_id: requestedId, error } = await searchParams;
  if (!getMcpConfig() || typeof requestedId !== "string" || !isMcpAuthorizationId(requestedId)) notFound();
  const id = requestedId;
  const [client, user] = await Promise.all([getSupabase(), getUser()]);
  if (!client || !user) redirect(`${loginPath}?mcp=${id}`);
  const { data } = await client.auth.oauth.getAuthorizationDetails(id);
  if (data && "redirect_url" in data) redirect(data.redirect_url);
  if (!data || !mcpClientIds().includes(data.client.id)) notFound();

  async function decide(form: FormData) {
    "use server";
    if (!getMcpConfig()) notFound();
    const { client } = await requireUser();
    const { data: current } = await client.auth.oauth.getAuthorizationDetails(id);
    if (!current || !("client" in current) || !mcpClientIds().includes(current.client.id)) notFound();
    const decision = form.get("decision");
    if (decision !== "allow" && decision !== "deny") notFound();
    const result = decision === "allow"
      ? await client.auth.oauth.approveAuthorization(id)
      : await client.auth.oauth.denyAuthorization(id);
    if (result.error) redirect(`/himjlean/auth/mcp?authorization_id=${id}&error=1`);
    redirect(result.data.redirect_url);
  }

  // Le navigateur réutilise la session ouverte sans demander le compte : qui possède plusieurs comptes
  // doit pouvoir le voir et en changer avant d'autoriser. L'autorisation reste en attente pendant ce temps.
  async function changeAccount() {
    "use server";
    if (!getMcpConfig()) notFound();
    const client = await getSupabase();
    await client?.auth.signOut({ scope: "local" });
    redirect(`${loginPath}?mcp=${id}`);
  }

  // Même structure que la connexion : en-tête, puis une carte centrée.
  const agent = data.client.name || "votre agent de code";
  return <div className={styles.page}>
    <header><PageWrapper className={styles.topbar}>
      <ActionLink href={productPath} className={styles.brand}>himjlean</ActionLink>
    </PageWrapper></header>
    <PageWrapper as="main" className={styles.login}>
      <section className={styles.loginCard}>
        <h1>Autoriser {agent} à utiliser himjlean</h1>
        <p>{agent} pourra lire vos projets himjlean et gérer leurs tâches.</p>
        <small>Compte : {user.email ?? "compte sans adresse e-mail"}</small>
        {error && <p role="alert" className={styles.error}>Impossible de terminer l’autorisation. Réessayez.</p>}
        <form action={decide} className={styles.emailActions}>
          <SubmitButton name="decision" value="deny" pendingLabel="Refus…">Refuser</SubmitButton>
          <SubmitButton name="decision" value="allow" className={styles.primary} pendingLabel="Autorisation…">Autoriser {agent}</SubmitButton>
        </form>
        <form action={changeAccount} className={styles.emailActions}>
          <SubmitButton className={styles.signOut} pendingLabel="Déconnexion…">Changer de compte</SubmitButton>
        </form>
        <small>Vous pouvez retirer cet accès à tout moment dans Connexions MCP.</small>
      </section>
    </PageWrapper>
  </div>;
}
