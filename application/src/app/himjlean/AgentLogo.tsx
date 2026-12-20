import Image from "next/image";
import type { Agent } from "@/lib/himjlean/installation";
import styles from "./workspace.module.css";

const brand = { codex: "openai", "claude-code": "claude-ai-icon", opencode: "opencode" } satisfies Record<Agent, string>;

export function AgentLogo({ agent }: { agent: Agent }) {
  const src = `/images/himjlean-${brand[agent]}.svg`;
  // Le logo de Codex est un blanc cassé d'un seul tracé : en masque, il suit la couleur du texte
  // et passe en noir sur le thème clair. Claude Code et OpenCode se lisent sur les deux fonds.
  if (agent === "codex") {
    return <span data-agent-logo aria-hidden="true" className={styles.agentMask} style={{ "--agent-logo": `url(${src})` } as React.CSSProperties} />;
  }
  return <Image data-agent-logo src={src} alt="" width={20} height={20} unoptimized />;
}
