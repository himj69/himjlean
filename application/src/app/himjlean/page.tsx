import type { Metadata } from "next";
import Image from "next/image";

import { PageWrapper } from "@/components/layout";

import { getUser } from "@/lib/himjlean/supabase";
import { installationGuide } from "@/lib/himjlean/install-config";
import { agents } from "@/lib/himjlean/installation";
import { AccountMenu } from "./AccountMenu";
import { ConnectionButton, TrialButton } from "./HimjleanButtons";
import styles from "./page.module.css";
import { Documentation } from "./Documentation";
import { ProductNavigation } from "./Installation";
import { WorkspaceShortcut } from "./WorkspaceShortcut";

export const metadata: Metadata = {
  title: "himjlean",
  description: "Gérez vos tâches de développement avec votre agent de code, puis visualisez et modifiez dans l’interface le travail réalisé pour votre client. Installation et documentation du serveur MCP himjlean.",
};

export default async function HimjleanPage({ searchParams }: PageProps<"/himjlean">) {
  const [user, query] = await Promise.all([getUser(), searchParams]);
  const agent = agents.find(item => item === query.client) ?? "codex";
  return (
    <div className={styles.page}>
      <header className={styles.stickyHeader}>
        <PageWrapper className={styles.header}>
          <span className={styles.wordmark}>himjlean</span>
          <ProductNavigation />
          {user ? <div className={styles.headerActions}>
            <WorkspaceShortcut accountId={user.id} dashboard labelClassName={styles.dashboardLabel} />
            <AccountMenu email={user.email ?? "Compte himjlean"} publicPage />
          </div> : <ConnectionButton />}
        </PageWrapper>
      </header>

      <main>
      <PageWrapper id="produit" tabIndex={-1} className={styles.hero}>
        <div className={styles.intro}>
          <h1>Un <span className={styles.highlight}>serveur MCP</span> et une interface web pour gérer vos tâches de développement depuis votre agent de code.</h1>
          <ul className={styles.points}>
            <li><strong>Serveur MCP.</strong> Codex, Claude Code et OpenCode lisent vos projets, créent et mettent à jour vos tâches directement, sans copier-coller.</li>
            <li><strong>Interface web.</strong> Consultez et modifiez toutes les tâches, et visualisez clairement le travail réalisé pour votre client.</li>
          </ul>
          <TrialButton signedIn={Boolean(user)} />
          {query.deconnexion === "erreur" && <p role="alert">La déconnexion a échoué. Réessayez depuis le menu du compte.</p>}
        </div>

        <figure className={styles.preview}>
          <Image
            src="/images/agent-code-vers-himjlean.svg"
            alt="Un agent de code demande où l’inscription coince, puis himjlean transforme cette question en constat et en tâche."
            fill
            sizes="(max-width: 55rem) 100vw, 55vw"
            className={styles.previewImage}
            priority
          />
        </figure>
      </PageWrapper>
      <PageWrapper><Documentation agent={agent} guide={installationGuide()} /></PageWrapper>
      </main>
    </div>
  );
}
