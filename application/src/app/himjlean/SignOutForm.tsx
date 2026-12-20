"use client";

import { signOut } from "./auth-actions";
import { SubmitButton } from "./controls";
import styles from "./workspace.module.css";

export function SignOutForm() {
  return (
    <form action={signOut}>
      <SubmitButton className={styles.signOut} pendingLabel="Déconnexion…">Se déconnecter</SubmitButton>
    </form>
  );
}
