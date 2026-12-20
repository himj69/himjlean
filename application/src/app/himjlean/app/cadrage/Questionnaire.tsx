"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { questions, cadrageProgress, answerHorizon, isObsolete, type CadrageAnswer } from "@/lib/himjlean/cadrage";
import { memberEmail, type Member, type Role } from "@/lib/himjlean/roles";
import { ActionLink, Button, CopyButton, Icon, RestrictedButton } from "../../controls";
import { usePendingTracker } from "../../pending-store";
import { applySuggestion, removeSuggestion, saveCadrage, saveSuggestion } from "./actions";
import type { CadrageSuggestion } from "./data";
import styles from "./questionnaire.module.css";

// Rôle du compte, membres pour nommer les auteurs, et suggestions des Admins du projet.
type Access = { role: Role; userId: string; members: Member[]; suggestions: CadrageSuggestion[] };
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

// Prompt à coller dans l'agent de code, qui lance l'entretien par le MCP himjlean.
export function launchPrompt(projectName: string, projectId: string) {
  return `Lance le cadrage stratégique himjlean de mon projet « ${projectName} » (identifiant ${projectId}) : sélectionne ce projet, puis utilise himjlean_start_cadrage et suis son protocole.`;
}

function LaunchPrompt({ projectName, projectId }: { projectName: string; projectId: string }) {
  const prompt = launchPrompt(projectName, projectId);
  return <div className={styles.launch}>
    <p className={styles.launchTitle}>Lancez le cadrage stratégique depuis votre agent de code</p>
    <p className={styles.launchHint}>
      Collez ce prompt dans une session de votre agent de code, par exemple Claude Code ou Codex, avec le MCP himjlean connecté.
    </p>
    <div className={styles.launchBlock}>
      <code className={styles.launchPrompt}>{prompt}</code>
      <CopyButton value={prompt} name="Prompt de cadrage" />
    </div>
  </div>;
}

export function CadrageReadError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <div className={styles.error}>
    <p role="alert">Impossible de charger le cadrage stratégique.</p>
    <Button pending={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? "Chargement…" : "Réessayer"}</Button>
  </div>;
}

function Progress({ progress, label = "Questions prioritaires traitées" }: { progress: ReturnType<typeof cadrageProgress>; label?: string }) {
  const { completed, total } = progress;
  return <div className={styles.progress}>
    <p><strong>{completed} / {total}</strong> {label.toLowerCase()}</p>
    <progress aria-label={label} value={completed} max={total} />
  </div>;
}

export function CadrageReminder({ answers, href }: { answers: CadrageAnswer[] | null; href: string }) {
  if (!answers) return <CadrageReadError />;
  const progress = cadrageProgress(answers);
  if (progress.completed === progress.total) return null;
  return <section className={styles.reminder} aria-label="Avancement du cadrage stratégique">
    <div><h2>Cadrage stratégique</h2><Progress progress={progress} /></div>
    <ActionLink href={href}>{progress.completed === 0 ? "Commencer le cadrage" : "Reprendre le cadrage"}</ActionLink>
  </section>;
}

export function Questionnaire({ answers, orgId, projectId, projectName, openFromReminder, access }: {
  answers: CadrageAnswer[] | null; orgId: string; projectId: string; projectName: string; openFromReminder: boolean;
  access: Access;
}) {
  const [open, setOpen] = useState(openFromReminder);
  const heading = useRef<HTMLHeadingElement>(null);
  const [local, setLocal] = useState<Record<number, CadrageAnswer>>({});
  const current = new Map(answers?.map(answer => [answer.questionId, answer]));
  for (const answer of Object.values(local)) {
    if (answer.version > (current.get(answer.questionId)?.version ?? 0)) current.set(answer.questionId, answer);
  }
  const progress = answers ? cadrageProgress([...current.values()], "all") : null;
  const record = (answer: CadrageAnswer) => setLocal(previous => ({ ...previous, [answer.questionId]: answer }));
  useEffect(() => {
    if (openFromReminder) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [openFromReminder]);

  return <section className={styles.section} id="cadrage-strategique" aria-labelledby="cadrage-heading">
    <h2 ref={heading} tabIndex={-1} id="cadrage-heading">
      <Button aria-expanded={open} aria-controls="cadrage-contenu" className={styles.toggle} onClick={() => setOpen(value => !value)}>
        <span className={styles.toggleCopy}>
          <span>Cadrage stratégique</span>
          <span className={styles.subtitle}>Précisez les utilisateurs, le problème et les objectifs du projet.</span>
        </span>
        <span className={styles.toggleMeta}>
          {progress && <span className={styles.progressBadge}>{progress.completed === progress.total
            ? "Cadrage terminé" : `${progress.completed} / ${progress.total} traitées`}</span>}
          <Icon name="chevron" />
        </span>
      </Button>
    </h2>
    <div id="cadrage-contenu" className={styles.content} hidden={!open}>
      <LaunchPrompt projectName={projectName} projectId={projectId} />
      {progress ? <>
        <Progress progress={progress} label="Questions traitées" />
        <ol className={styles.list}>
          {questions.map(question => <QuestionRow key={question.id} question={question}
            current={current.get(question.id)} orgId={orgId} projectId={projectId} record={record} access={access} />)}
        </ol>
      </> : <CadrageReadError />}
    </div>
  </section>;
}

function SuggestionItem({ suggestion, access, orgId, projectId, record }: {
  suggestion: CadrageSuggestion; access: Access; orgId: string; projectId: string; record: (answer: CadrageAnswer) => void;
}) {
  const [busy, setBusy] = useState<"apply" | "remove">();
  const [error, setError] = useState<string>();
  usePendingTracker(Boolean(busy));
  const owner = access.role === "owner";
  const mine = suggestion.authorId === access.userId;

  async function run(kind: "apply" | "remove") {
    setBusy(kind);
    setError(undefined);
    try {
      if (kind === "apply") {
        const result = await applySuggestion(orgId, projectId, suggestion.questionId, suggestion.authorId);
        if (result.saved) record(result.saved);
        setError(result.error);
      } else {
        setError((await removeSuggestion(orgId, projectId, suggestion.questionId, suggestion.authorId)).error);
      }
    } catch {
      setError("La connexion a été interrompue. Réessayez.");
    } finally {
      setBusy(undefined);
    }
  }

  return <div className={styles.suggestion}>
    <p className={styles.suggestionAuthor}>
      <strong>Suggestion de {memberEmail(access.members, suggestion.authorId) ?? "un ancien membre"}</strong>
      {" · "}<time dateTime={suggestion.updatedAt}>{dateFormat.format(new Date(suggestion.updatedAt))}</time>
    </p>
    <p className={styles.answer}>{suggestion.answer}</p>
    {(owner || mine) && <div className={styles.actions}>
      {owner && <Button pending={busy === "apply"} disabled={Boolean(busy)} onClick={() => run("apply")}>{busy === "apply" ? "Application…" : "Appliquer"}</Button>}
      <Button pending={busy === "remove"} disabled={Boolean(busy)} onClick={() => run("remove")}>
        {busy === "remove" ? "Retrait…" : owner ? "Refuser" : "Retirer ma suggestion"}
      </Button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

// La suggestion la plus récente s'affiche, les autres se déplient.
function Suggestions({ suggestions, ...props }: { suggestions: CadrageSuggestion[]; access: Access; orgId: string; projectId: string; record: (answer: CadrageAnswer) => void }) {
  if (!suggestions.length) return null;
  const [latest, ...others] = suggestions;
  return <div className={styles.suggestions}>
    <SuggestionItem suggestion={latest} {...props} />
    {others.length > 0 && <details className={styles.moreSuggestions}>
      <summary>{others.length === 1 ? "1 autre suggestion" : `${others.length} autres suggestions`}</summary>
      {others.map(suggestion => <SuggestionItem key={suggestion.authorId} suggestion={suggestion} {...props} />)}
    </details>}
  </div>;
}

function QuestionRow({ question, current, orgId, projectId, record, access }: {
  question: typeof questions[number]; current?: CadrageAnswer; orgId: string; projectId: string;
  record: (answer: CadrageAnswer) => void; access: Access;
}) {
  const [draft, setDraft] = useState<CadrageAnswer>();
  const [latest, setLatest] = useState<CadrageAnswer>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const applicable = current?.applicable ?? true;
  const obsolete = Boolean(current && isObsolete(current));
  const datedAnswer = answerHorizon(question.id) > 0 && applicable && Boolean(current?.answer?.trim());
  const article = useRef<HTMLElement>(null);
  const labelId = `cadrage-question-${question.id}`;
  // Un Admin propose une réponse, que le Propriétaire applique ou refuse.
  const proposing = access.role === "admin";
  const suggestions = access.suggestions.filter(suggestion => suggestion.questionId === question.id);
  const ownSuggestion = suggestions.find(suggestion => suggestion.authorId === access.userId);

  function close() {
    setDraft(undefined);
    setError(undefined);
    setLatest(undefined);
    requestAnimationFrame(() => article.current?.querySelector<HTMLButtonElement>("[data-edit-answer]")?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || pending || latest) return;
    setPending(true);
    setError(undefined);
    try {
      if (proposing) {
        const result = await saveSuggestion(orgId, projectId, question.id, draft.answer ?? "");
        if (result.error) setError(result.error);
        else close();
        return;
      }
      const result = await saveCadrage(orgId, projectId, draft);
      if (result.saved) {
        record(result.saved);
        close();
      } else {
        setError(result.error);
        setLatest(result.latest);
        if (result.latest) record(result.latest);
      }
    } catch {
      setError("La connexion a été interrompue. Réessayez.");
    } finally {
      setPending(false);
    }
  }

  return <li className={styles.question}>
    <article ref={article} aria-labelledby={labelId}>
      <div className={styles.questionHeader}>
        <h3 id={labelId}>{question.label}</h3>
        <span className={styles.score} aria-label={`Pertinence ${question.score} %`}>{question.score} %</span>
      </div>
      <p className={styles.state}>{!applicable ? "Non applicable" : obsolete ? "À actualiser" : current?.answer?.trim() ? "Répondue" : "À répondre"}</p>
      {datedAnswer && <p className={styles.state}>
        {current?.updatedAt ? <>Dernière modification · <time dateTime={current.updatedAt}>{new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(new Date(current.updatedAt))}</time></> : "Date inconnue"}
        {obsolete && <span className={styles.obsoleteBadge}>Obsolète</span>}
      </p>}
      {draft ? <form className={styles.form} onSubmit={submit} aria-busy={pending}>
        <label>Réponse
          <textarea aria-label="Réponse" value={draft.answer ?? ""} maxLength={300} rows={3}
            disabled={pending || !draft.applicable} aria-describedby={`${labelId}-count`}
            onChange={event => setDraft({ ...draft, answer: event.target.value })} />
        </label>
        <p className={styles.count} id={`${labelId}-count`}>{draft.answer?.length ?? 0} / 300 caractères</p>
        {!proposing && <label className={styles.checkbox}>
          <input type="checkbox" checked={!draft.applicable} disabled={pending}
            onChange={event => setDraft({ ...draft, applicable: !event.target.checked })} />
          Non applicable
        </label>}
        {error && <p role="alert">{error}</p>}
        {latest && <div className={styles.conflict}>
          <p>Version enregistrée · {latest.applicable ? latest.answer || "À répondre" : "Non applicable"}</p>
          <Button onClick={() => {
            setDraft({ ...draft, version: latest.version });
            setLatest(undefined);
            setError(undefined);
          }}>Garder ma saisie</Button>
        </div>}
        <div className={styles.actions}>
          <Button disabled={pending} onClick={close}>Annuler</Button>
          <Button disabled={Boolean(latest)} pending={pending} type="submit">{pending ? "Enregistrement…" : proposing ? "Proposer" : "Appliquer"}</Button>
        </div>
      </form> : <>
        {applicable && current?.answer && <p className={obsolete ? `${styles.answer} ${styles.obsoleteAnswer}` : styles.answer}>{current.answer}</p>}
        <Suggestions suggestions={suggestions} access={access} orgId={orgId} projectId={projectId} record={record} />
        <div className={styles.actions}>
          {access.role === "reader" ? <RestrictedButton>Modifier</RestrictedButton>
            : <Button data-edit-answer onClick={() => setDraft(proposing
              ? { questionId: question.id, answer: ownSuggestion?.answer ?? current?.answer ?? null, applicable: true, version: 0 }
              : current ?? { questionId: question.id, answer: null, applicable: true, version: 0 })}>
              {proposing ? (ownSuggestion ? "Modifier ma suggestion" : "Proposer une réponse") : "Modifier"}
            </Button>}
        </div>
      </>}
    </article>
  </li>;
}
