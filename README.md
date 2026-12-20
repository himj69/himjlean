# himjlean

Un serveur MCP et une interface web pour gérer ses tâches de développement depuis son agent de code.

**[Voir himjlean en ligne](https://www.himjconception.com/himjlean)** · [Installer le plugin](docs/installation.md) · [Lire l’architecture](docs/architecture.md) · [Conditions d’utilisation du code](LICENSES.md)

## Ce que fait le produit

Codex, Claude Code ou OpenCode peuvent retrouver les projets d’une organisation, consulter et modifier les tâches, travailler sur le cadrage stratégique et utiliser les fonctions d’équipe selon les droits du compte. L’interface web permet de suivre ces données, gérer les organisations et autoriser ou révoquer les agents.

## Ce que contient ce dépôt

| Dossier | Contenu |
| --- | --- |
| `application/src/app/himjlean/` | Page produit, connexion, consentement et espace connecté |
| `application/src/app/mcp/` | Point d’entrée HTTP du serveur MCP |
| `application/src/lib/himjlean/` | Outils, contrôles et logique du produit |
| `application/supabase/` | Migrations, configuration locale de référence et tests SQL |
| `application/tests/unit/` | Tests ciblés du code himjlean |
| `plugins/himjlean/` | Plugin et skill pour connecter les agents au service en ligne |
| `.agents/`, `.claude-plugin/`, `opencode/` | Manifestes des marketplaces et configuration OpenCode |

Les sources applicatives sont sélectionnées depuis le commit de production `b36e9397a8da7567e2deb4e9d51727b28728a222`. Les pages de conseil HIMJ Conception, cas clients, archives privées et fonctionnalités en cours de développement ne sont pas incluses. Les adaptations de présentation et de chemins figurent dans [la provenance](docs/provenance.md) et [le manifeste des sources](docs/source-manifest.json).

L’objectif est de rendre le fonctionnement du produit lisible. Ce dépôt ne fournit pas d’installateur pour héberger sa propre instance et ne promet pas une configuration autonome prête à lancer. Le plugin configure l’accès au serveur hébergé existant ; il n’installe pas le serveur sur votre ordinateur.

## Connecter son agent au service

Créez ou ouvrez votre compte sur [himjlean](https://www.himjconception.com/himjlean), puis suivez [les instructions Codex, Claude Code et OpenCode](docs/installation.md). L’autorisation s’effectue dans le navigateur. Vérifiez le compte et le domaine affichés avant de consentir ; vous pouvez révoquer l’accès depuis l’interface.

OpenCode reste en bêta. Après une installation ou une mise à jour, ouvrez une nouvelle conversation pour retrouver les outils.

## Lecture du code et configuration

Voir [l’architecture](docs/architecture.md) pour le chemin d’un appel web ou MCP. `application/.env.example` décrit les noms des variables, avec des valeurs vides. Les clés privées, jetons, mots de passe et configurations réelles ne doivent jamais être ajoutés au dépôt ou à une issue.

Les migrations supposent un Supabase compatible avec le serveur OAuth ; créer les applications OAuth et configurer leurs retours est une opération distincte. Les configurations du plugin ciblent le service HIMJ en ligne. Copier ces fichiers ne crée pas une instance personnelle.

## Droits et sécurité

Le [plugin reste sous licence MIT](LICENSE-MIT). Le code original de l’application est visible sous une [licence d’usage personnel non commercial](LICENSE) : l’apprentissage et les modifications personnelles sont autorisés ; les usages professionnels ou commerciaux demandent un accord écrit. Les [licences tierces](LICENSES.md) restent applicables.

Pour signaler un problème sensible, suivez [SECURITY.md](SECURITY.md) et n’ouvrez pas d’issue contenant des identifiants, données personnelles ou détails d’exploitation.
