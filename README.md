# Reviso

Application Web Progressive (PWA) de révisions universitaires scientifiques (chimie, médecine, sciences), **100 % hors-ligne**, **0 €**, **sans compte** et **sans serveur backend**. Toutes les données (cartes, progression, fiches, historique et réglages) sont stockées localement sur l'appareil dans IndexedDB (`Dexie`).

## Présentation de Reviso V1

- **5 onglets principaux** :
  - **Accueil** (`#/`) : file du jour, objectif quotidien, rappels intelligents (retards, `Points faibles`, sauvegarde) et lancement direct d'une session.
  - **Programme** (`#/programme`) : arborescence *Année → Semestre → Matière → Chapitre → Sous-chapitre*, suivi hybride (maîtrise manuelle `0–4`, notes et tâches hors-Anki, activation *Vu en cours*) et fiches de cours Markdown.
  - **Entraînement** (`#/entrainement`) : session de révision libre filtrée, mode **Examen / Annales** chronométré (sans modifier la planification FSRS) et session ciblée **Points faibles**.
  - **Créer & Partager** (`#/creer`) : création de cartes et fiches, **Bibliothèque** de paquets officiels locaux, import JSON (IA ou paquet Reviso) / CSV et export de paquets `.json`.
  - **Outils** (`#/outils`) : carnet d'erreurs & questions ouvertes, chronomètre / Pomodoro, gestionnaire de tags et **sauvegarde / restauration complète** (`.reviso-backup.json`).
- **6 formats de cartes scientifiques** :
  1. **Flashcard** (recto / verso avec images et indices)
  2. **Texte à trous** (*Cloze* `{{mot}}` ou `{{c1::mot}}`)
  3. **QCM** (choix multiples avec notation stricte ou proportionnelle)
  4. **QCS** (choix simple)
  5. **Occlusion d'image** (zones masquées révélées une à une ou toutes ensemble)
  6. **Résolution guidée** (étapes progressives avant la solution finale)
- **Rendu scientifique hors-ligne** : formules LaTeX (`$...$`, `$$...$$`) et chimie (`\ce{...}`) embarquées via KaTeX + `mhchem` (aucun CDN externe).
- **Planification FSRS** : algorithme `ts-fsrs` local avec boutons *À revoir*, *Difficile*, *Bien*, *Facile*.

## Démarrage local et scripts

Prérequis : **Node.js 22 LTS** et **npm**.

```bash
npm install
npm run dev
```

Commandes disponibles :

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Démarre le serveur de développement Vite |
| `npx vitest run --maxWorkers=1` | Exécute la suite complète de tests Vitest |
| `npm run lint` | Vérifie le code avec Oxlint (0 erreur, 0 avertissement) |
| `npm run build` | Compile TypeScript (`tsc -b`) et génère le bundle de production + Service Worker dans `dist/` |
| `npm run verify:offline` | Audite `dist/` pour garantir 0 dépendance réseau externe, précache SW complet, chunks JS `< 500 Ko` et validité des paquets officiels |

## Déploiement sur GitHub Pages

Le dépôt inclut un workflow automatisé dans [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) (déclenché sur chaque `push` vers `main` ou manuellement via *Actions › Run workflow*).

1. Dans GitHub, ouvrir **Settings › Pages**.
2. Sous **Build and deployment › Source**, choisir **GitHub Actions**.
3. Le workflow calcule automatiquement `VITE_BASE_PATH` sous la forme `/<nom-du-depot>/` pour que Vite, le manifeste PWA (`start_url`, `scope`) et le Service Worker fonctionnent sans configuration supplémentaire sur `https://<utilisateur>.github.io/<nom-du-depot>/`.
4. **Domaine personnalisé (optionnel)** : si le site est servi à la racine (`/`), créer la variable de dépôt `PAGES_BASE_PATH` avec la valeur `/` dans **Settings › Secrets and variables › Actions › Variables**.

L'intégration continue ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) exécute `npm ci`, `npm run lint`, `npx vitest run --maxWorkers=1`, `npm run build` et `npm run verify:offline` sur chaque `push` et `pull_request` vers `main`.

## Guide administrateur : paquets officiels (`public/decks/`)

Les paquets officiels sont des fichiers statiques servis depuis `public/decks/` (sans serveur dédié) et mis en cache en mode `NetworkFirst` (délai réseau `3 s`) par le Service Worker :

- `public/decks/manifest.json` : catalogue affiché dans l'onglet **Bibliothèque**.
- `public/decks/<slug>.json` : contenu du paquet (`kind: "reviso-deck"`, `schemaVersion: 1`).

Règles strictes pour publier ou mettre à jour un paquet officiel :

1. **UUIDs v4 stables** : conserver exactement les mêmes `id` (UUID v4) pour chaque nœud de `hierarchyNodes` et chaque carte de `cards` d'une version à l'autre. Reviso s'appuie sur ces UUIDs pour fusionner les nouveautés sans écraser la progression FSRS ni les cartes modifiées localement par l'étudiant.
2. **Incrémenter `version`** : incrémenter `version` dans `public/decks/manifest.json` (et `meta.version` dans `<slug>.json`, par exemple `"1.0"` → `"1.1"`) pour déclencher automatiquement le badge **« Mise à jour dispo »** dans la Bibliothèque. Mettre également à jour `cardCount` pour qu'il corresponde exactement à `cards.length`.
3. **Zéro donnée personnelle ni champ interne** : ne jamais inclure `cardProgress`, `locallyModified`, `isOfficial`, `sourceDeckId`, `manualMastery`, `offAnkiTasks`, ni le tag réservé `Points faibles`.
4. **Vérification locale obligatoire** avant commit :
   ```bash
   npm run build && npm run verify:offline
   ```

## Installation PWA et sauvegardes locales

### Installer Reviso sur vos appareils

Après un premier chargement en ligne (pour pré-cacher les fichiers de l'application), Reviso s'utilise sans connexion :

- **iPhone / iPad (Safari)** : ouvrir l'URL dans Safari, toucher **Partager** puis **« Sur l'écran d'accueil »**. Installer l'application protège davantage le stockage local iOS contre l'effacement automatique après inactivité.
- **Android (Chrome)** : ouvrir le menu `⋮` puis **« Installer l'application »** (ou **« Ajouter à l'écran d'accueil »**).
- **Ordinateur (Chrome / Edge)** : cliquer sur l'icône d'installation dans la barre d'adresse.

### Bonnes pratiques de sauvegarde (`.reviso-backup.json`)

Vos données restent exclusivement sur votre appareil. Si vous changez d'appareil, réinitialisez le navigateur ou videz ses données de site, seules vos sauvegardes exportées permettent une restauration :

- Exportez régulièrement une sauvegarde complète depuis **Outils › Sauvegarde & Stockage** (fichier `.reviso-backup.json` contenant l'ensemble de vos cartes, médias, progressions FSRS, fiches, carnet et réglages).
- Reviso affiche un rappel automatique sur l'Accueil dès **100 cartes créées** depuis la dernière sauvegarde ou après **7 jours** sans sauvegarde.
- Conservez votre fichier `.reviso-backup.json` sur iCloud Drive, Google Drive ou une clé USB pour pouvoir le restaurer à tout moment.
