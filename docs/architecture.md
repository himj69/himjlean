# Lire le fonctionnement de himjlean

## Interface web

Les routes `src/app/himjlean/` affichent la page publique et l’espace connecté. Les actions serveur récupèrent une session Supabase, valident les paramètres puis passent par les tables protégées par RLS ou les fonctions SQL. Le proxy renouvelle les cookies de session. Les composants et hooks partagés nécessaires sont inclus ; le reste de la vitrine de conseil est exclu.

## Serveur MCP

L’agent appelle `/mcp` sur le même serveur Next.js. La route vérifie le jeton, son émetteur, son audience et sa session avant d’appeler les outils. Les fonctions SQL contrôlent l’accès aux organisations et projets ainsi que les rôles. Les déclarations `readOnlyHint` et `destructiveHint` renseignent le client ; elles ne remplacent pas les contrôles d’accès en base.

La métadonnée `/.well-known/oauth-protected-resource/mcp` indique le serveur d’autorisation Supabase. L’utilisateur consent dans `/himjlean/auth/mcp`. Les clients OAuth autorisés figurent en configuration et dans une table dédiée ; le hook des jetons définit l’audience du serveur.

## Données et droits

Les migrations décrivent organisations, projets, tâches, cadrage, membres, invitations, notifications et suivi des connexions MCP. Les comptes ont des rôles Propriétaire, Admin ou Reader. Les politiques web et les accès MCP sont distincts. Les tests SQL et les tests TypeScript documentent des règles ; leur présence ne certifie pas l’absence de failles.

## Ce que le code n’emporte pas

La base de production, ses données, les réglages effectifs du fournisseur d’identité, les clés et les protections du fournisseur d’hébergement ne font pas partie de cette sélection. Les e-mails de connexion sont gérés par Supabase Auth ; les invitations d’équipe ont leur propre configuration Resend. Le garde-fou de développement connaît encore le projet Dev HIMJ, comme dans la version source.

La version présentée conserve les routes de production. Elle est publiée pour lecture et étude : aucune garantie d’hébergement autonome n’est fournie.
