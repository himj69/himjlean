"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition, type ButtonHTMLAttributes, type ComponentProps, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import useLiquidGlassButtonAnimation from "@/hooks/useLiquidGlassButtonAnimation";
import { documentationPath } from "@/lib/himjlean/installation";
import { appPath } from "@/lib/himjlean/paths";
import { restrictedLabel } from "@/lib/himjlean/roles";
import { usePendingCount, usePendingTracker } from "./pending-store";
import styles from "./workspace.module.css";

function noop() {}

function useControlMotion(disabled = false) {
  const reduced = useReducedMotion();
  const animation = useLiquidGlassButtonAnimation({ disabled: disabled || Boolean(reduced), nativeActivation: true, onActivate: noop, allowWideGesture: true });
  return {
    events: disabled || reduced ? {} : animation.buttonProps,
    visual: <motion.span aria-hidden="true" className={styles.controlVisual} style={animation.visualStyle} />,
    contentStyle: animation.visualStyle,
  };
}

// Indicateur d'attente discret, figé quand le mouvement est réduit.
export function Spinner() {
  return <span className={styles.spinner} aria-hidden="true" />;
}

// pending : le bouton se désactive, s'annonce occupé, affiche l'indicateur et alimente la barre de progression.
export function Button({ children, className = "", pending = false, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean }) {
  const disabled = Boolean(props.disabled) || pending;
  const { events, visual, contentStyle } = useControlMotion(disabled);
  usePendingTracker(pending);
  return (
    <button type="button" {...events} {...props} disabled={disabled} aria-busy={pending || undefined} data-pending={pending || undefined}
      className={`${styles.control} ${className}`}>
      {visual}<motion.span className={styles.controlContent} style={contentStyle}>{pending && <Spinner />}{children}</motion.span>
    </button>
  );
}

// Bouton d'un formulaire à action serveur : il suit l'envoi du formulaire qui le contient.
// Avec name et value, seul le bouton qui a envoyé le formulaire affiche son libellé d'attente.
export function SubmitButton({ children, pendingLabel, name, value, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel: string; name?: string; value?: string }) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!name || data?.get(name) === value);
  return <Button type="submit" name={name} value={value} {...props} disabled={props.disabled || pending} pending={mine}>
    {mine ? pendingLabel : children}
  </Button>;
}

// Action que le rôle de la personne ne permet pas : visible et focalisable, mais sans effet.
// L'infobulle s'affiche au survol et au focus clavier.
export function RestrictedButton({ children, className = "" }: { children: ReactNode; className?: string }) {
  const tooltip = useId();
  return <span className={styles.restricted}>
    <button type="button" aria-disabled="true" aria-describedby={tooltip} className={`${styles.control} ${className}`}>
      <span aria-hidden="true" className={styles.controlVisual} />
      <span className={styles.controlContent}>{children}</span>
    </button>
    <span role="tooltip" id={tooltip} className={styles.tooltip}>{restrictedLabel}</span>
  </span>;
}

// Barre fine en haut de l'espace : elle apparaît après 150 ms d'attente pour ne pas clignoter.
export function ProgressBar() {
  const active = usePendingCount() > 0;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setLate(true), 150);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [active]);
  const visible = active && late;
  return <div className={styles.progress} data-progress={visible || undefined} aria-hidden={!visible}>
    {visible && <span role="status" className={styles.srOnly}>Chargement…</span>}
  </div>;
}

// Lien en cours d’ouverture : un point discret, annoncé aux lecteurs d’écran, sans décaler le contenu.
function LinkPending() {
  const { pending } = useLinkStatus();
  usePendingTracker(pending);
  return pending ? <span data-link-pending className={styles.linkPending}><span className={styles.srOnly}>Chargement en cours</span></span> : null;
}

const inWorkspace = (href: ComponentProps<typeof Link>["href"]) =>
  typeof href === "string" && (href === appPath || href.startsWith(`${appPath}/`) || href.startsWith(`${appPath}?`));

// Les liens de l’espace connecté se préchargent en entier à l’intention (survol, focus, toucher) :
// Next ne précharge pas seul une page dynamique. Les autres liens gardent le préchargement de Next.
export function ActionLink({ children, className = "", prefetch, onMouseEnter, onFocus, onTouchStart, ...props }: ComponentProps<typeof Link>) {
  const { events, visual, contentStyle } = useControlMotion();
  const intent = prefetch === undefined && inWorkspace(props.href);
  const [warm, setWarm] = useState(false);
  const show = () => { if (intent) setWarm(true); };
  return (
    <Link {...events} draggable={false} {...props} prefetch={intent ? warm : prefetch} className={`${styles.control} ${className}`}
      onMouseEnter={event => { onMouseEnter?.(event); show(); }}
      onFocus={event => { onFocus?.(event); show(); }}
      onTouchStart={event => { onTouchStart?.(event); show(); }}>
      {visual}<motion.span className={styles.controlContent} style={contentStyle}>{children}<LinkPending /></motion.span>
    </Link>
  );
}

const paths = {
  account: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  help: "M9 9a3 3 0 1 1 5 2.2c-1.6 1-2 1.5-2 3 M12 18h.01",
  chevron: "m6 9 6 6 6-6",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  building: "M4 21h16M6 21V4h9v17m0-12h3v12M9 8h3m-3 4h3m-3 4h3",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  menu: "M4 6h16M4 12h16M4 18h16",
  overview: "m3 10 9-7 9 7v10H3z M9 20v-6h6v6",
  diagnostic: "M2 12h5l3-7 4 14 3-7h5",
  tasks: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M8 12l3 3 5-6",
  more: "M12 5h.01M12 12h.01M12 19h.01",
  close: "M6 6l12 12M18 6 6 18",
  back: "m11 5-7 7 7 7M4 12h16",
  sun: "M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  moon: "M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.5 6.5 0 0 0 10 10Z",
  bell: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

// Même configuration que les boutons thème et compte : un vrai bouton, donc la déformation à l'appui
// maintenu fonctionne. La navigation passe par une transition pour garder l'état d'attente.
export function HelpButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <Button className={styles.iconButton} aria-label="Documentation himjlean" pending={pending}
    onClick={() => startTransition(() => router.push(documentationPath()))}>
    {!pending && <Icon name="help" />}
  </Button>;
}

// Marque du caméléon, teintée par l'accent du thème courant.
export function BrandMark() {
  return <span className={styles.mark} aria-hidden="true" />;
}

// Barre oblique fine entre deux éléments du fil d'Ariane.
export function CrumbSeparator() {
  return <span className={styles.crumbSep} aria-hidden="true">
    <svg viewBox="0 0 16 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M12 3 4 21" /></svg>
  </span>;
}

// Thème clair ou sombre de l'espace, mémorisé dans le navigateur. Même forme que l'aide et le compte.
const themeListeners = new Set<() => void>();
const readTheme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

export function ThemeToggle() {
  const theme = useSyncExternalStore(listener => {
    themeListeners.add(listener);
    return () => { themeListeners.delete(listener); };
  }, readTheme, () => "dark");
  const next = theme === "light" ? "dark" : "light";
  return <Button className={styles.iconButton} aria-label={next === "light" ? "Passer en thème clair" : "Passer en thème sombre"} onClick={() => {
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("himjlean-theme", next); } catch { /* navigation privée : le thème vaut pour cette page seulement */ }
    for (const listener of themeListeners) listener();
  }}><Icon name={theme === "light" ? "moon" : "sun"} /></Button>;
}

export function RetryButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <Button pending={pending} onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Actualisation…" : "Réessayer"}
  </Button>;
}

// Copie une chaîne à coller telle quelle, en confirmant brièvement l'action.
export function CopyButton({ value, name, className = "" }: { value: string; name: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  const label = state === "done" ? "Copié" : state === "failed" ? "Copie impossible" : "Copier";
  return <>
    <Button className={`${styles.copyButton} ${className}`} aria-label={`${name} : ${label.toLowerCase()}`} onClick={async () => {
      try {
        await navigator.clipboard.writeText(value);
        setState("done");
      } catch {
        setState("failed");
      }
    }}>
      <span>{label}</span>
    </Button>
    <span role="status" className={styles.srOnly}>
      {state === "done" ? `${name} copié.` : state === "failed" ? "Copie impossible. Sélectionnez le texte pour le copier." : ""}
    </span>
  </>;
}

// Menu natif <details> : il s'ouvre au premier clic, même avant le chargement du JavaScript.
// Une fois la page hydratée, le script ajoute la fermeture au clic extérieur, à Échap et au changement de page.
export function Disclosure({ label, name, children, className = "", floating = false }: { label: ReactNode; name?: string; children: ReactNode; className?: string; floating?: boolean }) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<CSSProperties>();
  const root = useRef<HTMLDetailsElement>(null);
  const id = useId();
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const { events, visual, contentStyle } = useControlMotion();

  const close = () => { if (root.current?.open) root.current.open = false; };

  // Un menu ouvert avant l'hydratation garde son état.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(Boolean(root.current?.open)));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (root.current?.open) root.current.open = false;
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node) && root.current) root.current.open = false;
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    if (!open || !floating) return;
    const shut = () => { if (root.current) root.current.open = false; };
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    return () => {
      window.removeEventListener("scroll", shut, true);
      window.removeEventListener("resize", shut);
    };
  }, [open, floating]);

  function place(event: ReactMouseEvent<HTMLElement>) {
    (events as { onClick?: (event: ReactMouseEvent<HTMLElement>) => void }).onClick?.(event);
    if (root.current?.open || !floating) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const right = document.documentElement.clientWidth - rect.right;
    const opensAbove = window.innerHeight - rect.bottom < 80;
    setPlacement({
      position: "fixed", left: "auto", right, minWidth: 175,
      ...(opensAbove ? { top: "auto", bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
    });
  }

  return (
    <details className={`${styles.disclosure} ${className}`} ref={root} data-disclosure
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !root.current?.open) return;
        event.stopPropagation();
        close();
        root.current?.querySelector("summary")?.focus();
      }} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}>
      <summary {...(events as unknown as ComponentProps<"summary">)} onClick={place} role="button"
        className={`${styles.control} ${styles.disclosureTrigger}`} aria-label={name} aria-expanded={open} aria-controls={id}>
        {visual}<motion.span className={styles.controlContent} style={contentStyle}>{label}</motion.span>
      </summary>
      <div id={id} className={styles.popover} style={floating ? placement : undefined} onClick={(event) => {
        if ((event.target as HTMLElement).closest("a, [data-disclosure-select]")) close();
      }}>{children}</div>
    </details>
  );
}
