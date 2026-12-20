# Provenance des sources

## Références

- Application : commit de production `b36e9397a8da7567e2deb4e9d51727b28728a222` (V2), sans import de l’historique du dépôt privé.
- Plugin : historique public conservé ; base de préparation `47caaba1b9fc04d3a19ef135855a91ee8fb4ec53`, version 0.3.0.
- Le [manifeste](source-manifest.json) donne la correspondance et les empreintes SHA-256 des fichiers sélectionnés. Les fichiers de licence et les nouveaux documents s’y ajoutent.

## Adaptations de l’export

Les sources sont regroupées dans `application/`. Les adaptations initiales des fichiers de production sont les suivantes :

- `src/lib/himjlean/install-config.ts` importe les exemples Dev depuis leur emplacement existant à la racine du dépôt ;
- le test du plugin suit aussi ce nouvel emplacement ;
- `package.json` ne garde que les commandes correspondant aux sources conservées, sans scripts de base distante ou de diagnostic privé ; les déclarations de dépendances directes sont conservées ;
- `.env.example` est limité aux noms de variables himjlean et ne contient aucune valeur ;
- `src/lib/site.ts` conserve l’origine du service mais retire les chemins des pages de conseil exclues ;
- le layout racine porte les métadonnées de présentation himjlean au lieu du texte de conseil.

Les références de dépôt des guides et du suivi des mises à jour sont préparées pour le nom `himj69/himjlean`. Les fichiers d’installation continuent de viser `https://www.himjconception.com/mcp` ; ni le domaine ni les clients OAuth du service existant ne sont changés. Ces identifiants de clients OAuth sont publics, pas des secrets.

La police Oswald est inchangée ; son copyright et sa licence OFL sont fournis avec le fichier. Les détails d’exploitation, captures et archives privées ne sont pas exportés.

## Correctifs ciblés des dépendances

Après la sélection initiale, le lockfile de cette copie a été corrigé pour les avis npm connus. Le code métier, Next.js 16.4.6, React 19.3.1 et les plages de dépendances directes restent inchangés. Cette correction ne met pas à jour le service déployé.

| Dépendance transitive | Référence initiale | Copie corrigée |
| --- | --- | --- |
| `cross-spawn` | 7.0.6 | 7.1.2 |
| `semver`, branche 6 | 6.3.1 | 6.3.2 |
| `semver`, branche 7 | 7.8.5 | 7.8.6 |
| Famille `typescript-eslint` / `@typescript-eslint/*` | 8.67.0 | 8.76.0 |
| `minimatch` sous TypeScript ESLint | 10.2.6 | 11.0.19 |

Le passage interne de minimatch à la version 11 est déclaré par la nouvelle version compatible de TypeScript ESLint ; aucune dépendance directe n’a été forcée vers une version majeure. Le lockfile inclut aussi ses dépendances nécessaires, et npm a complété les métadonnées des dépendances déjà embarquées dans le paquet optionnel Tailwind WASM. Le paquet Tailwind lui-même n’a pas changé de version.

Les tests, le lint et le build ont été rejoués avec une installation propre et indépendante des dépendances corrigées. Les audits npm complet et hors développement n’ont remonté aucun avis connu lors de cette vérification ; cela ne certifie pas l’absence de vulnérabilités inconnues.

## Visuels et attributions

Le titulaire a confirmé être propriétaire des logos caméléon et de l’illustration composite et a demandé leur conservation pour présenter son travail. Ces ressources et leurs références sont conservées comme dans la sélection initiale. Aucune suppression de visuel ni adaptation de mise en page n’est appliquée à cette sélection finale.

Les trois icônes identifiant les agents comportent les références de leur source SVGL. Leur attribution et la notice MIT du dépôt amont sont conservées dans `application/public/images/`, sans concéder de nouveaux droits sur les marques concernées.

## Actualiser la sélection

La publication est manuelle. Après une livraison en production, choisir son commit, sélectionner le seul périmètre himjlean, consigner les adaptations, vérifier les secrets et droits, actualiser la provenance et relire le résultat avant push public. Les développements en cours ne sont pas synchronisés automatiquement.
