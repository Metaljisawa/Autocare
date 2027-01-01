# AutoCare

Application de bureau Electron, TypeScript et React, avec SQLite (`node:sqlite`). Un seul utilisateur, Windows 11, hors ligne.

## Commandes

- `npm run demarrer` : construit et lance. Données dans `%APPDATA%\AutoCare-dev`, jamais les vraies.
- `npm run types` : vérification TypeScript.
- `npm test` : tests des calculs et de la base, sans Electron.
- `npm run construire && npm run test:demarrage` : lance la vraie application (sous Linux, préfixer par `xvfb-run -a`). Captures dans `captures/`.
- `npm run installateur` : fabrique le `.exe` ; à lancer sous Windows.
- `AUTOCARE_DONNEES` impose le dossier de données, `AUTOCARE_EXE` teste une application installée, `AUTOCARE_EXCEL` un vrai classeur.

Le workflow `windows.yml` teste, installe et démarre l'application sous Windows à chaque push. Sur `main`, une nouvelle version dans `package.json` publie son installateur dans les « Releases ».

## Architecture

- `src/domaine/` : calculs purs (dates, montants, kilométrage, échéances, énergie, projections). `projection.ts` sert aussi au budget, à la provision et au comparatif. Aucun accès à la base ni à Electron.
- `src/donnees/` : SQLite, migrations, données initiales, import Excel, saisie (`ecriture.ts`, seule validation qui fait foi), pièces jointes, sauvegarde. Aucun accès à Electron.
- `src/principal/` : processus principal et preload. Seul endroit qui utilise Electron. `carnet.ts` produit le HTML du PDF, sans Electron.
- `src/interface/` : React. Passe toujours par `window.autocare`, typé dans `src/partage/api.ts`. Toute saisie s'ouvre par une `Demande` (`commun.tsx`) dans le panneau de `Formulaires.tsx`.

## Conventions

- Code, interface et commits en français.
- Montants en centimes entiers. Dates civiles en `AAAA-MM-JJ`, sans objet `Date` hors de `dates.ts`.
- Une migration publiée ne se modifie jamais : en ajouter une à la fin de `migrations.ts`. `semence.ts` ne s'exécute que sur une base vide ; une donnée initiale ajoutée plus tard doit donc aussi passer par une migration.
- Statuts, échéances, projections et kilométrages estimés sont calculés, jamais stockés.
- Tout montant projeté porte son origine : saisi, moyenne de l'historique ou hypothèse par défaut (`energie.ts`, avec sa source). Un coût inconnu s'affiche « à saisir », jamais estimé au hasard.
- Ne jamais inventer un intervalle constructeur : laisser vide, « à confirmer ».
- Ne jamais afficher « à jour » quand l'historique est inconnu. `historique_complet` distingue « jamais réalisé » de « inconnu ».
- Le thème sombre est celui par défaut. Toute couleur est une variable `light-dark()` de `style.css`, et un statut est toujours écrit en toutes lettres.
- Les points kilométriques viennent des relevés, des interventions et des pleins (`pointsKm`) : ne pas recopier un kilométrage d'une table à l'autre.
- Les pneus se suivent par paire (`pneus.ts`) : l'essieu actuel, la dépose et la durée de vie se calculent à partir des poses, des permutations et des mesures.
- Un kilométrage estimé est toujours visuellement distinct d'un relevé.
- Aucune requête réseau : `main.ts` les bloque.
- Aucune donnée personnelle dans le dépôt : ni base, ni Excel, ni facture. Les tests utilisent des classeurs fictifs.
- Imports avec l'extension `.ts`, et TypeScript effaçable seulement (pas d'`enum`) : Node exécute les tests sans compilation.
