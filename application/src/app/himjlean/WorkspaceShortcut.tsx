"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { appPath, isId } from "@/lib/himjlean/paths";
import { ActionLink, Icon } from "./controls";
import { useCurrentProject } from "./app/WorkspaceNavigation";

const storageKey = (accountId: string) => `himjlean-workspace:${accountId}`;
const resumePath = `${appPath}/reprendre`;

export function RememberWorkspace({ accountId, organisationId, projects }: {
  accountId: string; organisationId: string; projects: { id: string; name: string }[];
}) {
  const projectId = useCurrentProject(projects)?.id;
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(accountId), JSON.stringify({ organisationId, projectId }));
    } catch { /* Le cookie d’organisation reste disponible. */ }
  }, [accountId, organisationId, projectId]);
  return null;
}

export function WorkspaceShortcut({ accountId, dashboard = false, className, labelClassName }: {
  accountId: string; dashboard?: boolean; className?: string; labelClassName?: string;
}) {
  const label = dashboard ? "Dashboard" : "Retour";
  const router = useRouter();
  return <ActionLink href={resumePath} prefetch={false} className={className} aria-label={label} onClick={event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return;
    try {
      const context = JSON.parse(localStorage.getItem(storageKey(accountId)) ?? "null");
      if (typeof context?.organisationId !== "string" || !isId(context.organisationId)) return;
      const query = new URLSearchParams({ organisation: context.organisationId });
      if (typeof context.projectId === "string" && isId(context.projectId)) query.set("projet", context.projectId);
      event.preventDefault();
      router.push(`${resumePath}?${query}`);
    } catch { /* Laisser le lien suivre le repli serveur. */ }
  }}><>{dashboard && <Icon name="overview" />}<span className={labelClassName}>{label}</span></></ActionLink>;
}
