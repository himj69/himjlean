import { documentationGroups, documentationSections, type DocProblem, type DocPrompt, type DocRight, type DocTool } from "@/lib/himjlean/documentation";
import type { installationGuide } from "@/lib/himjlean/install-config";
import { agentNames, agents, type Agent } from "@/lib/himjlean/installation";
import { afterUpdate, journal, updateCommand } from "@/lib/himjlean/mcp-versions";
import { roleLabels } from "@/lib/himjlean/roles";
import { CopyButton } from "./controls";
import { BackToTop, DocumentationLayout, ReadingProgress, RevealSection } from "./DocumentationChrome";
import { Installation } from "./Installation";
import styles from "./documentation.module.css";

type Guide = ReturnType<typeof installationGuide>;

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });
const formatDate = (date: string) => dateFormat.format(new Date(date));

function Command({ text, name }: { text: string; name: string }) {
  return <div className={styles.codeRow}>
    <pre tabIndex={0}><code>{text}</code></pre>
    <CopyButton value={text} name={name} />
  </div>;
}

function ToolTable({ tools }: { tools: DocTool[] }) {
  return <div className={styles.tableWrap}>
    <table className={styles.table}>
      <thead><tr><th scope="col">Outil</th><th scope="col">Rôle minimum</th><th scope="col">Ce qu’il fait</th><th scope="col">Accord</th></tr></thead>
      <tbody>
        {tools.map(tool => <tr key={tool.name}>
          <th scope="row"><code className={styles.toolName}>{tool.name}</code></th>
          <td><span className={styles.role} data-role={tool.role}><span aria-hidden="true" className={styles.roleDot} />{roleLabels[tool.role]}</span></td>
          <td>{tool.effect}</td>
          <td>{tool.consent
            ? <span className={styles.consent}>Votre accord</span>
            : <span className={styles.noConsent} aria-label="Aucun accord demandé">—</span>}</td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function RightsTable({ rights }: { rights: DocRight[] }) {
  const cell = (value: string) => <td data-refused={value === "Non" || undefined}>{value}</td>;
  return <div className={styles.tableWrap}>
    <table className={styles.table}>
      <thead><tr>
        <th scope="col">Action</th>
        <th scope="col"><span className={styles.role} data-role="owner"><span aria-hidden="true" className={styles.roleDot} />{roleLabels.owner}</span></th>
        <th scope="col"><span className={styles.role} data-role="admin"><span aria-hidden="true" className={styles.roleDot} />{roleLabels.admin}</span></th>
        <th scope="col"><span className={styles.role} data-role="reader"><span aria-hidden="true" className={styles.roleDot} />{roleLabels.reader}</span></th>
      </tr></thead>
      <tbody>
        {rights.map(right => <tr key={right.action}>
          <th scope="row">{right.action}</th>
          {cell(right.owner)}
          {cell(right.admin)}
          {cell(right.reader)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function ProblemTable({ problems }: { problems: DocProblem[] }) {
  return <div className={styles.tableWrap}>
    <table className={styles.table}>
      <thead><tr><th scope="col">Ce que vous voyez</th><th scope="col">Pourquoi</th><th scope="col">Quoi faire</th></tr></thead>
      <tbody>
        {problems.map(problem => <tr key={problem.symptom}>
          <th scope="row">{problem.symptom}</th>
          <td>{problem.cause}</td>
          <td>{problem.fix}</td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function Prompts({ prompts }: { prompts: DocPrompt[] }) {
  return <div className={styles.prompts}>
    {prompts.map(item => <div key={item.prompt}>
      <h3 className={styles.promptIntent}>{item.intent}</h3>
      <Command text={item.prompt} name="Demande à copier" />
    </div>)}
  </div>;
}

// Mises à jour : la liste vient du journal du serveur, pour qu'aucune version ne soit recopiée à la main.
function Updates({ agent }: { agent: Agent }) {
  const releases = [...journal.releases].reverse();
  const changes = [...journal.serverChanges].reverse();
  return <>
    <p className={styles.recommended}>Version recommandée du plugin : <strong>{journal.recommended}</strong>.</p>
    {agents.map(choice => <div key={choice} className={styles.updateAgent} data-current={choice === agent || undefined}>
      <h3 className={styles.promptIntent}>{agentNames[choice]}</h3>
      <Command text={updateCommand(choice)} name={"Commande de mise à jour " + agentNames[choice]} />
      <p className={styles.updateAfter}>{afterUpdate(choice, journal.recommended)}</p>
    </div>)}
    <h3 className={styles.updateHeading}>Versions du plugin</h3>
    <ul className={styles.timeline}>
      {releases.map(release => <li key={release.version}>
        <strong>{release.version}</strong> <span className={styles.timelineDate}>{formatDate(release.date)}</span>
        <p>{release.summary}</p>
      </li>)}
    </ul>
    <h3 className={styles.updateHeading}>Nouveautés du serveur</h3>
    <ul className={styles.timeline}>
      {changes.map(change => <li key={change.id}>
        <span className={styles.timelineDate}>{formatDate(change.date)}</span>
        <p>{change.summary}</p>
      </li>)}
    </ul>
  </>;
}

export function Documentation({ agent, guide }: { agent: Agent; guide: Guide }) {
  return <>
    <ReadingProgress />
    <DocumentationLayout groups={documentationGroups}>
      <Installation key={agent} agent={agent} guide={guide} />
      {documentationSections.filter(section => section.id !== "installation").map(section =>
        <RevealSection key={section.id} id={section.id} label={section.title}>
          <h2 className={styles.sectionTitle}>{section.title}</h2>
          {section.intro.map(line => <p key={line} className={styles.intro}>{line}</p>)}
          {section.tools && <ToolTable tools={section.tools} />}
          {section.rights && <RightsTable rights={section.rights} />}
          {section.problems && <ProblemTable problems={section.problems} />}
          {section.updates && <Updates agent={agent} />}
          {section.notes && <ul className={styles.notes}>{section.notes.map(note => <li key={note}>{note}</li>)}</ul>}
          {section.prompts && <Prompts prompts={section.prompts} />}
        </RevealSection>)}
    </DocumentationLayout>
    <BackToTop />
  </>;
}
