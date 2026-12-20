"use client";

import { SegmentError } from "./SegmentError";
import styles from "../workspace.module.css";

// Erreur hors d’une organisation : pas de coque à conserver.
export default function WorkspaceError(props: { error: unknown; retry: () => void }) {
  return <div className={`${styles.page} ${styles.workspaceLoading}`}><SegmentError {...props} /></div>;
}
