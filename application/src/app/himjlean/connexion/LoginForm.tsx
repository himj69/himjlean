"use client";

import { useActionState, useState } from "react";
import { signIn } from "../auth-actions";
import { Button, SubmitButton } from "../controls";
import styles from "../workspace.module.css";

function EmailActions({ email, mcp, invitation, onEdit }: { email: string; mcp?: string; invitation?: string; onEdit: () => void }) {
  const [state, dispatch, pending] = useActionState(signIn, {});

  return (
    <form action={dispatch} aria-busy={pending}>
      <input type="hidden" name="mcp" value={mcp ?? ""} />
      <input type="hidden" name="invitation" value={invitation ?? ""} />
      <input type="hidden" name="email" value={email} />
      <div className={styles.emailActions}>
        {!invitation && <Button onClick={onEdit} disabled={pending}>Modifier l’adresse</Button>}
        <Button type="submit" className={styles.primary} pending={pending}>
          {pending ? "Envoi en cours…" : "Renvoyer un lien"}
        </Button>
      </div>
      {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      <div role="status">{!pending && state.email && <p>Un nouveau lien a été envoyé.</p>}</div>
    </form>
  );
}

export function LoginForm({ failed, configured, mcp, invitation, invitedEmail }: {
  failed: boolean; configured: boolean; mcp?: string; invitation?: string; invitedEmail?: string;
}) {
  const [state, dispatch, pending] = useActionState(signIn, {});
  const [address, setAddress] = useState(invitedEmail ?? "");
  const [dismissedState, setDismissedState] = useState<typeof state>();
  const sentEmail = state !== dismissedState ? state.email : undefined;
  const error = state.error || (failed && !state.email ? "Ce lien ou cette connexion n’est plus valide. Réessayez." : undefined);

  return (
    <section className={styles.loginCard}>
      {sentEmail ? <>
        <h1 tabIndex={-1} ref={(node) => node?.focus()}>Vérifiez votre boîte mail</h1>
        <p>Nous avons envoyé un lien de connexion à <strong>{sentEmail}</strong>.</p>
        <p>Cliquez sur le lien reçu pour ouvrir himjlean.</p>
        <EmailActions mcp={mcp} invitation={invitation} email={sentEmail} onEdit={() => setDismissedState(state)} />
      </> : <>
        <h1>{invitedEmail ? "Connectez-vous pour répondre à l’invitation" : "Commencez maintenant"}</h1>
        <div className={styles.form}>
          <form action={dispatch} className={styles.providers} aria-busy={pending}>
            <input type="hidden" name="mcp" value={mcp ?? ""} />
            <input type="hidden" name="invitation" value={invitation ?? ""} />
            <SubmitButton name="provider" value="github" disabled={pending || !configured} pendingLabel="Ouverture de GitHub…">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
                <path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.64-1.25-1.64-1.02-.7.08-.68.08-.68 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.64 1.22 3.28.93.1-.73.39-1.22.71-1.5-2.5-.29-5.13-1.25-5.13-5.56 0-1.23.44-2.23 1.16-3.02-.12-.28-.5-1.43.11-2.98 0 0 .95-.3 3.1 1.15a10.8 10.8 0 0 1 5.65 0c2.15-1.46 3.1-1.15 3.1-1.15.61 1.55.23 2.7.11 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.03.76 2.08v3.09c0 .3.2.65.77.54A11.25 11.25 0 0 0 12 .75Z" />
              </svg>
              Continuer avec GitHub
            </SubmitButton>
            <SubmitButton name="provider" value="google" disabled={pending || !configured} pendingLabel="Ouverture de Google…">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.19 3.32v2.77h3.56c2.08-1.92 3.27-4.75 3.27-8.1Z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.29-2.65l-3.56-2.77c-.98.66-2.24 1.06-3.73 1.06-2.87 0-5.3-1.94-6.17-4.55H2.18v2.84A11 11 0 0 0 12 23Z" />
                <path fill="#FBBC05" d="M5.83 14.09A6.61 6.61 0 0 1 5.48 12c0-.73.13-1.43.35-2.09V7.07H2.18a11 11 0 0 0 0 9.86l3.65-2.84Z" />
                <path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.58 10.58 0 0 0 12 1a11 11 0 0 0-9.82 6.07l3.65 2.84C6.7 7.3 9.13 5.36 12 5.36Z" />
              </svg>
              Continuer avec Google
            </SubmitButton>
          </form>
          <p className={styles.separator}>ou</p>
          <form action={dispatch} className={styles.form} aria-busy={pending}>
            <input type="hidden" name="mcp" value={mcp ?? ""} />
            <input type="hidden" name="invitation" value={invitation ?? ""} />
            <label>Adresse e-mail
              <input name="email" type="email" required autoComplete="email" maxLength={254} readOnly={Boolean(invitedEmail)} ref={(node) => { if (dismissedState === state) node?.focus(); }} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="vous@exemple.fr" />
            </label>
            <Button type="submit" className={styles.primary} disabled={!configured} pending={pending}>
              {pending ? "Connexion en cours…" : "Envoyer un lien de connexion"}
            </Button>
          </form>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {!configured && <p role="status">La connexion est indisponible pour le moment.</p>}
      </>}
      <small>En continuant, vous acceptez les conditions d’utilisation et la politique de confidentialité de himjlean.</small>
    </section>
  );
}
