export const productPath = "/himjlean";
export const loginPath = `${productPath}/connexion`;
export const appPath = `${productPath}/app`;
export const callbackPath = `${productPath}/auth/retour`;

export const organisationPath = (id: string) => `${appPath}/organisations/${id}`;
export const projectPath = (organisation: string, project: string) =>
  `${organisationPath(organisation)}/projets/${project}`;
export const invitationPath = (token: string) => `${productPath}/invitation?jeton=${token}`;

export function isId(value: string) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

// Lien d’invitation : 64 caractères hexadécimaux générés par la base.
export function isInvitationToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function isMcpAuthorizationId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
