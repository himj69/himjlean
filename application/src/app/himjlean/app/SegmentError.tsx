"use client";

import { useEffect } from "react";
import { Button } from "../controls";
import styles from "../workspace.module.css";

// Erreur pleine zone, utilisée seulement quand aucune donnée ne peut être affichée.
// La coque reste en place : seul le contenu principal est remplacé.
export function SegmentError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <section className={styles.empty} role="alert">
    <h2>Impossible d’afficher cette page</h2>
    <p>Le chargement a échoué. Réessayez dans un instant.</p>
    <Button className={styles.primary} onClick={() => retry()}>Réessayer</Button>
  </section>;
}
