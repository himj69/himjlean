"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { documentationId, type DocGroupName } from "@/lib/himjlean/documentation";
import { ActionLink, Button, Disclosure, Icon } from "./controls";
import styles from "./documentation.module.css";

export type DocLink = { id: string; title: string };
export type DocNavGroup = { label: DocGroupName; items: DocLink[] };

// Rubrique demandée par un clic : tant que le défilement dure, elle reste la rubrique courante,
// pour que l'adresse partagée soit bien celle que la personne a choisie.
let requested: { id: string; until: number } | null = null;

// Même geste que la navigation du haut : on garde l'ancre dans l'adresse, on donne le focus
// à la rubrique pour le clavier, puis on fait défiler en douceur.
export function scrollToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return false;
  requested = { id, until: Date.now() + 1200 };
  if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  return true;
}

// Suit la rubrique visible et écrit son ancre dans l'adresse, pour partager un lien précis.
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string>();

  useEffect(() => {
    function sync() {
      const zone = document.getElementById(documentationId);
      if (!zone) return;
      if (requested && Date.now() < requested.until && ids.includes(requested.id)) {
        setActive(requested.id);
        return;
      }
      const marker = window.innerHeight * 0.3;
      if (zone.getBoundingClientRect().top > marker) {
        setActive(undefined);
        return;
      }
      const atBottom = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
      if (atBottom) {
        setActive(ids.at(-1));
        return;
      }
      let current = ids[0];
      for (const id of ids) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= marker) current = id;
      }
      setActive(current);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [ids]);

  useEffect(() => {
    if (!active || location.hash === "#" + active) return;
    history.replaceState(null, "", "#" + active);
  }, [active]);

  return active;
}

const menuStorageKey = "himjlean-doc-menu";

// Mise en page de la documentation : menu collé à gauche sur grand écran, barre de rubriques
// collée sous l'en-tête sur petit écran, et contenu rendu côté serveur passé en enfants.
export function DocumentationLayout({ groups, children }: { groups: DocNavGroup[]; children: ReactNode }) {
  const ids = groups.flatMap(group => group.items.map(item => item.id));
  const active = useActiveSection(ids);
  const [hidden, setHidden] = useState(false);

  // Le choix de la personne est relu après le rendu, comme les autres menus de l'espace.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { setHidden(localStorage.getItem(menuStorageKey) === "masque"); } catch { /* navigation privée : le menu reste ouvert */ }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function toggle(next: boolean) {
    setHidden(next);
    try { localStorage.setItem(menuStorageKey, next ? "masque" : "ouvert"); } catch { /* le choix vaut pour cette page */ }
  }

  const link = (item: DocLink, onNavigate?: () => void) => (
    <ActionLink key={item.id} href={"#" + item.id} className={styles.navLink}
      aria-current={active === item.id ? "location" : undefined}
      data-active={active === item.id || undefined}
      onClick={event => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (!scrollToSection(item.id)) return;
        event.preventDefault();
        onNavigate?.();
      }}>{item.title}</ActionLink>
  );

  const entries = (onNavigate?: () => void) => groups.map(group => <div key={group.label} className={styles.navGroup}>
    <span className={styles.navGroupLabel}>{group.label}</span>
    {group.items.map(item => link(item, onNavigate))}
  </div>);

  return <div id={documentationId} tabIndex={-1} className={styles.documentation}>
    <div className={styles.sidebar} hidden={hidden || undefined}>
      <nav aria-label="Rubriques de la documentation" className={styles.sidebarInner}>
        <div className={styles.sidebarHead}>
          <span className={styles.sidebarTitle}>Documentation</span>
          <Button className={styles.sidebarToggle} onClick={() => toggle(true)}>Masquer</Button>
        </div>
        {entries()}
      </nav>
    </div>
    {hidden && <div className={styles.sidebarCollapsed}>
      <Button className={styles.sidebarToggle} onClick={() => toggle(false)}>Rubriques</Button>
    </div>}
    <div className={styles.content}>
      <div className={styles.mobileBar}>
        <Disclosure name="Rubriques" className={styles.mobileMenu}
          label={<><Icon name="menu" /><span>{groups.flatMap(group => group.items).find(item => item.id === active)?.title ?? "Rubriques"}</span><Icon name="chevron" /></>}>
          {entries(() => {
            const menu = document.querySelector<HTMLDetailsElement>("." + styles.mobileMenu);
            if (menu) menu.open = false;
          })}
        </Disclosure>
      </div>
      {children}
    </div>
  </div>;
}

// Barre fine en haut de l'écran : elle montre l'avancée de la lecture dans la documentation.
export function ReadingProgress() {
  const [ratio, setRatio] = useState(0);

  useEffect(() => {
    function sync() {
      const zone = document.getElementById(documentationId);
      if (!zone) return;
      const rect = zone.getBoundingClientRect();
      const scrollable = rect.height - window.innerHeight;
      const read = scrollable > 0 ? -rect.top / scrollable : Number(rect.top <= 0);
      setRatio(Math.min(1, Math.max(0, read)));
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  return <div className={styles.progress} data-visible={ratio > 0 || undefined} aria-hidden="true">
    <span className={styles.progressBar} style={{ transform: "scaleX(" + ratio + ")" }} />
  </div>;
}

// Rubrique qui apparaît en douceur la première fois qu'elle entre dans l'écran.
export function RevealSection({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = section.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin: "0px 0px -8% 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return <section ref={section} id={id} tabIndex={-1} aria-label={label}
    className={styles.section} data-visible={visible || undefined}>{children}</section>;
}

export function BackToTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    function sync() {
      const zone = document.getElementById(documentationId);
      setShown(Boolean(zone) && zone!.getBoundingClientRect().top < 0);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, []);

  return <Button className={styles.backToTop} hidden={!shown || undefined} aria-label="Revenir en haut de la page"
    onClick={() => {
      history.pushState(null, "", location.pathname + location.search);
      window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }}>Haut de page</Button>;
}
