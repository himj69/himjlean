"use client";

import { AnimatedButton, LANDING_PRIMARY_CTA_THEME } from "@/components/buttons";

import { useRouter } from "next/navigation";
import { appPath, loginPath } from "@/lib/himjlean/paths";

import styles from "./page.module.css";

function loginWithReturnPath() {
  const returnPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  return `${loginPath}?retour=${encodeURIComponent(returnPath)}`;
}

export function ConnectionButton() {
  const router = useRouter();
  return (
    <AnimatedButton
      label="Connexion"
      accessibilityLabel="Connexion"
      onPress={() => router.push(loginWithReturnPath())}
      icon={null}
      width="auto"
      height="var(--header-compact-cta-height)"
      className={styles.connection}
      blur={0}
      surfaceStyle={{ background: "transparent", boxShadow: "none", backdropFilter: "none", WebkitBackdropFilter: "none" }}
      labelStyle={{ fontSize: "var(--header-font-size)", fontWeight: 600 }}
      colors={{ text: "var(--color-muted-white)", background: "transparent", border: "var(--color-header-border)", highlight: "rgba(255,255,255,0.12)" }}
    />
  );
}

export function TrialButton({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  return (
    <AnimatedButton
      label="Essayer himjlean gratuitement"
      accessibilityLabel="Essayer himjlean gratuitement"
      onPress={() => router.push(signedIn ? appPath : loginWithReturnPath())}
      allowWideGesture
      icon={null}
      width="100%"
      height="var(--header-cta-height)"
      className={styles.trial}
      style={{ marginTop: 12 }}
      colors={LANDING_PRIMARY_CTA_THEME.colors}
      surfaceStyle={{ boxShadow: "0 18px 48px rgba(44, 30, 62, 0.28)" }}
      labelStyle={{ fontWeight: 700 }}
    />
  );
}
