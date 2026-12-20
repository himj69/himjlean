# Vérifications de la préparation

La sélection associée à la référence de `provenance.md` a passé 59 tests unitaires, le lint et un build Next.js Webpack incluant la vérification TypeScript, sans identifiants de service. Les manifestes Claude Code sont valides et les chemins des deux marketplaces ont été vérifiés.

Ces vérifications ne remplacent pas une recette OAuth connectée, un audit complet des fonctions SQL ou une validation d’installation depuis une future adresse GitHub. L’hébergement d’une instance personnelle n’est pas un engagement de cette publication.

Les dépendances transitives corrigées sont décrites dans `provenance.md` ; la copie diffère du lockfile de production. Une installation propre avec les scripts de dépendances désactivés a permis de rejouer les 59 tests, le lint et le build. Les deux audits npm (complet et hors développement) ont retourné zéro avis connu lors du contrôle de cette préparation. Les avis npm évoluent ; consultez les avis actuels et `SECURITY.md` avant d’exécuter ou redistribuer le code. Un contrôle de secrets automatisé sans détection ne garantit pas l’absence de secrets ou de vulnérabilités.
