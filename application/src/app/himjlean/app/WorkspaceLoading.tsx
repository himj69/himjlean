import styles from "../workspace.module.css";

// Squelette de l'espace pendant un chargement direct : la structure apparaît tout de suite,
// la barre de progression et le message disent que le contenu arrive.
export function WorkspaceLoading() {
  return (
    <div className={styles.page} data-workspace-loading>
      <div className={styles.progress} data-progress />
      <div className={`${styles.shell} ${styles.withSidebar}`}>
        <header className={styles.topbar}>
          <div className={styles.context}><span className={styles.skeleton} style={{ width: 180, height: 40 }} /></div>
          <div className={styles.headerActions}>
            <span className={styles.skeleton} style={{ width: 40, height: 40 }} />
            <span className={styles.skeleton} style={{ width: 40, height: 40 }} />
          </div>
        </header>
        <aside className={styles.sidebar}>
          <span className={styles.skeleton} style={{ width: 120, height: 28 }} />
          <span className={styles.skeleton} style={{ width: "100%", height: 36 }} />
          <span className={styles.skeleton} style={{ width: "100%", height: 36 }} />
          <span className={styles.skeleton} style={{ width: "100%", height: 36 }} />
        </aside>
        <main className={styles.main}>
          <p role="status" className={styles.loadingLabel}>Chargement de votre espace…</p>
          <span className={styles.skeleton} style={{ width: 260, height: 44 }} />
          <span className={styles.skeleton} style={{ width: "min(560px, 100%)", height: 76 }} />
          <span className={styles.skeleton} style={{ width: "min(560px, 100%)", height: 76 }} />
        </main>
      </div>
    </div>
  );
}
