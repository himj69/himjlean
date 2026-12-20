# Provenance des sources

## Références

- Application : commit de production `b36e9397a8da7567e2deb4e9d51727b28728a222` (V2), sans import de l’historique du dépôt privé.
- Plugin : historique public conservé ; base de préparation `47caaba1b9fc04d3a19ef135855a91ee8fb4ec53`, version 0.3.0.
- Le [manifeste](source-manifest.json) donne la correspondance et les empreintes SHA-256 des fichiers sélectionnés. Les fichiers de licence et les nouveaux documents s’y ajoutent.

## Adaptations de l’export

Les sources sont regroupées dans `application/`. Six fichiers issus de la production ont été adaptés :

- `src/lib/himjlean/install-config.ts` importe les exemples Dev depuis leur emplacement existant à la racine du dépôt ;
- le test du plugin suit aussi ce nouvel emplacement ;
- `package.json` ne garde que les commandes correspondant aux sources conservées, sans scripts de base distante ou de diagnostic privé ; les versions verrouillées ne sont pas modifiées ;
- `.env.example` est limité aux noms de variables himjlean et ne contient aucune valeur ;
- `src/lib/site.ts` conserve l’origine du service mais retire les chemins des pages de conseil exclues ;
- le layout racine porte les métadonnées de présentation himjlean au lieu du texte de conseil.

Les références de dépôt des guides et du suivi des mises à jour sont préparées pour le nom `himj69/himjlean`. Les fichiers d’installation continuent de viser `https://www.himjconception.com/mcp` ; ni le domaine ni les clients OAuth du service existant ne sont changés. Ces identifiants de clients OAuth sont publics, pas des secrets.

La police Oswald est inchangée ; son copyright et sa licence OFL sont fournis avec le fichier. Les détails d’exploitation, captures et archives privées ne sont pas exportés.

## Actualiser la sélection

La publication est manuelle. Après une livraison en production, choisir son commit, sélectionner le seul périmètre himjlean, consigner les adaptations, vérifier les secrets et droits, actualiser la provenance et relire le résultat avant push public. Les développements en cours ne sont pas synchronisés automatiquement.
