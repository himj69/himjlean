"use client";

import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { loadTasks } from "./actions";
import { allPeople, type ActiveTaskFilter, type Group, type Priority, type Task, type TaskDateOrder, type TaskPeople } from "./data";

type Filter = "Toutes" | Priority;
type View = "main" | Group | "dashboard";
export type TaskFeed = { tasks: Task[]; more: boolean; devCount: number; fetchedAt: number };
export type TaskFeedResult = TaskFeed | { error: string };

// Au-delà, une lecture serveur reçue avec la page (préchargée par exemple) est relue par le client.
const freshFor = 30_000;

// Dernières listes valides du projet, gardées d’une section à l’autre : un retour sur
// Vue d’ensemble ou Tâches les affiche aussitôt, puis les rafraîchit en arrière-plan.
const FeedCache = createContext<Map<string, TaskFeed> | null>(null);

export function TaskFeedCache({ children }: { children: ReactNode }) {
  const [cache] = useState(() => new Map<string, TaskFeed>());
  return <FeedCache value={cache}>{children}</FeedCache>;
}

export function useTaskFeed({ projectId, view, filter = "Toutes", state = "all", order = "recent", people = allPeople, revision, restorePages = () => 1, initial }: {
  projectId?: string;
  view: View;
  filter?: Filter;
  state?: ActiveTaskFilter;
  order?: TaskDateOrder;
  people?: TaskPeople;
  revision: number;
  restorePages?: () => number;
  // Lecture serveur lancée avec la page, pour la liste par défaut.
  initial?: Promise<TaskFeedResult>;
}) {
  const cache = use(FeedCache);
  const peopleKey = [people.scope, people.createdBy ?? "", people.realisedBy ?? ""].join(":");
  const key = [projectId, view, filter, state, order, peopleKey].join("/");
  // Premier affichage : squelette jusqu’à la lecture serveur, lancée avec la page. Elle est lue
  // ici plutôt que par Suspense, qui retarde l’apparition du contenu d’environ 300 ms après un repli.
  const [feed, setStored] = useState(() => cache?.get(key));
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const generation = useRef(0);
  const busy = useRef(false);
  const desired = useRef(1);
  const restore = useRef(restorePages);
  const mountedRevision = useRef(revision);
  useEffect(() => { desired.current = restore.current(); }, []);

  useEffect(() => {
    if (feed) cache?.set(key, feed);
  }, [cache, key, feed]);

  useEffect(() => {
    if (!projectId) return;
    const run = ++generation.current;
    busy.current = true;
    const keep = (next: TaskFeed) => setStored(previous => !previous || next.fetchedAt >= previous.fetchedAt ? next : previous);
    async function fromClient() {
      const next: TaskFeed = { tasks: [], more: false, devCount: 0, fetchedAt: 0 };
      for (let page = 0; page < desired.current; page++) {
        const response = await loadTasks(projectId!, view, filter, next.tasks.length, state, order, people);
        if (generation.current !== run) return;
        if ("error" in response) throw new Error(response.error);
        next.tasks.push(...response.tasks);
        Object.assign(next, { more: response.more, devCount: response.devCount, fetchedAt: response.fetchedAt });
        if (!next.more) break;
      }
      keep(next);
    }
    async function refresh() {
      setPending(true);
      try {
        const server = initial && !retry && revision === mountedRevision.current && desired.current === 1 ? await initial : undefined;
        if (generation.current !== run) return;
        if (server && !("error" in server) && Date.now() - server.fetchedAt < freshFor) keep(server);
        else await fromClient();
        if (generation.current === run) setError(undefined);
      } catch {
        if (generation.current === run) setError("Impossible de charger les tâches. Réessayez.");
      } finally {
        if (generation.current === run) { busy.current = false; setPending(false); }
      }
    }
    void refresh();
    return () => { generation.current = run + 1; };
    // peopleKey résume people : l'objet change à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, view, filter, revision, retry, state, order, initial, peopleKey]);

  async function next() {
    if (!projectId || !feed || busy.current || !feed.more) return;
    const run = generation.current;
    busy.current = true;
    setPending(true);
    try {
      const response = await loadTasks(projectId, view, filter, feed.tasks.length, state, order, people);
      if (generation.current !== run) return;
      if ("error" in response) throw new Error(response.error);
      const seen = new Set(feed.tasks.map(task => task.id));
      setStored({ ...response, tasks: [...feed.tasks, ...response.tasks.filter(task => !seen.has(task.id))] });
      desired.current++;
    } catch {
      if (generation.current === run) setError("Impossible de charger la suite. Réessayez.");
    } finally {
      if (generation.current === run) { busy.current = false; setPending(false); }
    }
  }

  return {
    tasks: feed?.tasks ?? [], more: feed?.more ?? false, devCount: feed?.devCount ?? 0,
    ready: Boolean(feed), error, pending, retry: () => setRetry(value => value + 1), next,
  };
}
