import { roleLabels, type Role } from "@/lib/himjlean/roles";
import type { Organisation } from "../workspace-data";
import styles from "./team.module.css";

// Pastille de rôle : violet pour le Propriétaire, jaune pour l’Admin, bleu pour le Reader.
export function RoleBadge({ role }: { role: Role }) {
  return <span className={styles.role} data-role={role}><span aria-hidden="true" className={styles.roleDot} />{roleLabels[role]}</span>;
}

export function OrganisationAlert({ alert }: { alert: Organisation["alert"] }) {
  if (!alert) return null;
  return <span className={styles.alert}>
    <span aria-hidden="true" className={styles.alertDot} />
    {alert === "member_left" ? "Un membre a quitté" : "Aucun membre invité"}
  </span>;
}

