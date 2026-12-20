"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ActionIcon } from "@/components/icons/ActionIcon";
import { TaskEditor, type Editor, type TaskProject } from "./TaskEditor";
import { TaskStatus } from "./TaskStatus";
import { TaskDelete } from "./TaskDelete";
import { loadTask } from "./actions";
import { useTaskFeed, type TaskFeedResult } from "./useTaskFeed";
import { Button, Disclosure, Icon, RestrictedButton } from "../../controls";
import workspaceStyles from "../../workspace.module.css";
import { markTaskNotificationsRead } from "../notifications/actions";
import { allPeople, groups, priorities, statuses, type ActiveTaskFilter, type Group, type Task, type TaskDateOrder, type TaskPeople } from "./data";
import { canEditRealisation, canManageTasks, MemberName } from "./members";
import styles from "./preview.module.css";

type Filter = "Toutes" | Task["priority"];
type View = "main" | Group;
type Origin = "dashboard" | View;
const allFilters: Record<View, Filter> = { main: "Toutes", dev: "Toutes", prod: "Toutes", abandoned: "Toutes" };
const groupKeys: Group[] = ["prod", "dev", "abandoned"];
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (date: string) => dateFormat.format(new Date(date));
const creationDateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
const formatCreated = (date: string) => creationDateFormat.format(new Date(date));
const relative = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });

// « il y a 5 minutes », « hier », puis la date.
function formatAgo(date: string) {
  const minutes = Math.round((new Date(date).getTime() - Date.now()) / 60_000);
  if (minutes > -60) return relative.format(Math.min(minutes, 0), "minute");
  if (minutes > -1440) return relative.format(Math.round(minutes / 60), "hour");
  if (minutes > -10080) return relative.format(Math.round(minutes / 1440), "day");
  return formatCreated(date);
}

const PreviewContext = createContext<{
  project: TaskProject;
  editing: boolean;
  revision: number;
  openCreate: (trigger: HTMLElement, source?: Task) => void;
  openEditor: (kind: "configuration" | "realisation", task: Task) => void;
  saved: (task: Task, origin?: Origin | "detail") => void;
  conflict: (task: Task) => void;
  removed: (task: Task) => void;
  getPages: (view: View, filter: Filter) => number;
  savePages: (view: View, filter: Filter, pages: number) => void;
  filters: Record<View, Filter>;
  stateFilter: ActiveTaskFilter;
  dateOrder: TaskDateOrder;
  people: TaskPeople;
  setStateFilter: (value: ActiveTaskFilter) => void;
  setDateOrder: (value: TaskDateOrder) => void;
  setPeople: (value: TaskPeople) => void;
  setFilter: (view: View, value: Filter) => void;
  openTask: (task: Task, origin: Origin, trigger: HTMLElement) => void;
  closeTask: () => void;
  openGroup: (group: Group, trigger: HTMLElement) => void;
  getScroll: (view: View) => number;
  saveScroll: (view: View, value: number) => void;
  activeId?: string;
} | null>(null);

export function TaskPreview({ children, project }: { children: ReactNode; project: TaskProject }) {
  const pathname = usePathname();
  if (pathname.endsWith("/parametres")) return children;
  return <ActivePreview project={project}>{children}</ActivePreview>;
}

function ActivePreview({ children, project }: { children: ReactNode; project: TaskProject }) {
  const [group, setGroup] = useState<Group>();
  const [selection, setSelection] = useState<{ task: Task; origin: Origin }>();
  const [editor, setEditor] = useState<Editor>();
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<{ task: Task; origin: Origin | "detail" }>();
  const dirty = useRef(false);
  const saving = useRef(false);
  const pages = useRef(new Map<string, number>());
  const getPages = useCallback((view: View, filter: Filter) => pages.current.get(`${view}/${filter}`) ?? 1, []);
  const savePages = useCallback((view: View, filter: Filter, count: number) => { pages.current.set(`${view}/${filter}`, count); }, []);
  const [filters, setFilters] = useState(allFilters);
  const [stateFilter, setStateFilter] = useState<ActiveTaskFilter>("all");
  const [dateOrder, setDateOrder] = useState<TaskDateOrder>("recent");
  const [people, setPeople] = useState<TaskPeople>(allPeople);
  const searchParams = useSearchParams();
  const requestedTask = searchParams.get("tache");
  const [size, setSize] = useState({ available: 0, mobile: false });
  const [widths, setWidths] = useState({ list: 320, detail: 400 });
  const root = useRef<HTMLDivElement>(null);
  const groupTrigger = useRef<HTMLElement | null>(null);
  const taskTrigger = useRef<HTMLElement | null>(null);
  const scroll = useRef<Record<View, number>>({ main: 0, dev: 0, prod: 0, abandoned: 0 });
  const getScroll = useCallback((view: View) => scroll.current[view], []);
  const saveScroll = useCallback((view: View, value: number) => { scroll.current[view] = value; }, []);
  const task = selection?.task;
  const creating = editor?.kind === "create";
  const hasDetail = Boolean(task || editor);
  const activeGroup = group;
  const hasPanel = Boolean(hasDetail || activeGroup);
  const overlay = hasPanel && (size.mobile || size.available < (hasDetail ? 768 : 688));
  const split = Boolean(task && !creating && activeGroup && !overlay && size.available >= 1096);
  const showGroup = Boolean(activeGroup && (!hasDetail || split));
  const maxList = Math.max(320, size.available - 368 - (split ? 408 : 0));
  const maxDetail = Math.max(400, size.available - 368 - (split ? 328 : 0));
  const listWidth = Math.min(widths.list, maxList, split ? size.available - 376 - Math.min(widths.detail, maxDetail) : maxList);
  const detailWidth = Math.min(widths.detail, maxDetail, split ? size.available - 376 - listWidth : maxDetail);

  // Une notification ouvre sa tâche par ?tache=… ; l'ouverture marque ses notifications comme lues.
  useEffect(() => {
    if (!requestedTask) return;
    let current = true;
    void loadTask(project.id, requestedTask).then(found => {
      if (!current || !found) return;
      setSelection({ task: found, origin: "main" });
      void markTaskNotificationsRead(found.id).catch(() => {});
    }).catch(() => {});
    return () => { current = false; };
  }, [project.id, requestedTask]);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const query = matchMedia("(max-width: 767px)");
    const measure = () => setSize({ available: element.clientWidth, mobile: query.matches });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    query.addEventListener("change", measure);
    measure();
    return () => { observer.disconnect(); query.removeEventListener("change", measure); };
  }, []);

  function focusAfterClose(trigger: HTMLElement | null, fallback: string) {
    requestAnimationFrame(() => {
      const active = trigger?.isConnected && trigger.getClientRects().length ? trigger : root.current?.querySelector<HTMLElement>(fallback);
      if (active?.tagName === "H1") active.tabIndex = -1;
      active?.focus({ preventScroll: true });
    });
  }

  function canLeave() {
    return !saving.current && (!dirty.current || window.confirm("Abandonner les modifications de cette tâche ?"));
  }

  function cancelEditor() {
    if (!canLeave()) return;
    dirty.current = false;
    setEditor(undefined);
    focusAfterClose(null, "[data-task-detail-heading]");
  }

  function closeTask() {
    if (!canLeave()) return;
    dirty.current = false;
    setEditor(undefined);
    setSelection(undefined);
    focusAfterClose(taskTrigger.current, activeGroup ? "[data-task-group-heading]" : "h1");
  }

  function closeGroup() {
    setGroup(undefined);
    focusAfterClose(groupTrigger.current, "h1");
  }

  useEffect(() => {
    if (!hasPanel) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (hasDetail) closeTask();
      else closeGroup();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  });

  useEffect(() => {
    if (!overlay) return;
    const body = document.body;
    const previous = body.style.overflow;
    body.style.overflow = "hidden";
    return () => { body.style.overflow = previous; };
  }, [overlay]);

  useLayoutEffect(() => {
    const heading = root.current?.querySelector<HTMLElement>(hasDetail ? "[data-task-detail-heading]" : "[data-task-group-heading]");
    if (!heading) return;
    // A desktop list restored after closing a fiche gets its focus from the trigger.
    if (!hasDetail && !overlay && taskTrigger.current) return;
    heading.focus({ preventScroll: true });
  }, [task?.id, creating, hasDetail, activeGroup, overlay]);

  function resize(panel: "list" | "detail", width: number) {
    const min = panel === "list" ? 320 : 400;
    const max = size.available - 368 - (split ? 8 + (panel === "list" ? detailWidth : listWidth) : 0);
    setWidths(previous => ({ ...previous, [panel]: Math.max(min, Math.min(max, width)) }));
  }

  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty.current || saving.current) event.preventDefault();
    };
    function guardNavigation(event: MouseEvent) {
      if (!project || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as HTMLElement | null)?.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const target = new URL(link.href, location.href);
      const staysInProject = target.origin === location.origin
        && target.pathname.split("/").includes(project.id) && !target.pathname.endsWith("/parametres");
      if (staysInProject || !(saving.current || dirty.current)) return;
      if (!saving.current && window.confirm("Abandonner les modifications de cette tâche ?")) {
        dirty.current = false;
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    }
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", guardNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", guardNavigation, true);
    };
  }, [project]);

  function saved(next: Task, origin?: Origin | "detail") {
    if (!origin) {
      dirty.current = false;
      setEditor(undefined);
    }
    setRevision(value => value + 1);
    setSelection(previous => previous?.task.id === next.id || creating
      ? { task: next, origin: previous?.origin ?? "main" }
      : previous);
    if (origin) setNotice({ task: next, origin });
  }

  const noticeLeftList = notice && notice.origin !== "detail" &&
    (notice.origin === "main" || notice.origin === "dashboard"
      ? notice.task.status !== "waiting" && notice.task.status !== "doing"
      : notice.task.status !== notice.origin);
  const noticeContent = notice && <div className={styles.notice} role="status">
    <span>État mis à jour · {statuses[notice.task.status]}</span>
    {noticeLeftList && selection?.task.id !== notice.task.id && <Button onClick={event => {
      if (!canLeave()) return;
      dirty.current = false;
      setEditor(undefined);
      taskTrigger.current = event.currentTarget;
      setSelection({ task: notice.task, origin: notice.origin === "detail" ? "main" : notice.origin });
      setNotice(undefined);
    }}>Voir la tâche</Button>}
  </div>;

  function resetMainList() {
    scroll.current.main = 0;
    for (const key of pages.current.keys()) {
      if (key.startsWith("main/")) pages.current.delete(key);
    }
  }

  return <PreviewContext value={{
    filters, getScroll, saveScroll, activeId: task?.id,
    project, editing: Boolean(editor), revision, getPages, savePages, saved,
    conflict(latest) {
      setRevision(value => value + 1);
      setSelection(previous => previous?.task.id === latest.id ? { ...previous, task: latest } : previous);
    },
    removed(item) {
      dirty.current = false;
      setRevision(value => value + 1);
      setNotice(undefined);
      setEditor(undefined);
      setSelection(previous => previous?.task.id === item.id ? undefined : previous);
      focusAfterClose(null, activeGroup ? "[data-task-group-heading]" : "h1");
    },
    openCreate(trigger, source) {
      if (!canLeave()) return;
      dirty.current = false;
      if (!source) taskTrigger.current = trigger;
      setGroup(undefined);
      setSelection(undefined);
      setEditor({ kind: "create", id: crypto.randomUUID(), source });
    },
    openEditor(kind, item) {
      if (!canLeave()) return;
      dirty.current = false;
      setEditor({ kind, task: item });
    },
    stateFilter, dateOrder, people,
    setStateFilter(value) {
      resetMainList();
      setStateFilter(value);
    },
    setDateOrder(value) {
      resetMainList();
      setDateOrder(value);
    },
    setPeople(value) {
      resetMainList();
      setPeople(value);
    },
    setFilter(view, value) {
      if (view === "main") resetMainList();
      setFilters(previous => ({ ...previous, [view]: value }));
    },
    closeTask,
    openTask(item, origin, trigger) {
      if (!canLeave()) return;
      dirty.current = false;
      setEditor(undefined);
      if (origin === "dashboard" || origin === "main") setGroup(undefined);
      taskTrigger.current = trigger;
      setSelection({ task: item, origin });
      void markTaskNotificationsRead(item.id).catch(() => {});
    },
    openGroup(next, trigger) {
      if (!canLeave()) return;
      dirty.current = false;
      setEditor(undefined);
      groupTrigger.current = trigger;
      taskTrigger.current = null;
      setSelection(undefined);
      setGroup(next);
    },
  }}>
    <div className={styles.frame} ref={root} data-task-preview data-overlay={overlay || undefined}>
      <div className={styles.content} inert={overlay || undefined}>{children}
        {!overlay && noticeContent}
      </div>
      {showGroup && activeGroup && <>
        {!overlay && <Separator name="Redimensionner la liste" width={listWidth} min={320} max={Math.max(320, size.available - 368 - (split ? detailWidth + 8 : 0))} resize={width => resize("list", width)} />}
        <GroupPanel key={activeGroup} group={activeGroup} width={listWidth} close={closeGroup} notice={overlay ? noticeContent : undefined} />
      </>}
      {hasDetail && <>
        {!overlay && <Separator name="Redimensionner la fiche" width={detailWidth} min={400} max={Math.max(400, size.available - 368 - (split ? listWidth + 8 : 0))} resize={width => resize("detail", width)} />}
        {creating && project ? <aside className={styles.panel} style={{ "--pane-width": `${detailWidth}px` } as CSSProperties} aria-label="Nouvelle tâche">
          <div className={styles.panelHeader}><div className={styles.heading}>
            <h2 tabIndex={-1} data-task-detail-heading>{editor.source ? "Nouvelle tâche de suivi" : "Nouvelle tâche"}</h2>
            <Button onClick={closeTask} aria-label="Fermer la fiche">Fermer</Button>
          </div></div>
          <div className={`${styles.scroll} ${styles.detail}`}>
            <TaskEditor key={editor.id} editor={editor} project={project} onSaved={saved} onCancel={closeTask} onDirty={() => { dirty.current = true; }} onPending={value => { saving.current = value; }} />
          </div>
        </aside> : task && <DetailPanel key={task.id} task={task} width={detailWidth} close={closeTask}
          back={activeGroup && selection?.origin === activeGroup ? closeTask : undefined} editor={editor}
          onSaved={saved} onCancel={cancelEditor} onDirty={() => { dirty.current = true; }} onPending={value => { saving.current = value; }} notice={overlay ? noticeContent : undefined} />}
      </>}
    </div>
  </PreviewContext>;
}

function Separator({ name, width, min, max, resize }: { name: string; width: number; min: number; max: number; resize: (value: number) => void }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  return <div className={styles.separator} role="separator" tabIndex={0} aria-label={name} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(width)}
    onKeyDown={event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      resize(width + (event.key === "ArrowLeft" ? 16 : -16));
    }}
    onPointerDown={event => {
      if (event.button !== 0) return;
      start.current = { x: event.clientX, width };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (start.current) resize(start.current.width + start.current.x - event.clientX);
    }}
    onLostPointerCapture={() => { start.current = null; }} />;
}

function Badge({ task }: { task: Task }) {
  return <span className={styles.badge} data-status={task.status}>{statuses[task.status]}</span>;
}

function TaskRows({ tasks, origin }: { tasks: Task[]; origin: Origin }) {
  const preview = useContext(PreviewContext)!;
  if (!tasks.length) return <p className={styles.empty}>Aucune tâche dans cette liste.</p>;
  return <ul className={styles.rows}>{tasks.map(task =>
    <li key={task.id} className={preview.project ? styles.editableRow : undefined}>
      <Button className={styles.row} aria-pressed={preview.activeId === task.id}
        onClick={event => preview.activeId === task.id ? preview.closeTask() : preview.openTask(task, origin, event.currentTarget)}>
        <strong>{task.title}</strong>
        <span className={styles.meta}>
          <Badge task={task} />
          <span data-priority={task.priority}>{task.priority}</span>
          <time dateTime={task.created}>{formatCreated(task.created)}</time>
          {task.estimate && <span>{task.estimate}</span>}
        </span>
      </Button>
      {preview.project && <TaskStatus task={task} project={preview.project}
        disabled={preview.editing} onSaved={next => preview.saved(next, origin)} onConflict={preview.conflict} />}
      {preview.project && <TaskDelete task={task} project={preview.project}
        disabled={preview.editing} onDeleted={preview.removed} onConflict={preview.conflict} />}
    </li>
  )}</ul>;
}

function PriorityFilter({ view }: { view: View }) {
  const preview = useContext(PreviewContext)!;
  return <label className={styles.filter}>
    Priorité
    <select aria-label="Priorité" value={preview.filters[view]} onChange={event => preview.setFilter(view, event.target.value as Filter)}>
      {["Toutes", ...priorities].map(priority => <option key={priority}>{priority}</option>)}
    </select>
  </label>;
}

// Squelette au premier affichage d’une liste : mêmes dimensions que les lignes réelles, sans balayage.
export function TaskRowsSkeleton({ count }: { count: number }) {
  return <>
    <p role="status" className={workspaceStyles.srOnly}>Chargement des tâches…</p>
    <ul className={`${styles.rows} ${styles.skeleton}`} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <li key={index}>
        <span className={styles.skeletonTitle} style={{ width: `${[52, 38, 61, 45, 56][index % 5]}%` }} />
        <span className={styles.skeletonMeta} />
      </li>)}
    </ul>
  </>;
}

// Rafraîchissement en arrière-plan : une fine barre en haut de la liste, sans décaler les lignes.
function Refreshing({ active }: { active: boolean }) {
  return <span aria-hidden="true" className={styles.refreshing} data-active={active || undefined} />;
}

function FeedError({ error, retry }: { error?: string; retry: () => void }) {
  return error ? <div className={styles.feedError}><p role="alert">{error}</p><Button onClick={retry}>Réessayer</Button></div> : null;
}

function FilteredRows({ view, initial }: { view: View; initial?: Promise<TaskFeedResult> }) {
  const preview = useContext(PreviewContext)!;
  const filter = preview.filters[view];
  const state = view === "main" ? preview.stateFilter : "all";
  const order = view === "main" ? preview.dateOrder : "recent";
  const people = view === "main" ? preview.people : allPeople;
  const peopleKey = [people.scope, people.createdBy ?? "", people.realisedBy ?? ""].join(":");
  const preset = view === "main" && filter === "Toutes" && state === "all" && order === "recent" && people === allPeople;
  return <RowsForFilter key={`${view}/${filter}/${state}/${order}/${peopleKey}`} view={view} filter={filter} state={state} order={order} people={people} initial={preset ? initial : undefined} />;
}

function RowsForFilter({ view, filter, state, order, people, initial }: { view: View; filter: Filter; state: ActiveTaskFilter; order: TaskDateOrder; people: TaskPeople; initial?: Promise<TaskFeedResult> }) {
  const preview = useContext(PreviewContext)!;
  const ref = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLButtonElement>(null);
  const { getScroll, saveScroll, savePages } = preview;
  const feed = useTaskFeed({
    projectId: preview.project?.id, view, filter, state, order, people, revision: preview.revision,
    restorePages: () => preview.getPages(view, filter), initial,
  });
  const { ready, tasks } = feed;
  const { more, pending, error, next } = feed;
  useLayoutEffect(() => {
    if (ready && ref.current) ref.current.scrollTop = getScroll(view);
  }, [getScroll, ready, view]);
  useEffect(() => {
    if (!more || pending || error || !sentinel.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void next();
    }, { root: ref.current });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [more, pending, error, next]);
  useEffect(() => {
    if (preview.project && tasks.length) savePages(view, filter, Math.ceil(tasks.length / 25));
  }, [preview.project, tasks.length, savePages, view, filter]);

  return <div ref={ref} className={styles.scroll} onScroll={event => { if (ready) saveScroll(view, event.currentTarget.scrollTop); }}>
    <Refreshing active={ready && pending} />
    {ready ? <TaskRows tasks={tasks} origin={view} /> : !error && <TaskRowsSkeleton count={5} />}
    <FeedError error={error} retry={feed.retry} />
    {more && !error && <button className={styles.more} ref={sentinel} onClick={next} disabled={pending}>Charger plus</button>}
  </div>;
}

export function TaskPagePreview({ initial }: { initial?: Promise<TaskFeedResult> }) {
  const preview = useContext(PreviewContext);
  if (!preview) return <><h1>Tâches</h1><p>Les tâches du projet apparaîtront ici.</p></>;
  const { members } = preview.project;
  const scopes: [TaskPeople["scope"], string][] = [["all", "Toutes"], ["mine", "Attribuées à moi"], ["assigned", "Que j’ai attribuées"]];
  return <>
    <div className={`${styles.heading} ${styles.taskHeading}`}>
      <div><h1 tabIndex={-1}>Tâches</h1></div>
      {canManageTasks(preview.project)
        ? <Button className={styles.save} onClick={event => preview.openCreate(event.currentTarget)}><ActionIcon name="plus" size={16} />Nouvelle tâche</Button>
        : <RestrictedButton className={styles.save}><ActionIcon name="plus" size={16} />Nouvelle tâche</RestrictedButton>}
      <Disclosure className={styles.groupMenu} name="Ouvrir les listes de tâches" label={<Icon name="folder" />}>
        {groupKeys.map(group => <Button key={group} className={styles.groupChoice} data-group={group} data-disclosure-select onClick={event => {
          const trigger = event.currentTarget.closest("[data-disclosure]")?.querySelector("button");
          preview.openGroup(group, trigger ?? event.currentTarget);
        }}>{groups[group]}</Button>)}
      </Disclosure>
    </div>
    <div className={styles.mainList}>
      <div className={styles.scopeTabs} role="group" aria-label="Tâches par personne">
        {scopes.map(([scope, label]) => <button key={scope} type="button" className={styles.scopeTab}
          aria-pressed={preview.people.scope === scope}
          onClick={() => preview.setPeople(scope === "all" && !preview.people.createdBy && !preview.people.realisedBy ? allPeople : { ...preview.people, scope })}>
          {label}
        </button>)}
      </div>
      <div className={styles.mainFilters}>
        <PriorityFilter view="main" />
        <label className={styles.filter}>État
          <select value={preview.stateFilter} onChange={event => preview.setStateFilter(event.target.value as ActiveTaskFilter)}>
            <option value="all">Tous</option>
            <option value="doing">En cours</option>
            <option value="waiting">En attente</option>
          </select>
        </label>
        <label className={styles.filter}>Date de création
          <select value={preview.dateOrder} onChange={event => preview.setDateOrder(event.target.value as TaskDateOrder)}>
            <option value="recent">Plus récentes d’abord</option>
            <option value="oldest">Plus anciennes d’abord</option>
          </select>
        </label>
        <label className={styles.filter}>Créée par
          <select value={preview.people.createdBy ?? ""} onChange={event => preview.setPeople({ ...preview.people, createdBy: event.target.value || undefined })}>
            <option value="">Tout le monde</option>
            {members.map(member => <option key={member.id} value={member.id}>{member.email}{member.left ? " (ancien membre)" : ""}</option>)}
          </select>
        </label>
        <label className={styles.filter}>Réalisée par
          <select value={preview.people.realisedBy ?? ""} onChange={event => preview.setPeople({ ...preview.people, realisedBy: event.target.value || undefined })}>
            <option value="">Tout le monde</option>
            {members.map(member => <option key={member.id} value={member.id}>{member.email}{member.left ? " (ancien membre)" : ""}</option>)}
          </select>
        </label>
      </div>
      <FilteredRows view="main" initial={initial} />
    </div>
  </>;
}

export function DashboardTasks({ initial }: { initial?: Promise<TaskFeedResult> }) {
  const preview = useContext(PreviewContext);
  if (!preview) return null;
  return <section className={styles.dashboard}>
    <DashboardFeed initial={initial} />
  </section>;
}

function DashboardFeed({ initial }: { initial?: Promise<TaskFeedResult> }) {
  const preview = useContext(PreviewContext)!;
  const feed = useTaskFeed({ projectId: preview.project?.id, view: "dashboard", revision: preview.revision, initial });
  return <DashboardContent feed={feed} />;
}

// Même structure pendant le chargement et une fois les tâches reçues : rien ne se décale.
function DashboardContent({ feed }: { feed: ReturnType<typeof useTaskFeed> }) {
  const preview = useContext(PreviewContext)!;
  const count = feed.devCount;
  return <>
    <div className={styles.heading}>
      <div><h2>Prochaines actions</h2></div>
      <Button disabled={!feed.ready} className={styles.devCounter} onClick={event => preview.openGroup("dev", event.currentTarget)}>
        {count} {count === 1 ? "validée" : "validées"} en dev
      </Button>
    </div>
    <div className={styles.dashboardRows}>
      <Refreshing active={feed.ready && feed.pending} />
      {feed.ready ? <TaskRows tasks={feed.tasks} origin="dashboard" /> : !feed.error && <TaskRowsSkeleton count={3} />}
    </div>
    <FeedError error={feed.error} retry={feed.retry} />
  </>;
}

function GroupPanel({ group, width, close, notice }: { group: Group; width: number; close: () => void; notice?: ReactNode }) {
  return <aside className={styles.panel} style={{ "--pane-width": `${width}px` } as CSSProperties} aria-label={groups[group]}>
    <div className={styles.panelHeader}>
      <div className={styles.heading}>
        <h2 tabIndex={-1} data-task-group-heading data-group={group}>{groups[group]}</h2>
        <Button onClick={close} aria-label="Fermer la liste">Fermer</Button>
      </div>
      <PriorityFilter view={group} />
      {notice}
    </div>
    <FilteredRows view={group} />
  </aside>;
}

function DetailPanel({ task, width, close, back, editor, onSaved, onCancel, onDirty, onPending, notice }: {
  task: Task; width: number; close: () => void; back?: () => void; editor?: Editor;
  onSaved: (task: Task) => void; onCancel: () => void; onDirty: () => void; onPending: (value: boolean) => void;
  notice?: ReactNode;
}) {
  const preview = useContext(PreviewContext)!;
  const project = preview.project;
  const editable = Boolean(project && task.status !== "prod");
  const manage = canManageTasks(project);
  const realisation = canEditRealisation(project, task);
  const [sourceError, setSourceError] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);
  const form = editor && project && <TaskEditor key={editor.kind} editor={editor} project={project}
    onSaved={onSaved} onCancel={onCancel} onDirty={onDirty} onPending={onPending} />;
  return <aside className={styles.panel} style={{ "--pane-width": `${width}px` } as CSSProperties} aria-label="Fiche de tâche">
    <div className={styles.panelHeader}>
      <div className={styles.heading}>
        {back && <Button onClick={back}>Retour à la liste</Button>}
        <Button onClick={close} aria-label="Fermer la fiche">Fermer</Button>
      </div>
      <h2 tabIndex={-1} data-task-detail-heading>{task.title}</h2>
      <div className={styles.meta}>
        <Badge task={task} />{task.status === "prod" && <span>Lecture seule</span>}
        {task.updatedBy && task.updatedAt && <span>Modifiée par <MemberName members={project.members} id={task.updatedBy} />, <time dateTime={task.updatedAt}>{formatAgo(task.updatedAt)}</time></span>}
      </div>
      {project && <TaskStatus task={task} project={project} disabled={Boolean(editor)}
        onSaved={next => preview.saved(next, "detail")} onConflict={preview.conflict} />}
      {notice}
    </div>
    <div className={`${styles.scroll} ${styles.detail}`}>
      <section>
        <div className={styles.heading}><h3>Configuration</h3>
          {editable && !editor && (manage
            ? <Button onClick={() => preview.openEditor("configuration", task)} aria-label="Modifier la configuration">Modifier</Button>
            : <RestrictedButton>Modifier</RestrictedButton>)}
        </div>
        {editor?.kind === "configuration" ? form : <>
        <p>{task.description || "Aucune description."}</p>
        {task.suggestion && <div className={styles.suggestion}><strong>Suggestion de l’agent · Conflit</strong><p>{task.suggestion}</p></div>}
        <dl>
          <dt>Priorité</dt><dd><span data-priority={task.priority}>{task.priority}</span></dd>
          <dt>Créée le</dt><dd>{formatCreated(task.created)}</dd>
          <dt>Estimation</dt><dd>{task.estimate ?? "Non renseignée"}</dd>
          <dt>Demandée par</dt><dd><MemberName members={project.members} id={task.requestedBy} /></dd>
          {project && <><dt>Créée par</dt><dd><MemberName members={project.members} id={task.createdBy} /></dd></>}
          {task.sourceId && project && <><dt>Origine</dt><dd>
            <Button pending={loadingSource} onClick={async event => {
              const trigger = event.currentTarget;
              setLoadingSource(true);
              setSourceError(false);
              try {
                const source = await loadTask(project.id, task.sourceId!);
                if (source) preview.openTask(source, "main", trigger);
                else setSourceError(true);
              } catch {
                setSourceError(true);
              } finally {
                setLoadingSource(false);
              }
            }}>{loadingSource ? "Chargement…" : "Voir la tâche d’origine"}</Button>
            {sourceError && <p role="alert">La tâche d’origine est indisponible.</p>}
          </dd></>}
        </dl></>}
      </section>
      <section>
        <div className={styles.heading}><h3>Réalisation</h3>
          {editable && !editor && (realisation
            ? <Button onClick={() => preview.openEditor("realisation", task)} aria-label="Modifier la réalisation">Modifier</Button>
            : <RestrictedButton>Modifier</RestrictedButton>)}
        </div>
        {editor?.kind === "realisation" ? form : <>
        {task.result ? <p>{task.result}</p> : <p>Réalisation à renseigner</p>}
        <dl>
          <dt>Date dev</dt><dd>{task.devDate ? formatDate(task.devDate) : task.previousDevDate ? <del className={styles.oldDate}>{formatDate(task.previousDevDate)}</del> : "Non renseignée"}</dd>
          <dt>Temps passé</dt><dd>{task.duration ?? "Non renseigné"}</dd>
          <dt>Réalisée par</dt><dd><MemberName members={project.members} id={task.realisedBy} /></dd>
        </dl></>}
      </section>
      {(task.status === "dev" || task.status === "prod") && (manage
        ? <Button className={styles.save} onClick={event => preview.openCreate(event.currentTarget, task)}>Créer une tâche de suivi</Button>
        : <RestrictedButton className={styles.save}>Créer une tâche de suivi</RestrictedButton>)}
    </div>
    {project && <TaskDelete variant="button" task={task} project={project} disabled={Boolean(editor)}
      onDeleted={preview.removed} onConflict={preview.conflict} />}
  </aside>;
}
