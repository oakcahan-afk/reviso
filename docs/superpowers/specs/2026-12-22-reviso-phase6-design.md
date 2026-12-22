# Reviso — Phase 6 : Finition, Tests Offline & Déploiement GitHub Pages

> Document de conception. Référence produit complète : [`SPEC.md`](../../../SPEC.md) (sections 1.1, 1.2, 2.1, 2.2, 5, 6).
> Ce document ne couvre **que la Phase 6** (phase finale de la V1) et s'appuie sur les Phases 1 à 5 livrées sur `main`.

## 1. Intention

Les Phases 1 à 5 ont livré l'intégralité des fonctionnalités produit de Reviso V1 (60 fichiers de tests, 403 tests verts). La Phase 6 verrouille la **qualité de production** pour un usage quotidien réel sur macOS, Windows, iOS, iPadOS et Android :
- garantir un fonctionnement **strictement 100 % hors-ligne** après le premier chargement (zéro dépendance réseau externe, précache Service Worker exhaustif mais allégé, timeout rapide sur la Bibliothèque) ;
- améliorer la **réactivité et l'ergonomie mobile iOS/Android** (découpage du bundle sous 500 Ko par chunk, unités viewport dynamiques `dvh`, méta-balises PWA iOS/Android, indicateur discret hors-ligne, `ErrorBoundary` pour éviter tout écran blanc en mode standalone, et polissage des retouches mineures issues de la Phase 5) ;
- automatiser la **vérification offline du build** (`npm run verify:offline`) et le **déploiement GitHub Pages** via GitHub Actions, accompagnés d'un `README.md` clair pour l'administrateur et les utilisateurs.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (Phase 6)**
1. **Configuration PWA, base path adaptatif & découpage de bundle (`vite.config.ts`, `index.html`, `src/router.tsx`, `src/components/layout/theme.ts`) :**
   - Base path configurable via `VITE_BASE_PATH` (défaut `/reviso/`, normalisé avec `/` initial et final ; utilisé pour `base`, `manifest.start_url` et `manifest.scope`).
   - Découpage du bundle via `build.rolldownOptions.output.codeSplitting` (chunks vendor dédiés) + chargement paresseux des 7 pages (`React.lazy` + `<Suspense>` dans `src/router.tsx`) afin qu'aucun chunk JS minifié ne dépasse **500 Ko**, tout en pré-cachant **100 % des chunks JS et CSS** dans le Service Worker.
   - Nettoyage du précache Workbox : suppression des doublons d'icônes dans `dist/sw.js`, restriction des polices pré-cachées à `.woff2` (suppression de `.woff`/`.ttf` redondants dans `globPatterns` — allège le précache de ~1 Mo tout en conservant 100 % du rendu KaTeX sur tous les navigateurs PWA modernes), ajout de `networkTimeoutSeconds: 3` sur la règle `NetworkFirst` de `/decks/*.json`.
   - Balises PWA iOS/Android dans `index.html` (`apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `apple-mobile-web-app-title`, `<meta name="theme-color">`) avec synchronisation dynamique de `theme-color` (`#ffffff` en clair, `#0a0a0a` en sombre) dès le script anti-FOUC et via `applyTheme()` dans `theme.ts`.
2. **Résilience & ergonomie mobile iOS/Android (`ErrorBoundary`, `OfflineBadge`, `dvh`, accessibilité) :**
   - `ErrorBoundary` global enveloppant `RootLayout` (avec écran de secours sobre en français, bouton **« Recharger l'application »** et lien de retour vers l'accueil `#/`), garantissant qu'aucune erreur inattendue ne bloque l'app sur un écran blanc en mode standalone.
   - Indicateur discret **« Mode hors-ligne »** (`OfflineBadge`, basé sur `navigator.onLine` + événements `online`/`offline`) monté dans `AppLayout` (affiché uniquement lorsque le navigateur est hors-ligne, rassurant l'étudiant que ses révisions locales continuent normalement).
   - Passage des conteneurs plein écran et modales aux unités viewport dynamiques (`min-h-dvh` dans `AppLayout`, `StudySession`, `ExamSessionPage`, `max-h-[90dvh]` dans `Modal`, `max-h-[calc(100dvh-8rem)]` dans `ProgramPage`), cibles tactiles confortables (`>= 44px` sur les barres de navigation et actions mobiles clés), prévention de tout débordement horizontal sur écran étroit (`375px`).
   - Polissage ciblé des petits points d'ergonomie/accessibilité hérités de la revue finale Phase 5 :
     - `ConflictResolutionModal.tsx` : `<legend>` enfant direct de `<fieldset>` ;
     - `AiJsonImportTab.tsx` : `focus-within:ring-2` sur le `<label>` d'upload `.json` ;
     - `LibraryTab.tsx` : affichage de `loadError` même lors d'un rafraîchissement manuel échoué quand un catalogue précédent est déjà chargé, attente de `installedDecks !== undefined` avant d'afficher les boutons d'action (évite le flash *Installer* sur 1 frame), et suppression de l'aller-retour `JSON.stringify` via un helper direct `normalizeDeckPackage(pkg)` dans `deckSchema.ts` ;
     - `BackupStorageCard.tsx` : désactivation de l'input de restauration pendant `exporting || restoring` avec style désactivé cohérent ;
     - `TagManagerCard.tsx` : affichage de l'erreur de renommage inline directement sous le formulaire de la ligne active.
3. **Vérification automatisée stricte du build 100 % hors-ligne (`scripts/verify-offline-build.mjs` + `npm run verify:offline`) :**
   - Script Node ESM natif (zéro nouvelle dépendance npm) exécuté après `npm run build` sur `dist/` vérifiant :
     1. Présence des fichiers critiques (`dist/index.html`, `dist/manifest.webmanifest`, `dist/sw.js`, `dist/decks/manifest.json`, `dist/decks/chimie-organique-bases.json`, toutes les icônes PWA).
     2. Zéro référence externe `http://` ou `https://` dans `dist/index.html`, `dist/manifest.webmanifest` et les bundles `dist/assets/*.js` / `*.css` (en autorisant explicitement les namespaces XML/SVG standard tels que `http://www.w3.org/2000/svg` et `http://www.w3.org/1999/xhtml`, ainsi que les chaînes de commentaires/licences ou exemples non exécutés s'il y en a — aucun appel réseau ni `<link>`/`<script>`/`url()` externe).
     3. Couverture complète du précache dans `dist/sw.js` : `index.html`, `manifest.webmanifest`, 100 % des fichiers `dist/assets/*.js` et `dist/assets/*.css`, 100 % des polices `dist/assets/KaTeX_*.woff2`, icônes PWA sans doublons, et présence de la règle `reviso-decks-cache` (`NetworkFirst`).
     4. Cohérence du `manifest.webmanifest` (`start_url`, `scope`, `display: "standalone"`, `lang: "fr"`, existence sur disque de chaque icône déclarée) et validité JSON + structure minimale de `dist/decks/manifest.json` et de chaque paquet officiel référencé (`cardCount` exact, zéro donnée personnelle).
     5. Taille maximale des chunks JS dans `dist/assets/*.js` strictement `< 500 * 1024` octets (500 Ko).
     6. Absence de `sangsue` dans les chaînes visibles (hors exclusion défensive connue) et présence de `404.html` ou routage hash compatible GitHub Pages.
4. **Workflows GitHub Actions & Documentation (`README.md`) :**
   - `.github/workflows/ci.yml` : déclenché sur `pull_request` et `push` sur `main` ; exécute `npm ci`, `npm run lint`, `npx vitest run --maxWorkers=1`, `npm run build` et `npm run verify:offline`.
   - `.github/workflows/deploy-pages.yml` : déclenché sur `push` sur `main` et `workflow_dispatch` ; utilise les actions officielles `actions/configure-pages`, `actions/upload-pages-artifact` et `actions/deploy-pages` (`permissions: contents: read, pages: write, id-token: write`), calcule `VITE_BASE_PATH` automatiquement via `${{ vars.PAGES_BASE_PATH || format('/{0}/', github.event.repository.name) }}`, exécute lint + tests + build + `verify:offline`, puis publie `dist/`.
   - `README.md` (en français, concis) : présentation de Reviso V1, lancement local / scripts (`dev`, `test`, `lint`, `build`, `verify:offline`), déploiement GitHub Pages (activation *GitHub Actions* dans Settings › Pages + surcharge optionnelle `PAGES_BASE_PATH` pour domaine personnalisé), guide administrateur pour publier ou mettre à jour un paquet officiel dans `public/decks/`, et guide d'installation PWA sur iOS/Android/Desktop.
5. `npx vitest run --maxWorkers=1`, `npm run lint` (0 warning, 0 error), `npm run build` (0 avertissement chunk > 500 Ko) et `npm run verify:offline` passent sans erreur.

**Non-objectifs**
- Aucune nouvelle fonctionnalité métier V2 (pas de backend, pas de synchronisation cloud, pas de comptes, pas de mode Oral).
- Pas d'ajout de suite E2E Playwright/Cypress en CI (non retenu par le propriétaire).

**Anti-objectifs**
- **Zéro nouvelle dépendance npm** (`package.json` ne modifie que la section `scripts` pour ajouter `"verify:offline"` ; aucune modification de `dependencies` / `devDependencies`).
- **Zéro migration de schéma Dexie v1** (`src/db/database.ts` strictement inchangé).
- Zéro CDN externe, zéro bouton d'administration, zéro `dangerouslySetInnerHTML` hors `MathText.tsx` et `ClozeView.tsx`, terminologie exclusive **`Points faibles`**.

## 3. Contraintes

- Stack figée : Vite 8 (`rolldown`), React 19, TypeScript, Tailwind CSS v4, `vite-plugin-pwa@2.0.0`, Vitest 5, Oxlint.
- Routage `createHashRouter` (`#/programme`, `#/session`, `#/examen`, etc.) : 100 % compatible GitHub Pages sur n'importe quel sous-chemin sans réécriture serveur.
- `vite.config.ts` doit normaliser `VITE_BASE_PATH` (ex. `""` → `/reviso/`, `"reviso"` → `/reviso/`, `"/"` → `/`, `"/mon-depot"` → `/mon-depot/`). En mode `test` (Vitest), `import.meta.env.BASE_URL` reste cohérent.
- `ErrorBoundary` doit fonctionner sans dépendre d'un contexte React qui pourrait lui-même avoir levé une erreur (composant classe React minimal dans `src/components/common/ErrorBoundary.tsx`).
- Tous les tests existants (60 fichiers, 403 tests) doivent rester 100 % verts après l'introduction du lazy loading des routes et des améliorations UI.

## 4. Approches considérées

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Durcissement PWA & mobile complet + Audit offline automatisé sur `dist/` + CI/CD GitHub Pages (retenue)** | Passe sous 500 Ko par chunk, allège le précache (~1 Mo), ajoute `ErrorBoundary`, `OfflineBadge`, `dvh`, audit automatisé `verify:offline`, CI + Pages adaptatif et `README.md`, avec **0 nouvelle dépendance npm** | L'audit offline vérifie statiquement `dist/` + tests jsdom plutôt qu'un Chromium headless en CI |
| B. Minimale (CI/CD + méta PWA uniquement) | Plus rapide à livrer | Conserve un chunk monolithique de 1,43 Mo, un précache alourdi, `100vh` sur iOS et aucun filet de sécurité en standalone |
| C. Approche A + Playwright E2E headless en CI | Simule un vrai mode avion navigateur en CI | Ajoute `@playwright/test` + ~150 Mo de binaire Chromium en CI, contraire à l'objectif de légèreté et zéro dépendance lourde |

**Choix du propriétaire : Approche A** (avec **Option A** pour `VITE_BASE_PATH` adaptatif sur GitHub Pages).

## 5. Conception détaillée

### 5.1 Base path adaptatif, Bundle Splitting & Workbox (`vite.config.ts`, `index.html`, `src/router.tsx`)

- **Normalisation de `VITE_BASE_PATH` :**
  - Helper pur (ex. `normalizeBasePath(raw?: string): string` dans `src/lib/basePath.ts` ou directement dans `vite.config.ts` + testé) :
    - `undefined` ou vide → `'/reviso/'`
    - `'/'` → `'/'`
    - `'reviso'` ou `'/reviso'` ou `'/reviso/'` → `'/reviso/'`
  - Utilisé pour `base`, `manifest.start_url`, `manifest.scope`.
- **Découpage de bundle (Vite 8 / Rolldown) :**
  - Dans `src/router.tsx` : chargement paresseux via `React.lazy()` pour les 7 pages (`DashboardPage`, `ProgramPage`, `TrainingPage`, `CreateSharePage`, `ToolsPage`, `StudySessionPage`, `ExamSessionPage`) enveloppées dans un `<Suspense fallback={<PageLoadingFallback />}>` sobre (texte discret `Chargement…`, zéro clignotement bruyant). `RootLayout` et `AppLayout` (`Sidebar`, `BottomBar`) restent synchrones afin que la coquille de navigation s'affiche immédiatement et que tous les tests existants restent compatibles.
  - Dans `vite.config.ts` : `build.rolldownOptions.output.codeSplitting` avec groupes stables :
    - `vendor-react`: `react`, `react-dom`, `react-router`
    - `vendor-katex`: `katex` (inclut `mhchem`)
    - `vendor-dexie`: `dexie`, `dexie-react-hooks`
    - `vendor-import`: `zod`, `papaparse`
    - `vendor-ui`: `lucide-react`, `@dnd-kit/*`, `ts-fsrs`
  - Objectif mesurable : **chaque fichier `dist/assets/*.js` < 500 Ko** (zéro avertissement Vite au build).
- **Optimisation Workbox (`vite.config.ts`) :**
  - `includeAssets: ['icons/apple-touch-icon-180x180.png', 'icons/favicon.ico', 'icons/icon.svg']` (ne plus re-déclarer `icons/*.png` déjà couverts par `manifest.icons`, ce qui supprime les entrées dupliquées dans `dist/sw.js`).
  - `workbox.globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}']` : pré-cache 100 % des chunks JS/CSS, HTML, images/icônes et polices KaTeX `.woff2` (abandon des `.ttf`/`.woff` hérités). Note : `katex.min.css` déclare `@font-face` avec `woff2` en premier ; pour éviter que Vite n'émette ou ne laisse des polices orphelines non pré-cachées qui nuiraient à la cohérence, on laisse Vite émettre les assets CSS mais `verify:offline` vérifie que **100 % des `.woff2`** sont pré-cachés (tous les navigateurs supportant Service Worker supportent WOFF2 depuis iOS 12 / Android Chrome 36).
  - `workbox.globIgnores: ['**/decks/**']` pour confirmer que `/decks/*.json` reste exclusivement géré par `runtimeCaching` `NetworkFirst` (`cacheName: 'reviso-decks-cache'`, `networkTimeoutSeconds: 3`), permettant aux mises à jour de paquets officiels d'apparaître immédiatement dès qu'Internet revient tout en répondant vite (< 3 s) sur réseau dégradé ou hors-ligne.
- **`index.html` & `theme.ts` :**
  - Ajouter dans `<head>` :
    - `<meta name="theme-color" content="#ffffff" />` (mis à jour immédiatement en `#0a0a0a` par le script inline anti-FOUC si `isDark`, puis à chaque changement par `applyTheme(resolved)` dans `src/components/layout/theme.ts`).
    - `<meta name="apple-mobile-web-app-capable" content="yes" />`
    - `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`
    - `<meta name="apple-mobile-web-app-title" content="Reviso" />`
    - `<meta name="mobile-web-app-capable" content="yes" />`
  - Mise à jour de `src/components/layout/theme.test.ts` pour vérifier la mise à jour de `<meta name="theme-color">`.

### 5.2 Résilience PWA & Ergonomie Mobile iOS/Android

- **`src/components/common/ErrorBoundary.tsx` :**
  - Composant classe React (`getDerivedStateFromError` + `componentDidCatch`) monté dans `RootLayout.tsx` autour de `<Outlet />` (et/ou dans `main.tsx`).
  - Affiche une carte sobre centrée (clair/sombre) : titre *« Une erreur inattendue est survenue »*, message rassurant précisant que les données locales IndexedDB sont intactes, bouton principal **« Recharger l'application »** (`window.location.reload()`), et bouton secondaire **« Retour à l'accueil »** (réinitialise l'état d'erreur et redirige vers `#/`).
- **`src/components/layout/OfflineBadge.tsx` :**
  - Hook/composant léger écoutant `window` `online`/`offline` (état initial `typeof navigator !== 'undefined' ? !navigator.onLine : false`).
  - Quand hors-ligne, affiche dans `AppLayout` un bandeau discret (icône `WifiOff`, texte *« Mode hors-ligne — vos révisions et modifications restent enregistrées sur cet appareil. »*, `role="status"`). Invisible quand en ligne.
- **Ergonomie mobile iOS/Android & `dvh` :**
  - Remplacer `min-h-screen` par `min-h-dvh` dans `AppLayout.tsx`, `StudySession.tsx`, `ExamSessionPage.tsx`.
  - Remplacer `max-h-[90vh]` / `100vh` par `max-h-[90dvh]` / `100dvh` dans `Modal.tsx` et `ProgramPage.tsx`.
  - Vérifier que les onglets horizontaux (`CreateSharePage`, `ToolsPage`, `TrainingPage`) et barres d'actions (`StudySession`, `ExamSessionPage`, `BottomBar`) ont des zones tactiles confortables (`min-h-[44px]` sur mobile pour les actions primaires) et ne provoquent aucun débordement horizontal sur `375px`.
- **Polissage ciblé Phase 5 (issues mineures de la revue finale) :**
  - `src/components/importExport/ConflictResolutionModal.tsx` : déplacer `<legend>` en enfant direct de `<fieldset>` pour l'accessibilité lecteurs d'écran.
  - `src/components/importExport/AiJsonImportTab.tsx` : ajouter `focus-within:ring-2 focus-within:ring-neutral-400` sur le `<label>` entourant l'input fichier `sr-only`.
  - `src/engine/deckSchema.ts` & `src/components/importExport/LibraryTab.tsx` : exporter `normalizeDeckPackage(pkg: RevisoDeckPackage): { ok: true; bundle: NormalizedImportBundle } | { ok: false; errors: string[] }` afin d'éviter `JSON.stringify(pkg)` + `parseDeckOrAiJson` ; afficher `loadError` dans `LibraryTab` même quand `loaded` existe déjà (échec de rafraîchissement manuel) ; attendre `installedDecks !== undefined` avant de rendre les boutons d'action (pas de flash 1 frame).
  - `src/components/tools/BackupStorageCard.tsx` : désactiver l'input fichier de restauration quand `exporting || restoring` avec style `opacity-50 pointer-events-none`.
  - `src/components/tools/TagManagerCard.tsx` : afficher l'erreur de validation de renommage juste sous le formulaire inline de la ligne en cours d'édition.

### 5.3 Script d'audit 100 % Hors-Ligne (`scripts/verify-offline-build.mjs`)

- Exécuté via `npm run verify:offline` (ajout dans `package.json` `scripts`, zéro dépendance externe — uniquement `node:fs`, `node:path`, `node:url`).
- Lit `VITE_BASE_PATH` (même normalisation que `vite.config.ts`) et inspecte `dist/` :
  1. **Fichiers critiques :** `index.html`, `manifest.webmanifest`, `sw.js`, `decks/manifest.json`.
  2. **Zéro URL externe exécutable / ressource distante :** scanne `dist/index.html`, `dist/manifest.webmanifest` et `dist/assets/*.{js,css}` ; échoue sur toute balise `<script src="http...">`, `<link href="http...">`, CSS `url(http...)`, ou URL réseau `https?://` en dehors d'une liste blanche stricte de namespaces XML/SVG standards (`http://www.w3.org/2000/svg`, `http://www.w3.org/1999/xhtml`, `http://www.w3.org/1998/Math/MathML`, `http://www.w3.org/1999/xlink`) et commentaires de licence/spécification tiers (ex. KaTeX/Zod/Dexie) — avec vérification dédiée que `index.html` et `manifest.webmanifest` ne contiennent **aucune** URL `http(s)://`.
  3. **Couverture précache Service Worker (`dist/sw.js`) :** extrait toutes les URLs passées à `precacheAndRoute([...])`, vérifie :
     - aucune entrée dupliquée ;
     - présence de `index.html`, `manifest.webmanifest`, 100 % des `assets/*.js`, 100 % des `assets/*.css`, 100 % des `assets/KaTeX_*.woff2`, et chaque icône du manifeste ;
     - présence de la règle runtime `reviso-decks-cache` (`NetworkFirst`).
  4. **Taille des chunks :** chaque `dist/assets/*.js` < 512 000 octets (500 Ko).
  5. **Manifeste PWA & Bibliothèque officielle :** valide `dist/manifest.webmanifest` (`start_url === base`, `scope === base`, `display === 'standalone'`, `lang === 'fr'`, présence physique de toutes les icônes) et valide `dist/decks/manifest.json` + chaque paquet JSON référencé (`kind === 'reviso-deck'`, `schemaVersion === 1`, `cards.length === entry.cardCount`, zéro champ `cardProgress`/`locallyModified`/`manualMastery`/`offAnkiTasks`, zéro tag `Points faibles`/`sangsue`).
- Retourne le code de sortie `0` avec résumé clair en cas de succès, ou `1` avec la liste précise des anomalies en cas d'échec.
- Couvert par un test dédié (`src/lib/offlineAudit.test.ts` ou test unitaire des vérificateurs purs exportés par `scripts/verify-offline-build.mjs`).

### 5.4 Workflows GitHub Actions & `README.md`

- **`.github/workflows/ci.yml` :**
  - Déclencheurs : `push` sur `main`, `pull_request` vers `main`.
  - Node 22 LTS (`actions/setup-node@v4` avec `cache: 'npm'`), `npm ci`, `npm run lint`, `npx vitest run --maxWorkers=1`, `npm run build`, `npm run verify:offline`.
- **`.github/workflows/deploy-pages.yml` :**
  - Déclencheurs : `push` sur `main` et `workflow_dispatch`.
  - `permissions: { contents: read, pages: write, id-token: write }`, `concurrency: { group: 'pages', cancel-in-progress: false }`.
  - Job `build` :
    - calcule `VITE_BASE_PATH` : si `vars.PAGES_BASE_PATH` est défini (ex. `/` pour un domaine personnalisé), utilise cette valeur ; sinon utilise `/${{ github.event.repository.name }}/` ;
    - exécute `npm ci`, `npm run lint`, `npx vitest run --maxWorkers=1`, `npm run build`, `npm run verify:offline` ;
    - copie `dist/` via `actions/upload-pages-artifact@v3` (en vérifiant que `.nojekyll` est créé dans `dist/` pour éviter tout traitement Jekyll de GitHub Pages).
  - Job `deploy` (`needs: build`, `environment: { name: github-pages, url: ${{ steps.deployment.outputs.page_url }} }`) : `actions/deploy-pages@v4`.
- **`README.md` :**
  - Présentation sobre en français (principes hors-ligne, 0 €, sans compte ni backend, 5 onglets + 6 formats de cartes).
  - Démarrage local & scripts (`npm install`, `npm run dev`, `npx vitest run --maxWorkers=1`, `npm run lint`, `npm run build`, `npm run verify:offline`).
  - Déploiement GitHub Pages (activer *Settings › Pages › Source: GitHub Actions*, gestion automatique du sous-chemin `/<nom-du-depot>/`, variable optionnelle `PAGES_BASE_PATH=/` pour domaine personnalisé).
  - Guide administrateur : comment ajouter ou mettre à jour un paquet officiel dans `public/decks/` (UUIDs stables, incrément de `version` dans `manifest.json`, zéro donnée personnelle).
  - Installation PWA (iOS Safari, Android Chrome, Desktop Chrome/Edge).

## 6. Ce qui est laissé au constructeur

- Choix exact de la répartition des modules dans les groupes `codeSplitting` de Rolldown tant que chaque chunk JS reste strictement `< 500 Ko` et 100 % pré-caché dans `dist/sw.js`.
- Détails visuels fins d'`ErrorBoundary`, `OfflineBadge` et du fallback `<Suspense>` (cohérents avec le thème sobre Notion / Apple Notes clair & sombre).
- Découpage des tâches et couverture de tests unitaires/intégration pour `ErrorBoundary`, `OfflineBadge`, `normalizeBasePath`, `theme-color`, `verify-offline-build.mjs`, et les retouches Phase 5.
