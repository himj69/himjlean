"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useParams, usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { ActionLink, Button, Icon } from "../../controls";
import { usePendingTracker } from "../../pending-store";
import workspaceStyles from "../../workspace.module.css";
import {
  clearRead, deleteNotification, loadNotifications, loadProjectNames, markAllRead, markNotificationsRead,
  notificationCounts, realtimeAccess, type NotificationCounts, type NotificationFilter, type NotificationItem,
} from "./actions";
import styles from "./notifications.module.css";

type Named = { id: string; name: string };

// Au-delà de neuf, chaque compteur affiche « 9+ ».
const capped = (count: number) => (count > 9 ? "9+" : String(count));
const relative = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

function ago(date: string) {
  const minutes = Math.round((new Date(date).getTime() - Date.now()) / 60_000);
  if (minutes > -60) return relative.format(Math.min(minutes, 0), "minute");
  if (minutes > -1440) return relative.format(Math.round(minutes / 60), "hour");
  return dateFormat.format(new Date(date));
}

function Badge({ counts, inOrganisation }: { counts: NotificationCounts; inOrganisation: boolean }) {
  if (!counts.total) return null;
  // Dans une organisation, l'ovale montre l'organisation à gauche et le total à droite.
  if (inOrganisation) {
    return <span className={styles.badge} data-shape="oval" aria-hidden="true">
      <span data-empty={counts.organisation === 0 || undefined}>{capped(counts.organisation)}</span>
      <span className={styles.badgeSeparator} />
      <span>{capped(counts.total)}</span>
    </span>;
  }
  return <span className={styles.badge} aria-hidden="true">{capped(counts.total)}</span>;
}

export function NotificationCenter({ organisationId, organisations }: { organisationId?: string; organisations: Named[] }) {
  const pathname = usePathname();
  const { projectId } = useParams<{ projectId?: string }>();
  const [counts, setCounts] = useState<NotificationCounts>({ total: 0, general: 0, organisation: 0 });
  const [open, setOpen] = useState(false);
  const bell = useRef<HTMLButtonElement | null>(null);
  const refreshList = useRef<() => void>(() => {});

  const refresh = useCallback(async () => {
    try {
      setCounts(await notificationCounts(organisationId));
      refreshList.current();
    } catch { /* La pastille garde sa dernière valeur. */ }
  }, [organisationId]);
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  // À chaque navigation, puis en temps réel.
  useEffect(() => {
    let current = true;
    notificationCounts(organisationId).then(next => { if (current) setCounts(next); }).catch(() => {});
    return () => { current = false; };
  }, [organisationId, pathname]);

  useEffect(() => {
    let cancelled = false;
    let client: SupabaseClient | undefined;
    let channel: RealtimeChannel | undefined;
    let renew: ReturnType<typeof setTimeout> | undefined;
    async function connect() {
      const access = await realtimeAccess().catch(() => null);
      if (!access || cancelled) return;
      client ??= createClient(access.url, access.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      await client.realtime.setAuth(access.token);
      channel ??= client.channel(`himjlean-notifications-${access.userId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "himjlean_notifications", filter: `recipient_id=eq.${access.userId}` },
          () => { void refreshRef.current(); })
        .subscribe();
      // Le jeton d'accès expire : on le renouvelle une minute avant.
      renew = setTimeout(connect, Math.max(60_000, access.expiresAt - Date.now() - 60_000));
    }
    void connect();
    return () => {
      cancelled = true;
      clearTimeout(renew);
      if (channel) void client?.removeChannel(channel);
    };
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => bell.current?.focus());
  }, []);
  // Le panneau ouvert enregistre son rechargement, appelé à chaque changement en temps réel.
  const register = useCallback((reload: () => void) => { refreshList.current = reload; }, []);

  const inOrganisation = Boolean(organisationId);
  const label = `Notifications, ${counts.total} non lues${inOrganisation ? `, dont ${counts.organisation} dans cette organisation` : ""}`;
  return <>
    <Button className={`${workspaceStyles.iconButton} ${styles.bell}`} aria-label={label} aria-expanded={open}
      aria-controls="himjlean-notifications" data-notification-bell
      onClick={event => { bell.current = event.currentTarget; setOpen(value => !value); }}>
      <Icon name="bell" />
      <Badge counts={counts} inOrganisation={inOrganisation} />
    </Button>
    {open && <NotificationPanel counts={counts} organisations={organisations} close={close} onChange={refresh}
      register={register}
      initial={{ tab: "all", organisationId, projectId: organisationId ? projectId : undefined, read: "all" }} />}
  </>;
}

function NotificationPanel({ counts, organisations, close, onChange, register, initial }: {
  counts: NotificationCounts; organisations: Named[]; close: () => void; onChange: () => Promise<void>;
  register: (reload: () => void) => void; initial: NotificationFilter;
}) {
  const [filter, setFilter] = useState<NotificationFilter>(initial);
  const [items, setItems] = useState<NotificationItem[]>();
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [projects, setProjects] = useState<Named[]>([]);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"read" | "clear" | "delete">();
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [width, setWidth] = useState(640);
  const [maxWidth, setMaxWidth] = useState(640);
  usePendingTracker(pending || Boolean(busy));

  useLayoutEffect(() => {
    const workspace = panel.current?.closest<HTMLElement>(`.${workspaceStyles.page}`);
    if (!workspace) return;
    const measure = () => {
      const sidebar = workspace.querySelector<HTMLElement>(`.${workspaceStyles.sidebar}`);
      const sidebarWidth = sidebar?.getBoundingClientRect().width ?? 0;
      setMaxWidth(Math.max(400, window.innerWidth - sidebarWidth - 368));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const panelWidth = Math.min(width, maxWidth);
  useLayoutEffect(() => {
    const workspace = panel.current?.closest<HTMLElement>(`.${workspaceStyles.page}`);
    if (!workspace) return;
    workspace.style.setProperty("--notification-width", `${panelWidth}px`);
    return () => { workspace.style.removeProperty("--notification-width"); };
  }, [panelWidth]);

  const resize = (value: number) => setWidth(Math.max(400, Math.min(maxWidth, value)));

  const reload = useCallback(() => {
    startTransition(async () => {
      const result = await loadNotifications(filter).catch(() => ({ error: "Impossible de charger les notifications. Réessayez." }));
      if ("error" in result) setError(result.error);
      else { setError(undefined); setItems(result.items); }
    });
  }, [filter]);

  useEffect(() => {
    reload();
    register(reload);
    return () => register(() => {});
  }, [reload, register]);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!filter.organisationId) return;
    let current = true;
    void loadProjectNames(filter.organisationId).then(list => { if (current) setProjects(list); }).catch(() => {});
    return () => { current = false; };
  }, [filter.organisationId]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) close(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [close]);

  const active = items?.find(item => item.id === selected);

  async function select(item: NotificationItem) {
    setSelected(item.id);
    if (item.read) return;
    setItems(previous => previous?.map(entry => entry.id === item.id ? { ...entry, read: true } : entry));
    await markNotificationsRead([item.id]).catch(() => {});
    await onChange();
  }

  async function run(kind: "read" | "clear" | "delete", action: () => Promise<void>) {
    setBusy(kind);
    try {
      await action();
      if (kind !== "read") setSelected(undefined);
      await onChange();
      reload();
    } finally {
      setBusy(undefined);
    }
  }

  const update = (next: Partial<NotificationFilter>) => { setSelected(undefined); setFilter(previous => ({ ...previous, ...next })); };
  return <>
    <div className={styles.backdrop} onClick={close} aria-hidden="true" />
    <aside ref={panel} id="himjlean-notifications" className={styles.panel} data-notification-panel aria-labelledby="notifications-titre">
      <div className={styles.separator} role="separator" tabIndex={0} aria-label="Redimensionner les notifications"
        aria-controls="himjlean-notifications" aria-orientation="vertical" aria-valuemin={400} aria-valuemax={maxWidth} aria-valuenow={Math.round(panelWidth)}
        onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          resize(panelWidth + (event.key === "ArrowLeft" ? 16 : -16));
        }}
        onPointerDown={event => {
          if (event.button !== 0) return;
          drag.current = { x: event.clientX, width: panelWidth };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (drag.current) resize(drag.current.width + drag.current.x - event.clientX);
        }}
        onLostPointerCapture={() => { drag.current = null; }} />
      <div className={styles.header}>
        <h2 id="notifications-titre" ref={heading} tabIndex={-1}>Notifications</h2>
        <Button onClick={close} aria-label="Fermer les notifications">Fermer</Button>
      </div>
      <div className={styles.tabs} role="group" aria-label="Portée">
        {(["all", "general"] as const).map(tab => <button key={tab} type="button" aria-pressed={filter.tab === tab}
          className={styles.tab} onClick={() => update({ tab })}>
          {tab === "all" ? "Toutes" : "Général"}
          <span className={styles.tabCount}>{capped(tab === "all" ? counts.total : counts.general)}</span>
        </button>)}
      </div>
      <div className={styles.filters}>
        {filter.tab === "all" && <>
          <label>Organisation
            <select value={filter.organisationId ?? ""} onChange={event => update({ organisationId: event.target.value || undefined, projectId: undefined })}>
              <option value="">Toutes les organisations</option>
              {organisations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {filter.organisationId && <label>Projet
            <select value={filter.projectId ?? ""} onChange={event => update({ projectId: event.target.value || undefined })}>
              <option value="">Tous les projets</option>
              {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>}
        </>}
        <label>Lecture
          <select value={filter.read} onChange={event => update({ read: event.target.value as NotificationFilter["read"] })}>
            <option value="all">Toutes</option>
            <option value="unread">Non lues</option>
            <option value="read">Lues</option>
          </select>
        </label>
      </div>
      <div className={styles.bulk}>
        <Button pending={busy === "read"} disabled={Boolean(busy)} onClick={() => run("read", () => markAllRead(filter))}>
          {busy === "read" ? "Lecture…" : "Tout marquer comme lu"}
        </Button>
        <Button pending={busy === "clear"} disabled={Boolean(busy)} onClick={() => run("clear", () => clearRead(filter))}>
          {busy === "clear" ? "Suppression…" : "Vider les lues"}
        </Button>
      </div>
      <div className={styles.body} data-detail={active ? true : undefined}>
        <div className={styles.list}>
          {error && <div className={styles.error}><p role="alert">{error}</p><Button onClick={reload}>Réessayer</Button></div>}
          {!items && !error && <p role="status" className={styles.empty}>Chargement des notifications…</p>}
          {items && !items.length && <p className={styles.empty}>Aucune notification.</p>}
          {items && items.length > 0 && <ul>{items.map(item => <li key={item.id}>
            <button type="button" className={styles.item} aria-current={item.id === selected || undefined}
              data-unread={!item.read || undefined} data-highlight={item.highlight || undefined} onClick={() => void select(item)}>
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.itemText}>
                <strong>{item.title}</strong>
                <span>{item.text}</span>
                <small>{item.context ? `${item.context} · ` : ""}<time dateTime={item.at}>{ago(item.at)}</time></small>
              </span>
              {!item.read && <span className={workspaceStyles.srOnly}>Non lue</span>}
            </button>
          </li>)}</ul>}
        </div>
        {active && <div className={styles.detail} aria-live="polite">
          <Button className={styles.back} onClick={() => setSelected(undefined)}><Icon name="back" />Retour aux notifications</Button>
          <h3 data-highlight={active.highlight || undefined}>{active.title}</h3>
          <p>{active.text}</p>
          {active.context && <p className={styles.muted}>{active.context}</p>}
          <p className={styles.muted}><time dateTime={active.at}>{dateFormat.format(new Date(active.at))}</time></p>
          <div className={styles.detailActions}>
            {active.href && <ActionLink className={workspaceStyles.primary} href={active.href} onClick={close}>{active.hrefLabel ?? "Ouvrir"}</ActionLink>}
            <Button className={workspaceStyles.destructive} pending={busy === "delete"} disabled={Boolean(busy)}
              onClick={() => run("delete", () => deleteNotification(active.id))}>{busy === "delete" ? "Suppression…" : "Supprimer"}</Button>
          </div>
        </div>}
      </div>
    </aside>
  </>;
}

