# Reviso Phase 6 — Finition, Tests Offline & Déploiement GitHub Pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Livrer la finition production de Reviso V1 : base path adaptatif (`VITE_BASE_PATH`), découpage du bundle < 500 Ko et précache Workbox allégé sans doublons, résilience PWA (`ErrorBoundary`, `OfflineBadge`, balises iOS/Android & `theme-color`, unités `dvh`), polissage accessibilité/UX Phase 5, audit automatisé 100 % hors-ligne (`npm run verify:offline`), workflows GitHub Actions (CI + GitHub Pages) et `README.md`.

**Architecture:** Zéro nouvelle dépendance npm et zéro migration de schéma Dexie v1. `vite.config.ts` normalise `VITE_BASE_PATH` (défaut `/reviso/`), découpe les chunks vendor via `rolldownOptions.output.codeSplitting`, combine cela au chargement paresseux des 7 pages (`React.lazy` + `Suspense`), allège le précache Workbox aux polices `.woff2` sans doublons d'icônes, et pose un timeout de 3 s sur `NetworkFirst` (`/decks/*.json`). Un script Node natif (`scripts/verify-offline-build.mjs`) vérifie automatiquement le dossier `dist/` en local et en CI avant publication GitHub Pages.

**Tech Stack:** Stack Phases 1–5 inchangée (Vite 8 / Rolldown, React 19, TypeScript, Tailwind CSS v4, Dexie 4, `vite-plugin-pwa@2.0.0`, `react-router` 8, Vitest 5 + jsdom + Testing Library + `fake-indexeddb`, Oxlint, Node 22 ESM natif). Aucune nouvelle dépendance npm.

**Spec:** [`docs/superpowers/specs/2026-12-22-reviso-phase6-design.md`](../specs/2026-12-22-reviso-phase6-design.md) et [`SPEC.md`](../../../SPEC.md) (§1.1, §1.2, §2.1, §2.2, §5, §6).

## Global Constraints

- Zéro nouvelle dépendance npm (`package.json` : seul ajout autorisé = `"verify:offline"` dans `scripts` ; `dependencies`, `devDependencies` et `package-lock.json` inchangés).
- Schéma Dexie v1 strictement inchangé (`src/db/database.ts`, 10 tables) ; ne jamais requêter de champs booléens via `.where()`.
- Aucun backend, aucun compte utilisateur, aucun bouton d'administration, aucun CDN externe.
- `dangerouslySetInnerHTML` strictement limité à `MathText.tsx` et `ClozeView.tsx`.
- Terminologie unique **`Points faibles`** dans l'UI, la doc et les messages ; « sangsue » autorisé uniquement dans la liste d'exclusion interne et les tests négatifs.
- Tous les fichiers `dist/assets/*.js` doivent rester strictement `< 500 Ko` (512 000 octets) et 100 % pré-cachés dans `dist/sw.js`.
- `npx vitest run --maxWorkers=1`, `npm run lint` (0 warning, 0 error), `npm run build` (0 avertissement chunk > 500 Ko) et `npm run verify:offline` passent sans erreur à la fin de la Phase 6.

## Review Focus

1. **Sous-chemin GitHub Pages arbitraire (`VITE_BASE_PATH`)** → `VITE_BASE_PATH=/mon-reviso` (sans slash final), `VITE_BASE_PATH=reviso` ou `VITE_BASE_PATH=/` doit normaliser proprement `base`, `manifest.start_url`, `manifest.scope` et passer `verify:offline` sans casser `index.html` ni `/decks/`. Testé en Task 1 et Task 4.
2. **Précache complet des chunks lazy hors-ligne sans doublons d'icônes** → avec `React.lazy()` + `codeSplitting`, chaque chunk JS/CSS émis dans `dist/assets/` et chaque police `KaTeX_*.woff2` doit figurer dans `dist/sw.js` (`precacheAndRoute`) sans aucune entrée dupliquée, afin qu'un changement d'onglet en mode avion ne lève jamais `ChunkLoadError`. Testé en Task 1 et Task 4.
3. **Récupération propre depuis une erreur runtime en mode PWA standalone** → si une page ou un sous-composant lève une exception inattendue, `ErrorBoundary` affiche l'écran de secours (données locales intactes) et *Retour à l'accueil* réinitialise l'état d'erreur sans boucle infinie. Testé en Task 2.
4. **Détection fiable d'une fuite réseau ou de paquet corrompu dans `verify-offline-build.mjs`** → `verifyOfflineDist` doit rejeter un `dist/` contenant un CDN externe dans `index.html`/CSS, un chunk > 500 Ko, un chunk JS absent de `sw.js`, une entrée dupliquée dans `sw.js`, ou un paquet `decks/*.json` avec `cardCount` incohérent ou champ privé (`cardProgress`, `locallyModified`, `Points faibles`). Testé en Task 4.
5. **Rafraîchissement manuel échoué & flash 1 frame dans `LibraryTab`** → un échec de rafraîchissement alors qu'un manifeste précédent est déjà affiché doit montrer l'alerte d'erreur au lieu de rester silencieux, et aucun bouton *Installer* ne doit clignoter avant la résolution initiale de `installedDecks`. Testé en Task 3.

---

## File Structure

```
src/lib/basePath.ts                                    # normalizeBasePath(raw?: string): string
src/lib/basePath.test.ts                               # tests unitaires normalisation base path
vite.config.ts                                         # (modifié) VITE_BASE_PATH, rolldown codeSplitting, Workbox .woff2 + sans doublons + timeout 3s
index.html                                             # (modifié) balises PWA iOS/Android + theme-color synchronisé anti-FOUC
src/components/layout/theme.ts                         # (modifié) synchronisation dynamique <meta name="theme-color">
src/components/layout/theme.test.ts                    # (modifié) test mise à jour <meta name="theme-color">
src/router.tsx                                         # (modifié) React.lazy() + <Suspense> sur les 7 pages
src/components/common/ErrorBoundary.tsx                # ErrorBoundary global avec Recharger + Retour à l'accueil
src/components/common/ErrorBoundary.test.tsx           # tests ErrorBoundary
src/components/layout/OfflineBadge.tsx                 # indicateur discret Mode hors-ligne (online/offline)
src/components/layout/OfflineBadge.test.tsx            # tests OfflineBadge
src/components/layout/RootLayout.tsx                   # (modifié) monte ErrorBoundary autour de <Outlet />
src/components/layout/AppLayout.tsx                    # (modifié) min-h-dvh + OfflineBadge
src/components/common/Modal.tsx                        # (modifié) max-h-[90dvh]
src/pages/ProgramPage.tsx                              # (modifié) max-h-[calc(100dvh-8rem)]
src/pages/StudySession.tsx                             # (modifié) min-h-dvh + cibles tactiles mobiles >= 44px
src/pages/ExamSessionPage.tsx                          # (modifié) min-h-dvh + cibles tactiles mobiles >= 44px
src/engine/deckSchema.ts                               # (modifié) export normalizeDeckPackage(pkg)
src/components/importExport/ConflictResolutionModal.tsx # (modifié) <legend> enfant direct de <fieldset>
src/components/importExport/AiJsonImportTab.tsx        # (modifié) focus-within:ring-2 sur upload label
src/components/importExport/LibraryTab.tsx             # (modifié) normalizeDeckPackage, loadError visible au refresh, attente installedDecks
src/components/tools/BackupStorageCard.tsx             # (modifié) input restore désactivé sur exporting || restoring
src/components/tools/TagManagerCard.tsx                # (modifié) erreur inline affichée sous le formulaire de la ligne active
scripts/verify-offline-build.mjs                       # audit Node natif de dist/ (offline, SW, chunks < 500 Ko, decks)
src/lib/offlineAudit.test.ts                           # tests unitaires + intégration dist/ de verifyOfflineDist
package.json                                           # (modifié) ajout uniquement de "verify:offline" dans scripts
.github/workflows/ci.yml                               # CI tests + lint + build + verify:offline
.github/workflows/deploy-pages.yml                     # Déploiement GitHub Pages avec VITE_BASE_PATH adaptatif + .nojekyll
README.md                                              # Documentation complète FR (démarrage, Pages, paquets officiels, PWA)
```

---

### Task 1: Base path adaptatif, PWA iOS/Android (`index.html`, `theme.ts`), découpage de bundle (`vite.config.ts`, `router.tsx`) & Workbox optimisé

**Files:**
- Create: `src/lib/basePath.ts`, `src/lib/basePath.test.ts`
- Modify: `vite.config.ts`, `index.html`, `src/components/layout/theme.ts`, `src/components/layout/theme.test.ts`, `src/router.tsx`

**Interfaces:**
- Produces (`src/lib/basePath.ts`):
  - `export const DEFAULT_BASE_PATH = '/reviso/'`
  - `export function normalizeBasePath(raw?: string): string` (retourne `'/reviso/'` si vide/undefined, `'/'` si `'/'`, sinon `'/' + trimmedWithoutEdgeSlashes + '/'`)
- Produces (`src/components/layout/theme.ts`):
  - `export const LIGHT_THEME_COLOR = '#ffffff'`
  - `export const DARK_THEME_COLOR = '#0a0a0a'`
  - `applyTheme(resolved)` synchronise à la fois `document.documentElement.classList.toggle('dark', ...)` et `<meta name="theme-color">` (s'il existe).
- Produces (`src/router.tsx`):
  - `routes` conserve exactement les mêmes chemins (`/`, `programme`, `programme/:nodeId`, `entrainement`, `creer`, `outils`, `session`, `examen`), avec les 7 pages chargées via `React.lazy()` + `<Suspense fallback={<PageLoadingFallback />}>`.

- [ ] **Step 1: Écrire les tests en échec dans `src/lib/basePath.test.ts` et ajouter le test `theme-color` dans `src/components/layout/theme.test.ts`**

```ts
// src/lib/basePath.test.ts (Review Focus #1)
// 1. undefined / '' / '   ' -> '/reviso/'
// 2. '/' / '///' -> '/'
// 3. 'reviso' / '/reviso' / '/reviso/' / 'mon-depot/app' -> '/reviso/', '/mon-depot/app/'

// src/components/layout/theme.test.ts (ajout)
// applyTheme('dark') met à jour <meta name="theme-color"> à '#0a0a0a' et applyTheme('light') à '#ffffff'
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/lib/basePath.test.ts src/components/layout/theme.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/lib/basePath.ts`, mettre à jour `vite.config.ts`, `index.html`, `src/components/layout/theme.ts` et `src/router.tsx`**

Points exacts :
- `vite.config.ts` :
  - `const APP_BASE = normalizeBasePath(process.env.VITE_BASE_PATH);`
  - `includeAssets: ['icons/apple-touch-icon-180x180.png', 'icons/favicon.ico', 'icons/icon.svg']` (élimine les doublons avec `manifest.icons` dans `dist/sw.js`).
  - `workbox.globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}']` et `workbox.globIgnores: ['**/decks/**']`.
  - `workbox.runtimeCaching` : règle `/\/decks\/.*\.json$/` avec `handler: 'NetworkFirst'`, `options: { cacheName: 'reviso-decks-cache', networkTimeoutSeconds: 3 }`.
  - `build.rolldownOptions.output.codeSplitting` (groupes vendor : `vendor-react`, `vendor-katex`, `vendor-dexie`, `vendor-import`, `vendor-ui`) pour que chaque chunk `dist/assets/*.js` reste strictement `< 500 Ko`.
- `index.html` : ajouter `<meta name="theme-color" content="#ffffff" />`, `<meta name="apple-mobile-web-app-capable" content="yes" />`, `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`, `<meta name="apple-mobile-web-app-title" content="Reviso" />`, `<meta name="mobile-web-app-capable" content="yes" />` et mettre à jour `meta[name="theme-color"]` dans le script anti-FOUC lorsque `isDark` est vrai.
- `src/router.tsx` : envelopper les 7 pages lazy dans `<Suspense fallback={...}>` (utiliser un petit composant `LazyPage` interne ou `<Suspense>` autour de chaque élément de route, compatible `oxlint` `react/only-export-components` car `router.tsx` n'exporte que `routes`).

- [ ] **Step 4: Vérifier tests, lint et build (zéro avertissement > 500 Ko + vérification `dist/sw.js`)**

Run: `npx vitest run src/lib/basePath.test.ts src/components/layout/theme.test.ts src/components/layout/layout.test.tsx && npm run lint && npm run build`
Expected: PASS, 0 warning/error, aucun avertissement Vite `chunks are larger than 500 kB`, tous les `dist/assets/*.js` < 500 Ko et présents dans `dist/sw.js` sans icônes dupliquées.

- [ ] **Step 5: Commit**

```bash
git add src/lib/basePath.ts src/lib/basePath.test.ts vite.config.ts index.html src/components/layout/theme.ts src/components/layout/theme.test.ts src/router.tsx
git commit -m "feat(phase6): add adaptive base path, route/vendor code splitting, iOS PWA meta tags, and optimized Workbox precache"
```

---

### Task 2: Résilience PWA (`ErrorBoundary`, `OfflineBadge`) & ergonomie mobile iOS/Android (`dvh`, cibles tactiles)

**Files:**
- Create: `src/components/common/ErrorBoundary.tsx`, `src/components/common/ErrorBoundary.test.tsx`, `src/components/layout/OfflineBadge.tsx`, `src/components/layout/OfflineBadge.test.tsx`
- Modify: `src/components/layout/RootLayout.tsx`, `src/components/layout/AppLayout.tsx`, `src/components/common/Modal.tsx`, `src/pages/ProgramPage.tsx`, `src/pages/StudySession.tsx`, `src/pages/ExamSessionPage.tsx`

**Interfaces:**
- Produces (`src/components/common/ErrorBoundary.tsx`):
  - `export class ErrorBoundary extends Component<{ children: ReactNode; onReload?: () => void; onGoHome?: () => void }, { hasError: boolean }>` (defaults: `window.location.reload()` et navigation `#/` + reset `hasError: false`)
- Produces (`src/components/layout/OfflineBadge.tsx`):
  - `export function OfflineBadge()` (lit `navigator.onLine`, s'abonne aux événements `online`/`offline`, retourne `null` quand en ligne, affiche un bandeau discret `role="status"` avec icône `WifiOff` quand hors-ligne)

- [ ] **Step 1: Écrire les tests en échec dans `src/components/common/ErrorBoundary.test.tsx` et `src/components/layout/OfflineBadge.test.tsx`**

```tsx
// src/components/common/ErrorBoundary.test.tsx (Review Focus #3)
// 1. Rend ses enfants normalement quand aucune erreur n'est levée
// 2. Intercepte une erreur de rendu, affiche le titre français, la mention rassurante sur les données locales IndexedDB, le bouton "Recharger l'application" (appelle onReload) et "Retour à l'accueil" (appelle onGoHome et réinitialise l'état pour afficher le contenu sain)

// src/components/layout/OfflineBadge.test.tsx
// 1. Retourne null quand navigator.onLine === true
// 2. Affiche le bandeau "Mode hors-ligne" (role="status") quand navigator.onLine === false
// 3. Réagit dynamiquement aux événements window 'offline' puis 'online'
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/components/common/ErrorBoundary.test.tsx src/components/layout/OfflineBadge.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `ErrorBoundary`, `OfflineBadge`, et appliquer les améliorations `dvh` / tactiles mobiles**

Points exacts :
- `RootLayout.tsx` : envelopper `<Outlet />` dans `<ErrorBoundary>`.
- `AppLayout.tsx` : remplacer `min-h-screen` par `min-h-dvh`, monter `<OfflineBadge />` juste après `<UpdateBanner />`.
- `Modal.tsx` : remplacer `max-h-[90vh]` par `max-h-[90dvh]`.
- `ProgramPage.tsx` : remplacer `max-h-[calc(100vh-8rem)]` par `max-h-[calc(100dvh-8rem)]`.
- `StudySession.tsx` & `ExamSessionPage.tsx` : remplacer `min-h-screen` par `min-h-dvh` sur le conteneur principal, et s'assurer que les boutons d'action primaires en pied de page mobile ont `min-h-[44px]` sans casser le layout desktop ni aucun test existant.

- [ ] **Step 4: Lancer les tests, lint et build**

Run: `npx vitest run src/components/common/ErrorBoundary.test.tsx src/components/layout/OfflineBadge.test.tsx src/components/layout/layout.test.tsx src/pages/StudySession.test.tsx src/pages/ExamSessionPage.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/common/ErrorBoundary.tsx src/components/common/ErrorBoundary.test.tsx src/components/layout/OfflineBadge.tsx src/components/layout/OfflineBadge.test.tsx src/components/layout/RootLayout.tsx src/components/layout/AppLayout.tsx src/components/common/Modal.tsx src/pages/ProgramPage.tsx src/pages/StudySession.tsx src/pages/ExamSessionPage.tsx
git commit -m "feat(phase6): add global ErrorBoundary, OfflineBadge, and mobile dvh/touch ergonomics"
```

---

### Task 3: Polissage accessibilité & UX hérité de la Phase 5

**Files:**
- Modify: `src/engine/deckSchema.ts`, `src/components/importExport/ConflictResolutionModal.tsx`, `src/components/importExport/AiJsonImportTab.tsx`, `src/components/importExport/LibraryTab.tsx`, `src/components/tools/BackupStorageCard.tsx`, `src/components/tools/TagManagerCard.tsx`
- Test: `src/engine/deckSchema.test.ts`, `src/components/importExport/AiJsonImportTab.test.tsx`, `src/pages/CreateSharePagePhase5.test.tsx`, `src/pages/BackupAndTagsPhase5.test.tsx`

**Interfaces:**
- Produces (`src/engine/deckSchema.ts`):
  - `export function normalizeDeckPackage(pkg: RevisoDeckPackage): { ok: true; bundle: NormalizedImportBundle } | { ok: false; errors: string[] }` (partage la logique de validation/normalisation interne avec `parseDeckPackage` sans passer par `JSON.stringify` + `JSON.parse`).

- [ ] **Step 1: Ajouter les tests ciblés en échec pour chaque amélioration**

```ts
// 1. src/engine/deckSchema.test.ts : normalizeDeckPackage(pkg) normalise directement un RevisoDeckPackage valide et rejette une carte invalide
// 2. src/components/importExport/AiJsonImportTab.test.tsx : le <legend> de ConflictResolutionModal est enfant direct de son <fieldset> ; le label d'upload contient focus-within:ring-2
// 3. src/pages/CreateSharePagePhase5.test.tsx (Review Focus #5) : LibraryTab affiche l'alerte loadError lors d'un rafraîchissement manuel échoué alors qu'un manifeste précédent était déjà affiché
// 4. src/pages/BackupAndTagsPhase5.test.tsx : dans TagManagerCard, l'erreur de renommage invalide ("Points faibles") est rendue à l'intérieur du formulaire inline de la ligne active
```

- [ ] **Step 2: Vérifier que les nouveaux tests échouent**

Run: `npx vitest run src/engine/deckSchema.test.ts src/components/importExport/AiJsonImportTab.test.tsx src/pages/CreateSharePagePhase5.test.tsx src/pages/BackupAndTagsPhase5.test.tsx`
Expected: FAIL sur les nouveaux cas.

- [ ] **Step 3: Appliquer les 6 polissages ciblés**

1. `src/engine/deckSchema.ts` : exporter `normalizeDeckPackage(pkg)` et le réutiliser dans `parseDeckPackage`.
2. `src/components/importExport/LibraryTab.tsx` : remplacer `parseDeckOrAiJson(JSON.stringify(pkg))` par `normalizeDeckPackage(pkg)` ; afficher l'alerte `loadError` dès que `loadError !== null` (même si `loaded` existe déjà) ; ne pas rendre les boutons *Installer / Réinstaller / Mettre à jour* tant que `installedDecks === undefined`.
3. `src/components/importExport/ConflictResolutionModal.tsx` : placer `<legend>` en enfant direct de `<fieldset>` (pour les cartes et pour les fiches).
4. `src/components/importExport/AiJsonImportTab.tsx` : ajouter `focus-within:ring-2 focus-within:ring-neutral-400` sur le `<label>` entourant l'input fichier `sr-only`.
5. `src/components/tools/BackupStorageCard.tsx` : désactiver l'input fichier de restauration sur `exporting || restoring` et appliquer le style désactivé (`opacity-50 pointer-events-none`) sur son `<label>`.
6. `src/components/tools/TagManagerCard.tsx` : afficher l'erreur de validation de renommage à l'intérieur du formulaire inline de la ligne en cours d'édition (et conserver l'alerte globale uniquement pour les erreurs de suppression).

- [ ] **Step 4: Lancer les tests, lint et build**

Run: `npx vitest run src/engine/deckSchema.test.ts src/components/importExport/AiJsonImportTab.test.tsx src/pages/CreateSharePagePhase5.test.tsx src/pages/BackupAndTagsPhase5.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/deckSchema.ts src/engine/deckSchema.test.ts src/components/importExport/ConflictResolutionModal.tsx src/components/importExport/AiJsonImportTab.tsx src/components/importExport/AiJsonImportTab.test.tsx src/components/importExport/LibraryTab.tsx src/pages/CreateSharePagePhase5.test.tsx src/components/tools/BackupStorageCard.tsx src/components/tools/TagManagerCard.tsx src/pages/BackupAndTagsPhase5.test.tsx
git commit -m "fix(phase6): polish Phase 5 accessibility, LibraryTab refresh/flash states, and direct deck normalization"
```

---

### Task 4: Script d'audit automatisé 100 % hors-ligne (`scripts/verify-offline-build.mjs` + `npm run verify:offline`)

**Files:**
- Create: `scripts/verify-offline-build.mjs`, `src/lib/offlineAudit.test.ts`
- Modify: `package.json` (`scripts` uniquement : `"verify:offline": "node scripts/verify-offline-build.mjs"`)

**Interfaces:**
- Produces (`scripts/verify-offline-build.mjs`):
  - `export const MAX_JS_CHUNK_BYTES = 500 * 1024`
  - `export function normalizeBasePath(raw?: string): string` (cohérent avec `src/lib/basePath.ts`)
  - `export function extractPrecacheUrls(swContent: string): string[]`
  - `export function findDisallowedExternalUrls(content: string, kind: 'html' | 'manifest' | 'css' | 'js'): string[]`
  - `export function verifyOfflineDist(options: { distDir: string; basePath?: string; maxJsChunkBytes?: number }): { ok: boolean; errors: string[]; summary: { precacheCount: number; jsChunks: Array<{ file: string; bytes: number }>; woff2Count: number; officialDecksCount: number } }`
  - Point d'entrée CLI quand exécuté directement (`node scripts/verify-offline-build.mjs`, lit `process.env.VITE_BASE_PATH`, code de sortie `0` ou `1`).

- [ ] **Step 1: Écrire les tests en échec dans `src/lib/offlineAudit.test.ts`**

```ts
// src/lib/offlineAudit.test.ts (Review Focus #1, #2, #4)
// 1. Sur un répertoire temporaire dist valide (index.html, manifest.webmanifest, sw.js, assets/*.js, assets/*.css, KaTeX_*.woff2, icons/*, decks/manifest.json + paquet officiel) -> verifyOfflineDist retourne ok: true, errors: []
// 2. Détecte :
//    - URL CDN externe dans index.html (<link href="https://cdn.example.com/x.css">) ou CSS (url(https://...))
//    - entrée dupliquée dans sw.js precacheAndRoute
//    - chunk JS émis dans dist/assets/ mais manquant dans sw.js
//    - chunk JS > 500 Ko
//    - manifest.webmanifest start_url / scope différent de basePath
//    - decks/manifest.json avec cardCount incohérent ou paquet contenant cardProgress / locallyModified / "Points faibles" / "sangsue"
// 3. Tolère les namespaces XML/SVG standard (http://www.w3.org/2000/svg) dans le JS/CSS bundlé
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/lib/offlineAudit.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `scripts/verify-offline-build.mjs` et ajouter `"verify:offline"` dans `package.json`**

Zéro dépendance externe (uniquement `node:fs`, `node:path`, `node:url`). S'assurer que le bloc CLI ne s'exécute que si le fichier est lancé directement (`path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)`), afin que Vitest puisse importer `verifyOfflineDist` proprement.

- [ ] **Step 4: Tester en unitaire ET sur le vrai build `dist/` (base par défaut + base personnalisée)**

Run: `npx vitest run src/lib/offlineAudit.test.ts && npm run lint && npm run build && npm run verify:offline && VITE_BASE_PATH=/custom-reviso npm run build && VITE_BASE_PATH=/custom-reviso npm run verify:offline && npm run build && npm run verify:offline`
Expected: PASS sur tous les cas (0 erreur, chunks < 500 Ko, 0 doublon `sw.js`, 0 URL externe).

- [ ] **Step 5: Commit**

```bash
git add scripts/verify-offline-build.mjs src/lib/offlineAudit.test.ts package.json
git commit -m "feat(phase6): add automated 100% offline dist build verifier and npm run verify:offline"
```

---

### Task 5: Workflows GitHub Actions (`.github/workflows/*`), `README.md` & vérification finale V1

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/deploy-pages.yml`, `README.md`

- [ ] **Step 1: Créer `.github/workflows/ci.yml` et `.github/workflows/deploy-pages.yml`**

- `.github/workflows/ci.yml` :
  - `on: { push: { branches: [main] }, pull_request: { branches: [main] } }`
  - `actions/checkout@v4`, `actions/setup-node@v4` (`node-version: '22'`, `cache: 'npm'`), `npm ci`, `npm run lint`, `npx vitest run --maxWorkers=1`, `npm run build`, `npm run verify:offline`.
- `.github/workflows/deploy-pages.yml` :
  - `on: { push: { branches: [main] }, workflow_dispatch: {} }`
  - `permissions: { contents: read, pages: write, id-token: write }`, `concurrency: { group: 'pages', cancel-in-progress: false }`
  - Job `build` : calcule `VITE_BASE_PATH` (`${{ vars.PAGES_BASE_PATH != '' && vars.PAGES_BASE_PATH || format('/{0}/', github.event.repository.name) }}`), lance `npm ci`, `npm run lint`, `npx vitest run --maxWorkers=1`, `npm run build`, `npm run verify:offline`, crée `dist/.nojekyll` (`touch dist/.nojekyll`), puis `actions/configure-pages@v5` + `actions/upload-pages-artifact@v3` (`path: dist`).
  - Job `deploy` (`needs: build`, `environment: { name: github-pages, url: ${{ steps.deployment.outputs.page_url }} }`) : `actions/deploy-pages@v4`.

- [ ] **Step 2: Rédiger `README.md` (en français, concis et actionnable)**

Couvrir :
1. Présentation de Reviso V1 (PWA 100 % hors-ligne, 0 €, sans compte ni backend, 5 onglets, 6 formats scientifiques, FSRS, Bibliothèque locale, sauvegardes).
2. Démarrage local et scripts (`npm install`, `npm run dev`, `npx vitest run --maxWorkers=1`, `npm run lint`, `npm run build`, `npm run verify:offline`).
3. Déploiement sur GitHub Pages (activer *Settings › Pages › Source : GitHub Actions*, adaptation automatique du sous-chemin `/<nom-du-depot>/`, variable de dépôt optionnelle `PAGES_BASE_PATH=/` pour un domaine personnalisé).
4. Guide administrateur : publier ou mettre à jour un paquet officiel dans `public/decks/` (`manifest.json` + `<slug>.json`, UUIDs v4 stables, incrément de `version`, zéro donnée personnelle).
5. Installation PWA sur iOS (Safari), Android (Chrome) et ordinateur, et bonnes pratiques de sauvegarde locale (`.reviso-backup.json`).

- [ ] **Step 3: Exécuter la suite complète de vérification finale V1**

Run:
```bash
npx vitest run --maxWorkers=1 && npm run lint && npm run build && npm run verify:offline
```
Vérifier également :
- `git diff 8cff5f0 -- package-lock.json src/db/database.ts` est vide et `git diff 8cff5f0 -- package.json` ne modifie que `"verify:offline"` dans `scripts` ;
- zéro `dangerouslySetInnerHTML` hors `MathText.tsx` et `ClozeView.tsx` ;
- zéro occurrence UI/doc de « sangsue » hors listes d'exclusion défensives internes et tests négatifs.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml .github/workflows/deploy-pages.yml README.md
git commit -m "feat(phase6): add GitHub Actions CI/Pages workflows and French README"
```
