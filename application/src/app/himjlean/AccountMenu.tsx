import { getMcpConfig } from "@/lib/himjlean/mcp-config";
import { appPath } from "@/lib/himjlean/paths";
import { SignOutForm } from "./SignOutForm";
import { ActionLink, Disclosure, Icon } from "./controls";
import styles from "./workspace.module.css";

export function AccountMenu({ email, publicPage = false }: { email: string; publicPage?: boolean }) {
  return (
    <Disclosure name="Compte" label={<Icon name="account" />} className={styles.account}>
      <p className={styles.email}>{email}</p>
      {publicPage && <>
        <ActionLink href={appPath}>Toutes les organisations</ActionLink>
        <ActionLink href={`${appPath}/derniers-projets`} prefetch={false}>Tous les projets</ActionLink>
      </>}
      {!publicPage && getMcpConfig() && <ActionLink href={`${appPath}/connexions-mcp`}>Connexions MCP</ActionLink>}
      <SignOutForm />
    </Disclosure>
  );
}
