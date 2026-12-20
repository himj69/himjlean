"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../controls";
import { followUpTitle, priorities, statuses, type Task } from "./data";
import { writeTask, type TaskWrite } from "./actions";
import { canManageTasks, MemberName, MemberOptions, type TaskProject } from "./members";
import styles from "./preview.module.css";

export type { TaskProject };
export type Editor = { kind: "create"; id: string; source?: Task } | { kind: "configuration" | "realisation"; task: Task };

function DurationFields({ name, label, value }: { name: string; label: string; value?: number | null }) {
  return <fieldset><legend>{label}</legend><div className={styles.durationFields}>
    <label>Heures<input name={`${name}Hours`} type="number" min={0} max={9999999} defaultValue={value == null ? "" : Math.floor(value / 60)} /></label>
    <label>Minutes<input name={`${name}Minutes`} type="number" min={0} max={59} defaultValue={value == null ? "" : value % 60} /></label>
  </div></fieldset>;
}

export function TaskEditor({ editor, project, onSaved, onCancel, onDirty, onPending }: {
  editor: Editor; project: TaskProject; onSaved: (task: Task) => void;
  onCancel: () => void; onDirty: () => void; onPending: (pending: boolean) => void;
}) {
  const initial = editor.kind === "create" ? editor.source : editor.task;
  const followUpSource = editor.kind === "create" ? editor.source : undefined;
  const [version, setVersion] = useState(initial?.version);
  const [error, setError] = useState<string>();
  const [latest, setLatest] = useState<Task>();
  const [pending, setPending] = useState(false);
  const [originVisible, setOriginVisible] = useState(Boolean(followUpSource?.description));
  const formElement = useRef<HTMLFormElement>(null);
  const description = useRef<HTMLTextAreaElement>(null);
  // Un Reader renseigne sa réalisation sans changer l'attribution : le champ désactivé n'est pas envoyé.
  const manage = canManageTasks(project);
  useEffect(() => {
    formElement.current?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
  }, []);

  function closeOrigin(apply: boolean) {
    if (apply && followUpSource && description.current) {
      description.current.value = followUpSource.description;
      onDirty();
    }
    setOriginVisible(false);
    description.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || latest) return;
    const form = new FormData(event.currentTarget);
    const target: TaskWrite = editor.kind === "create"
      ? { kind: "create", id: editor.id, sourceId: editor.source?.id }
      : { kind: editor.kind, id: editor.task.id, version: version ?? 0 };
    setPending(true);
    onPending(true);
    setError(undefined);
    try {
      const response = await writeTask(project.id, target, form);
      if (response.task) onSaved(response.task);
      else {
        setError(response.error);
        setLatest(response.latest);
      }
    } catch {
      setError("La connexion a été interrompue. Vous pouvez réessayer.");
    } finally {
      setPending(false);
      onPending(false);
    }
  }

  return <form ref={formElement} className={styles.editor} onChange={onDirty} onSubmit={submit} aria-busy={pending}>
    <fieldset disabled={pending} className={styles.editorFields}>
      {editor.kind === "realisation" ? <>
        <label>Description de la réalisation<textarea aria-label="Description de la réalisation" name="result" maxLength={500} rows={4} defaultValue={initial?.result} /></label>
        <label>Date de réalisation en dev<input name="devDate" type="date" defaultValue={initial?.devDate} /></label>
        <DurationFields name="spent" label="Temps passé" value={initial?.spentMinutes} />
        <label>Réalisée par<select name="realisedBy" defaultValue={initial?.realisedBy ?? ""} disabled={!manage}>
          <option value="">Non renseignée</option><MemberOptions members={project.members} current={initial?.realisedBy} />
        </select></label>
      </> : <>
        <label>Titre<input name="title" required maxLength={50} defaultValue={followUpSource ? followUpTitle(followUpSource.title) : initial?.title} /></label>
        <label>Description<textarea ref={description} aria-label="Description" name="description" maxLength={500} rows={4} defaultValue={followUpSource ? "" : initial?.description} /></label>
        {followUpSource && originVisible && <div role="group" aria-label="Description de la tâche d’origine" className={styles.suggestion}>
          <strong>Description de la tâche d’origine</strong>
          <p>{followUpSource.description}</p>
          <div className={styles.suggestionActions}>
            <Button onClick={() => closeOrigin(true)}>Appliquer</Button>
            <Button onClick={() => closeOrigin(false)}>Masquer</Button>
          </div>
        </div>}
        <label>Priorité<select name="priority" defaultValue={initial?.priority ?? "Indéfinie"}>
          {priorities.map(priority => <option key={priority}>{priority}</option>)}
        </select></label>
        <DurationFields name="estimate" label="Temps estimé" value={editor.kind === "create" ? undefined : initial?.estimateMinutes} />
        <label>Demandée par<select name="requestedBy" defaultValue={editor.kind === "create" ? project.userId : initial?.requestedBy ?? ""}>
          <option value="">Non renseignée</option><MemberOptions members={project.members} current={initial?.requestedBy} />
        </select></label>
        {editor.kind === "create" && <label>Réalisée par<select name="realisedBy" defaultValue="">
          <option value="">Non renseignée</option><MemberOptions members={project.members} />
        </select></label>}
      </>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {latest && <div className={styles.suggestion}>
      <strong>Version enregistrée</strong>
      <dl>
        <dt>État</dt><dd>{statuses[latest.status]}</dd>
        {editor.kind === "realisation" ? <>
          <dt>Réalisation</dt><dd>{latest.result || "Vide"}</dd>
          <dt>Date dev</dt><dd>{latest.devDate ?? "Vide"}</dd>
          <dt>Temps passé</dt><dd>{latest.duration ?? "Vide"}</dd>
          <dt>Réalisée par</dt><dd><MemberName members={project.members} id={latest.realisedBy} /></dd>
        </> : <>
          <dt>Titre</dt><dd>{latest.title}</dd>
          <dt>Description</dt><dd>{latest.description || "Vide"}</dd>
          <dt>Priorité</dt><dd>{latest.priority}</dd>
          <dt>Estimation</dt><dd>{latest.estimate ?? "Vide"}</dd>
          <dt>Demandée par</dt><dd><MemberName members={project.members} id={latest.requestedBy} /></dd>
        </>}
      </dl>
      {latest.status === "prod"
        ? <Button onClick={() => onSaved(latest)}>Ouvrir la fiche livrée</Button>
        : <Button onClick={() => { setVersion(latest.version); setLatest(undefined); setError(undefined); }}>Garder ma saisie</Button>}
    </div>}
    <div className={styles.editorActions}>
      <Button onClick={onCancel} disabled={pending}>Annuler</Button>
      <Button type="submit" className={styles.save} disabled={Boolean(latest)} pending={pending}>
        {pending ? "Enregistrement…" : editor.kind === "create" ? "Créer la tâche" : "Appliquer"}
      </Button>
    </div>
  </form>;
}
