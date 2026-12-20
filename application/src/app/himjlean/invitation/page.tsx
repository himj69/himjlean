import { notFound, redirect } from "next/navigation";
import { PageWrapper } from "@/components/layout";
import { appPath, invitationPath, isInvitationToken, loginPath, organisationPath, productPath } from "@/lib/himjlean/paths";
import { roleLabels, teamError, type Role } from "@/lib/himjlean/roles";
import { getSupabase, getUser, requireUser } from "@/lib/himjlean/supabase";
import { ActionLink, SubmitButton } from "../controls";
import styles from "../workspace.module.css";

export const metadata = { title: "Invitation | himjlean", robots: { index: false, follow: false } };

type Invitation = { status: string; email: string; role: Role; organisation_name: string; inviter_email: string | null };

export default async function InvitationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { jeton, erreur } = await searchParams;
  if (!isInvitationToken(jeton)) notFound();
  const token = jeton;
  const [client, user] = await Promise.all([getSupabase(), getUser()]);
  if (!client) notFound();
  // La lecture par le lien fonctionne avant la connexion : le jeton aléatoire suffit à la protéger.
  const { data } = await client.rpc("himjlean_invitation", { token });
  const invitation = data as Invitation | null;
  const login = `${loginPath}?invitation=${token}`;

  async function respond(form: FormData) {
    "use server";
    const { client } = await requireUser();
    const accepted = form.get("decision") === "accept";
    const { data, error } = await client.rpc("himjlean_respond_invitation", { token, accepted });
    if (error || data?.error) redirect(`${invitationPath(token)}&erreur=${data?.error ?? "inconnue"}`);
    redirect(accepted ? organisationPath(data.organisation_id) : appPath);
  }

  // Se reconnecter avec l'adresse invitée, sans perdre l'invitation.
  async function changeAccount() {
    "use server";
    const client = await getSupabase();
    await client?.auth.signOut({ scope: "local" });
    redirect(login);
  }

  const pending = invitation?.status === "pending";
  const wrongAccount = Boolean(user && invitation && user.email?.toLowerCase() !== invitation.email);
  return <div className={styles.page}>
    <header><PageWrapper className={styles.topbar}>
      <ActionLink href={productPath} className={styles.brand}>himjlean</ActionLink>
    </PageWrapper></header>
    <PageWrapper as="main" className={styles.login}>
      <section className={styles.loginCard}>
        {!invitation || !pending ? <>
          <h1>Invitation indisponible</h1>
          <p>{invitation ? teamError("invitation_unavailable") : "Ce lien d’invitation n’existe pas."} Demandez un nouveau lien à la personne qui vous a invité.</p>
          <ActionLink href={user ? appPath : productPath}>{user ? "Ouvrir himjlean" : "Découvrir himjlean"}</ActionLink>
        </> : <>
          <h1>Rejoindre {invitation.organisation_name}</h1>
          <p>{invitation.inviter_email ?? "Le Propriétaire"} vous invite en tant que {roleLabels[invitation.role]}.</p>
          <small>Invitation pour {invitation.email}</small>
          {typeof erreur === "string" && <p role="alert" className={styles.error}>{teamError(erreur)}</p>}
          {!user && <div className={styles.emailActions}>
            <ActionLink href={login} className={styles.primary}>Se connecter ou créer un compte</ActionLink>
          </div>}
          {wrongAccount && <>
            <p role="alert" className={styles.error}>Vous êtes connecté avec {user?.email ?? "un autre compte"}. Connectez-vous avec {invitation.email} pour répondre.</p>
            <form action={changeAccount} className={styles.emailActions}>
              <SubmitButton className={styles.primary} pendingLabel="Déconnexion…">Changer de compte</SubmitButton>
            </form>
          </>}
          {user && !wrongAccount && <form action={respond} className={styles.emailActions}>
            <SubmitButton name="decision" value="decline" pendingLabel="Refus…">Refuser</SubmitButton>
            <SubmitButton name="decision" value="accept" className={styles.primary} pendingLabel="Acceptation…">Accepter</SubmitButton>
          </form>}
        </>}
      </section>
    </PageWrapper>
  </div>;
}

