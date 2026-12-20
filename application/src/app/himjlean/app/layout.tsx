import { Suspense, type ReactNode } from "react";
import { WorkspaceLoading } from "./WorkspaceLoading";

export const metadata = { title: "Espace de travail | himjlean", robots: { index: false, follow: false } };

// Le grand loader ne sert qu’au premier chargement direct : une navigation interne
// garde l’écran affiché et ne fait jamais réapparaître ce repli.
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<WorkspaceLoading />}>{children}</Suspense>;
}
