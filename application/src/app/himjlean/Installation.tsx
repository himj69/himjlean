"use client";

import { useEffect, useState } from "react";
import { documentationId } from "@/lib/himjlean/documentation";
import { agentNames, agents, type Agent } from "@/lib/himjlean/installation";
import type { installationGuide } from "@/lib/himjlean/install-config";
import { ActionLink, Button, CopyButton } from "./controls";
import { AgentLogo } from "./AgentLogo";
import { scrollToSection } from "./DocumentationChrome";
import styles from "./page.module.css";

type Guide = ReturnType<typeof installationGuide>;

export function ProductNavigation() {
  const [section, setSection] = useState("produit");
  useEffect(() => {
    function sync() {
      const zone = document.getElementById(documentationId);
      const atBottom = window.scrollY > 0 && Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
      setSection(zone && (zone.getBoundingClientRect().top < window.innerHeight / 2 || atBottom)
        ? documentationId : "produit");
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  return <nav className={styles.navigation} aria-label="Navigation himjlean">
    {[{ id: "produit", label: "Produit" }, { id: documentationId, label: "Documentation" }].map(({ id, label }) => <ActionLink key={id} href={`#${id}`}
      aria-current={section === id ? "location" : undefined} className={section === id ? styles.current : undefined}
      onClick={event => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (scrollToSection(id)) event.preventDefault();
      }}>{label}</ActionLink>)}
  </nav>;
}

function Code({ text, label }: { text: string; label: string }) {
  return <div className={styles.installCode}>
    <pre tabIndex={0}><code>{text}</code></pre>
    <CopyButton value={text} name={label} />
  </div>;
}

function Authenticate({ agent }: { agent: Agent }) {
  return agent === "claude-code"
    ? <p>Dans une nouvelle session Claude Code en terminal, tapez <code>/mcp</code>, sélectionnez <strong>himjlean</strong>, puis <strong>Authenticate</strong>.</p>
    : <Code text={agent === "codex" ? "codex mcp login himjlean" : "opencode mcp auth himjlean"} label="Commande de connexion" />;
}

export function Installation({ agent, guide }: { agent: Agent; guide: Guide }) {
  const [selected, setSelected] = useState(agent);
  const [advanced, setAdvanced] = useState(false);
  const commands = guide.commands?.[selected];
  const openCode = selected === "opencode";
  return <section id="installation" tabIndex={-1} className={styles.installation} aria-labelledby="installation-title">
    <h2 id="installation-title">Installer <span className={styles.highlight}>himjlean</span></h2>
    <p className={styles.installIntro}>Connectez votre agent de code à vos projets, tâches et cadrages. Le MCP donne accès à vos données ; le skill guide votre agent dans leur utilisation.</p>
    <div className={styles.agentPicker} role="group" aria-label="Choisir un agent de code">
      {agents.map(choice => <Button key={choice} aria-pressed={selected === choice} onClick={() => {
        setSelected(choice);
        const url = new URL(location.href);
        url.searchParams.set("client", choice);
        history.replaceState(null, "", url);
      }}><AgentLogo agent={choice} />{agentNames[choice]}</Button>)}
    </div>
    <div className={styles.installPanel} key={selected}>
      <h3>{agentNames[selected]} {openCode && <span className={styles.beta}>Bêta</span>}</h3>
      {!commands ? <p>{guide.commands ? "La configuration de cet agent n’est pas disponible dans cet environnement." : "Installation publique bientôt disponible."}</p>
        : <>
          {guide.dev && <p className={styles.installMeta}>Bêta privée · serveur local et accès au dépôt GitHub requis pour le plugin ou le skill.</p>}
          <ol className={styles.installSteps}>
            <li><strong>{openCode ? "Configurer le MCP et installer le skill" : "Installer le plugin"}</strong>
              {openCode && <p>Fusionnez l’entrée <code>himjlean</code> sous <code>mcp.servers</code> dans votre fichier <code>opencode.json</code> V2. Conservez les autres serveurs déjà configurés.</p>}
              <Code text={commands.setup} label={openCode ? "Configuration OpenCode" : "Commandes d’installation"} />
              {openCode && <Code text={guide.skill} label="Commande d’installation du skill" />}
            </li>
            <li><strong>Autoriser himjlean</strong>
              <Authenticate agent={selected} />
              <p>Dans le navigateur, vérifiez le compte himjlean affiché, puis autorisez l’accès.</p>
            </li>
            <li><strong>Vérifier la connexion</strong>
              <p>Dans une nouvelle conversation, essayez cette demande :</p>
              <Code text="Liste les projets de mon organisation avec himjlean." label="Demande de vérification" />
            </li>
          </ol>
          <Button aria-expanded={advanced} aria-controls="installation-separee" onClick={() => setAdvanced(value => !value)}>Installation séparée</Button>
          <div id="installation-separee" hidden={!advanced} className={styles.advanced}>
            <h4>MCP</h4>
            <p>{selected === "codex" ? "Ajoutez ou fusionnez ce bloc dans votre config.toml, puis connectez le serveur." : openCode ? "Fusionnez cette configuration avec votre opencode.json, puis connectez le serveur." : "Déclarez le serveur depuis le terminal, puis autorisez-le dans Claude Code."}</p>
            <Code text={commands.mcp} label="Configuration du MCP" />
            <Authenticate agent={selected} />
            <h4 className={styles.skillHeading}>Skill himjlean</h4>
            <p>Les consignes sont disponibles séparément. Les opérations sur un projet nécessitent aussi le MCP.</p>
            <Code text={guide.skill} label="Commande d’installation du skill" />
          </div>
        </>}
    </div>
  </section>;
}

