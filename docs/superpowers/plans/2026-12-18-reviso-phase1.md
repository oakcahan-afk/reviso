# Reviso Phase 1 — Socle PWA, Base Dexie & Arborescence 5 niveaux — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Livrer une PWA Reviso installable et hors-ligne avec le schéma Dexie complet, le layout 5 onglets clair/sombre, et un onglet Programme qui gère entièrement l'arborescence à 5 niveaux (CRUD, réorganisation, archivage, « Vu en cours », suppression en cascade, données de démo).

**Architecture:** SPA React montée sur un hash router (`#/…`) pour rester compatible GitHub Pages et le bouton retour mobile. Toutes les données vivent dans IndexedDB via Dexie et sont lues avec `useLiveQuery` (pas d'état global). La logique métier de l'arborescence est découpée en fonctions pures (`src/engine/hierarchy.ts`) et en un dépôt Dexie transactionnel (`src/db/hierarchy.ts`) ; l'UI Programme réutilise un seul « écran de nœud » en panneau de détail (desktop) ou en page pleine (mobile).

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `react-router` v7 (hash router), Dexie 4 + `dexie-react-hooks`, `vite-plugin-pwa` (mode `prompt`), `lucide-react`, `@dnd-kit/core` + `@dnd-kit/sortable` + `@dnd-kit/utilities`, Vitest + jsdom + `@testing-library/react` + `@testing-library/user-event` + `@testing-library/jest-dom` + `fake-indexeddb`. Installées mais non utilisées en Phase 1 : `ts-fsrs` (version exacte figée), `katex`, `zod`, `papaparse`, `@types/papaparse`, `@types/katex`.

**Spec:** `docs/superpowers/specs/2026-12-18-reviso-phase1-design.md` (design approuvé) et `SPEC.md` (cahier des charges produit, §2–3 et §5 font foi pour les types, tables et responsive).

## Global Constraints

- Aucun backend, aucun compte / connexion, aucun bouton d'administration dans l'UI.
- Terme unique **`Points faibles`** dans le code et l'UI ; le mot « sangsue » ne doit apparaître nulle part (`grep -ri sangsue src` doit être vide).
- Types TypeScript et noms de tables Dexie **exactement** ceux de `SPEC.md` §3 : `hierarchyNodes`, `cards`, `media`, `cardProgress`, `studySheets`, `questions`, `studySessions`, `dailyActivity`, `installedDecks`, `appSettings`.
- Seule extension autorisée de `CardProgress` : `learning_steps?: number` si la version installée de `ts-fsrs` définit ce champ.
- Identifiants : UUID v4 via `crypto.randomUUID()`.
- Hiérarchie stricte `year → semester → subject → chapter → subchapter` ; libellés UI : Année, Semestre, Matière, Chapitre, Sous-chapitre.
- Breakpoint desktop : `>= 1024px` (Tailwind `lg`). Desktop = barre latérale pliable ; mobile/tablette = barre inférieure 5 onglets.
- Onglets, dans cet ordre : `Accueil`, `Programme`, `Entraînement`, `Créer & Partager`, `Outils`.
- `base` Vite = `'/reviso/'` ; manifeste `scope` et `start_url` = `'/reviso/'`.
- Bouton de démo libellé exactement **« Charger un exemple »** ; action de retrait libellée **« Retirer l'exemple »**.
- Design sobre type Notion / Apple Notes, thème Clair / Sombre / Système, sans gamification.
- `npm run build` et `npx vitest run` passent sans erreur à la fin de chaque tâche.
- Le dossier projet contient un espace (`/Users/akcahanozer/Reviso app`) : toujours citer les chemins entre guillemets dans le shell.
- `npm install` nécessite le réseau.

## Review Focus

1. **Noms vides ou faits d'espaces** à la création / au renommage → refusés (`HierarchyError`), nom stocké `trim()`é ; bouton « Créer » désactivé dans l'UI. Testé en Task 4 et Task 8.
2. **URL `#/programme/<id>` pointant sur un nœud inexistant** (lien périmé, nœud supprimé, exemple retiré) → message « Élément introuvable » + lien « Retour au programme », pas de plantage. Testé en Task 8.
3. **Suppression du nœud affiché (ou d'un de ses ancêtres)** → l'UI navigue vers le plus proche parent survivant (ou la racine). Testé en Task 8.
4. **Réorganisation alors que des frères archivés sont masqués** → l'ordre des frères masqués est préservé et aucun `order` n'entre en collision. Testé en Task 4 (`moveNode` raisonne sur *tous* les frères).
5. **« Charger un exemple » déclenché deux fois / base non vide** → aucun doublon : `loadDemoData()` ne fait rien si `hierarchyNodes` n'est pas vide. Testé en Task 5.

---

## File Structure

```
index.html                         # script anti-flash du thème
vite.config.ts                     # base, Tailwind, PWA, config Vitest
pwa-assets.config.ts               # génération des icônes
public/icons/icon.svg              # monogramme source
public/icons/*.png                 # générés (192, 512, maskable, apple-touch 180)
src/main.tsx                       # montage, persist(), routeur
src/index.css                      # Tailwind v4 + variante dark
src/router.tsx                     # routes partagées (hash en prod, memory en test)
src/lib/ids.ts                     # newId(), nowIso()
src/types/{hierarchy,cards,progress,modules,settings,index}.ts
src/db/database.ts                 # RevisoDB, schéma v1, versionchange
src/db/settings.ts                 # DEFAULT_SETTINGS, getSettings, updateSettings
src/db/hierarchy.ts                # dépôt : create/update/archive/seen/move/delete
src/db/demoData.ts                 # buildDemoDataset (pur)
src/db/demo.ts                     # loadDemoData, removeDemoData
src/engine/hierarchy.ts            # fonctions pures : index, ancêtres, états, éligibilité
src/hooks/useNodeIndex.ts          # useLiveQuery → NodeIndex
src/hooks/useMediaQuery.ts
src/components/layout/{AppLayout,Sidebar,BottomBar,navItems,theme,UpdateBanner,IosInstallHint}.tsx|ts
src/components/common/{Modal,Switch,ConfirmDialog,LoadDemoButton}.tsx
src/components/program/{NodeScreen,NodeRow,NodeActionsMenu,NameDialog,ColorDialog,ExamDateDialog,DeleteNodeDialog,Breadcrumb,ProgramTree}.tsx
src/components/program/labels.ts   # libellés FR + formatDeletionImpact
src/pages/{DashboardPage,ProgramPage,TrainingPage,CreateSharePage,ToolsPage}.tsx
src/test/{setup.ts,pwaRegisterMock.ts,renderApp.tsx}
```

---

### Task 1: Scaffold Vite + React + TS + Tailwind v4 + Vitest

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `src/main.tsx`, `src/App.tsx` (temporaire, supprimé en Task 6), `src/index.css`, `.gitignore`, `src/test/setup.ts`
- Test: `src/App.test.tsx` (temporaire, supprimé en Task 6)

**Interfaces:**
- Produces: scripts npm `dev`, `build` (`tsc -b && vite build`), `preview`, `test` (`vitest`) ; `src/test/setup.ts` chargé par Vitest.

- [ ] **Step 1: Scaffold dans un dossier temporaire (le dossier projet n'est pas vide : ne jamais utiliser `--overwrite`)**

```bash
cd /tmp && rm -rf reviso-scaffold && npm create vite@latest reviso-scaffold -- --template react-ts
rsync -a --exclude README.md --exclude .git /tmp/reviso-scaffold/ "/Users/akcahanozer/Reviso app/"
```
Puis dans `package.json` : `"name": "reviso"`. Supprimer `src/App.css`, `src/assets/`, `public/vite.svg`. Vérifier que React est en v19 (sinon `npm i react@19 react-dom@19 @types/react@19 @types/react-dom@19`).

- [ ] **Step 2: Installer les dépendances**

```bash
cd "/Users/akcahanozer/Reviso app"
npm i dexie dexie-react-hooks lucide-react react-router katex zod papaparse @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
npm i --save-exact ts-fsrs
npm i -D tailwindcss @tailwindcss/vite vite-plugin-pwa @vite-pwa/assets-generator @types/papaparse @types/katex vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom fake-indexeddb
```
Expected: `package.json` liste `ts-fsrs` sans `^`.

- [ ] **Step 3: Configurer Vite, Tailwind, Vitest**

`vite.config.ts` : `/// <reference types="vitest/config" />`, constante `const APP_BASE = '/reviso/';`, `base: APP_BASE`, plugins `react()` + `tailwindcss()`, bloc `test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'], css: false }`.
`src/index.css` :
```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));
```
`src/test/setup.ts` : importe `@testing-library/jest-dom/vitest` et polyfille `window.matchMedia` (retourne `matches: false`, `addEventListener`/`removeEventListener` no-op). `.gitignore` : `node_modules`, `dist`, `dev-dist`, `.DS_Store`, `coverage`.

- [ ] **Step 4: Écrire le test de fumée**

```tsx
// src/App.test.tsx
import { render, screen } from '@testing-library/react';
import App from './App';
test('affiche Reviso', () => {
  render(<App />);
  expect(screen.getByText('Reviso')).toBeInTheDocument();
});
```

- [ ] **Step 5: Faire passer le test** — `src/App.tsx` rend `<h1 className="text-2xl font-semibold">Reviso</h1>`.

Run: `npx vitest run src/App.test.tsx` — Expected: PASS.

- [ ] **Step 6: Vérifier le build** — Run: `npm run build` — Expected: sortie sans erreur, `dist/index.html` référence `/reviso/assets/…`.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "chore: scaffold Vite React TS Tailwind v4 Vitest"
```

---

### Task 2: Types complets + schéma Dexie + réglages par défaut

**Files:**
- Create: `src/types/hierarchy.ts`, `src/types/cards.ts`, `src/types/progress.ts`, `src/types/modules.ts`, `src/types/settings.ts`, `src/types/index.ts`, `src/lib/ids.ts`, `src/db/database.ts`, `src/db/settings.ts`
- Modify: `src/test/setup.ts`
- Test: `src/db/database.test.ts`, `src/db/settings.test.ts`

**Interfaces:**
- Produces:
  - Types copiés **verbatim** de `SPEC.md` §3.1–3.3 : `NodeType`, `QcmGradingScale`, `HierarchyNode`, `CardType`, `QcmOption`, `OcclusionRect`, `GuidedStep`, `Card`, `CardProgress` (+ `learning_steps?: number` si `ts-fsrs` installé le définit dans son `Card`).
  - Types de §3.2/§3.4 : `MediaItem { id; dataUrl; mimeType; size }`, `StudySheet`, `Question`, `StudySession`, `DailyActivity`, `InstalledDeck` (champs exactement ceux listés dans SPEC §3.4).
  - `type ThemePreference = 'light' | 'dark' | 'system'`
  - `interface AppSettings { id: 'settings'; theme: ThemePreference; fsrsRetention: number; dailyNewCardLimit: number; subjectNewCardLimits: Record<string, number>; defaultQcmGradingScale: QcmGradingScale; lastBackupDate: string | null; cardsCreatedSinceBackup: number; demoRootIds: string[] }`
  - `newId(): string` (`crypto.randomUUID()`), `nowIso(): string`
  - `class RevisoDB extends Dexie` avec les 10 tables typées (`Table<HierarchyNode, string>` etc.), `export const db: RevisoDB`
  - `DEFAULT_SETTINGS: AppSettings`, `getSettings(): Promise<AppSettings>`, `updateSettings(patch: Partial<Omit<AppSettings,'id'>>): Promise<void>`
  - Événement fenêtre `'reviso:db-outdated'` émis sur `versionchange`.

- [ ] **Step 1: Écrire les types** dans `src/types/*` et le barrel `src/types/index.ts`. Copier les commentaires de SPEC.

- [ ] **Step 2: Écrire les tests en échec**

```ts
// src/db/database.test.ts
import { db } from './database';
test('le schéma contient exactement les 10 tables de SPEC §3', () => {
  expect(db.tables.map(t => t.name).sort()).toEqual([
    'appSettings','cardProgress','cards','dailyActivity','hierarchyNodes',
    'installedDecks','media','questions','studySessions','studySheets',
  ]);
});
test('versionchange ferme la base et émet reviso:db-outdated', async () => {
  const spy = vi.fn();
  window.addEventListener('reviso:db-outdated', spy);
  db.on('versionchange').fire(new Event('versionchange') as IDBVersionChangeEvent);
  expect(spy).toHaveBeenCalledOnce();
  expect(db.isOpen()).toBe(false);
});

// src/db/settings.test.ts
test('getSettings crée et renvoie les défauts SPEC', async () => {
  const s = await getSettings();
  expect(s.fsrsRetention).toBe(0.9);
  expect(s.defaultQcmGradingScale).toEqual({ zeroErrors: 1, oneError: 0.5, twoErrors: 0.2, threeOrMore: 0 });
  expect(s.theme).toBe('system');
  expect(s.dailyNewCardLimit).toBe(20);
  expect(s.lastBackupDate).toBeNull();
  expect(s.cardsCreatedSinceBackup).toBe(0);
  expect(s.demoRootIds).toEqual([]);
  expect(await db.appSettings.count()).toBe(1);
});
test('updateSettings fusionne le patch', async () => {
  await updateSettings({ theme: 'dark' });
  expect((await getSettings()).theme).toBe('dark');
  expect((await getSettings()).fsrsRetention).toBe(0.9);
});
```

- [ ] **Step 3: Run** `npx vitest run src/db` — Expected: FAIL (modules absents).

- [ ] **Step 4: Implémenter `src/db/database.ts`** — `this.version(1).stores({...})` avec :

```
hierarchyNodes: 'id, parentId, type'
cards:          'id, chapterId, subchapterId, type, *tags, sourceDeckId'
media:          'id'
cardProgress:   'cardId, due, state'
studySheets:    'id, chapterId, subchapterId'
questions:      'id, subjectId, chapterId, cardId, createdAt'
studySessions:  'id, subjectId, startedAt'
dailyActivity:  'date'
installedDecks: 'deckId'
appSettings:    'id'
```
Les booléens (`isWeakPoint`, `resolved`) ne sont **pas** indexables dans IndexedDB : ne pas les indexer (filtrage en mémoire en Phase 3–4). Dans le constructeur : `this.on('versionchange', () => { this.close(); window.dispatchEvent(new Event('reviso:db-outdated')); return false; })`.

- [ ] **Step 5: Implémenter `src/db/settings.ts`** — `getSettings` lit `'settings'`, sinon `put(DEFAULT_SETTINGS)` et le renvoie ; `updateSettings` = `getSettings` puis `put({...current, ...patch})`. `dailyNewCardLimit: 20` est un choix du plan (SPEC ne fixe pas la valeur).

- [ ] **Step 6: Réinitialisation de base entre tests** — `src/test/setup.ts` : `import 'fake-indexeddb/auto'` en **première** ligne, puis `beforeEach(async () => { await db.delete(); await db.open(); })`.

- [ ] **Step 7: Run** `npx vitest run` puis `npm run build` — Expected: PASS / build OK.

- [ ] **Step 8: Commit** — `git add -A && git commit -m "feat(db): add SPEC types, Dexie schema v1 and default settings"`

---

### Task 3: Moteur pur de l'arborescence (index, états hérités, éligibilité)

**Files:**
- Create: `src/engine/hierarchy.ts`
- Test: `src/engine/hierarchy.test.ts`

**Interfaces:**
- Consumes: `HierarchyNode`, `NodeType`, `Card` (Task 2).
- Produces:
  - `CHILD_TYPE: Record<NodeType, NodeType | null>` (`year→semester→subject→chapter→subchapter→null`)
  - `interface NodeIndex { byId: Map<string, HierarchyNode>; childrenOf: Map<string | null, HierarchyNode[]> }` (enfants triés par `order` croissant)
  - `buildNodeIndex(nodes: HierarchyNode[]): NodeIndex`
  - `getChildren(index: NodeIndex, parentId: string | null): HierarchyNode[]`
  - `getAncestors(index: NodeIndex, id: string): HierarchyNode[]` (de la racine vers le parent direct, nœud exclu)
  - `getDescendantIds(index: NodeIndex, id: string): string[]` (nœud exclu)
  - `interface NodeEffectiveState { archived: boolean; archivedInherited: boolean; paused: boolean; pausedInherited: boolean }`
  - `getNodeEffectiveState(index: NodeIndex, id: string): NodeEffectiveState`
  - `isCardEligible(card: Pick<Card,'chapterId'|'subchapterId'|'seenInClass'>, index: NodeIndex): boolean`

- [ ] **Step 1: Écrire les tests en échec** — fabriquer une fixture `y → s → subj → ch → sub` via un helper `node(id, type, parentId, extra?)`.

```ts
test('getAncestors renvoie la chaîne racine → parent', () => {
  expect(getAncestors(idx, 'sub').map(n => n.id)).toEqual(['y','s','subj','ch']);
});
test('archivage hérité sans modifier les enfants', () => {
  const idx = buildNodeIndex([...base, { ...s, archived: true }]);
  expect(getNodeEffectiveState(idx, 's')).toMatchObject({ archived: true, archivedInherited: false });
  expect(getNodeEffectiveState(idx, 'ch')).toMatchObject({ archived: false, archivedInherited: true });
});
test('chapitre en pause → sous-chapitre pausedInherited, son propre flag intact', () => {
  const idx = buildNodeIndex([...base, { ...ch, seenInClass: false }]);
  expect(getNodeEffectiveState(idx, 'ch')).toMatchObject({ paused: true });
  expect(getNodeEffectiveState(idx, 'sub')).toMatchObject({ paused: false, pausedInherited: true });
});
test('paused est toujours false pour year/semester/subject', () => {
  const idx = buildNodeIndex([...base, { ...subj, seenInClass: false }]);
  expect(getNodeEffectiveState(idx, 'subj').paused).toBe(false);
});
test.each([
  ['tout actif',                  {},                            true],
  ['carte en pause',              { card: { seenInClass: false } }, false],
  ['chapitre en pause',           { ch: { seenInClass: false } },   false],
  ['sous-chapitre en pause',      { sub: { seenInClass: false } },  false],
  ['année archivée',              { y: { archived: true } },        false],
  ['sous-chapitre archivé',       { sub: { archived: true } },      false],
  ['sous-chapitre inconnu',       { card: { subchapterId: 'nope' } }, false],
  ['chapitre inconnu',            { card: { chapterId: 'nope' } },    false],
])('isCardEligible — %s', (_label, overrides, expected) => { /* applique overrides, carte rattachée à ch/sub */ });
test('carte rattachée directement au chapitre ignore le sous-chapitre en pause', () => { /* subchapterId: null → true */ });
test('getDescendantIds sur subj', () => expect(getDescendantIds(idx,'subj').sort()).toEqual(['ch','sub']));
```

- [ ] **Step 2: Run** `npx vitest run src/engine` — Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/hierarchy.ts`** — fonctions pures, aucune dépendance Dexie. `isCardEligible` : chapitre absent ⇒ false ; `subchapterId` renseigné mais absent ⇒ false ; aucun nœud de la chaîne (ancêtres du chapitre + chapitre + sous-chapitre) avec `archived === true` ; puis `chapter.seenInClass && (sub?.seenInClass ?? true) && card.seenInClass`.

- [ ] **Step 4: Run** `npx vitest run src/engine` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(engine): pure hierarchy index, inherited states and card eligibility"`

---

### Task 4: Dépôt Dexie de l'arborescence (CRUD, archivage, réordonnancement, cascade)

**Files:**
- Create: `src/db/hierarchy.ts`
- Test: `src/db/hierarchy.test.ts`

**Interfaces:**
- Consumes: `db`, `newId`, `nowIso`, `getSettings`, `updateSettings` (Task 2) ; `buildNodeIndex`, `getDescendantIds`, `CHILD_TYPE` (Task 3).
- Produces:
  - `class HierarchyError extends Error`
  - `createNode(parentId: string | null, name: string): Promise<HierarchyNode>` — type déduit (`null → 'year'`, sinon `CHILD_TYPE[parent.type]`) ; `order` = max des frères + 1 (frères archivés inclus) ; `seenInClass: true` ; `createdAt = updatedAt = nowIso()`.
  - `updateNode(id: string, patch: { name?: string; color?: string; examDate?: string | null }): Promise<void>` — `color` seulement sur `subject`, `examDate` seulement sur `semester`/`subject` (`null` efface) ; sinon `HierarchyError`.
  - `setArchived(id: string, archived: boolean): Promise<void>`
  - `setSeenInClass(id: string, seenInClass: boolean): Promise<void>` — seulement `chapter`/`subchapter`.
  - `moveNode(id: string, overId: string): Promise<void>` — même parent obligatoire ; prend la position de `overId` (sémantique `arrayMove`) parmi **tous** les frères, puis réécrit `order = 0..n-1`.
  - `interface DeletionImpact { descendants: Record<NodeType, number>; cards: number; studySheets: number; questions: number }`
  - `getDeletionImpact(id: string): Promise<DeletionImpact>` (nœud lui-même exclu de `descendants`)
  - `deleteNodeCascade(id: string): Promise<void>`
  - Messages d'erreur FR exacts : `'Le nom ne peut pas être vide.'`, `'Un sous-chapitre ne peut pas contenir d\'élément.'`, `'Élément introuvable.'`, `'Déplacement impossible entre deux parents différents.'`

- [ ] **Step 1: Écrire les tests en échec**

```ts
test('crée une année puis un semestre, type déduit et ordre incrémenté', async () => {
  const y = await createNode(null, '  L2 Médecine ');
  expect(y).toMatchObject({ type: 'year', name: 'L2 Médecine', parentId: null, order: 0, seenInClass: true });
  const s1 = await createNode(y.id, 'S3'); const s2 = await createNode(y.id, 'S4');
  expect([s1.type, s1.order, s2.order]).toEqual(['semester', 0, 1]);
});
test('refuse un nom vide ou fait d\'espaces (création et renommage)', async () => {
  await expect(createNode(null, '   ')).rejects.toThrow('Le nom ne peut pas être vide.');
  const y = await createNode(null, 'A');
  await expect(updateNode(y.id, { name: ' ' })).rejects.toThrow('Le nom ne peut pas être vide.');
});
test('refuse un enfant sous un sous-chapitre', async () => { /* chaîne complète puis createNode(sub.id,'x') rejette */ });
test('couleur seulement sur matière, date seulement semestre/matière', async () => { /* rejets HierarchyError */ });
test('setSeenInClass refusé sur une matière', async () => { /* rejet */ });
test('setArchived ne touche pas aux enfants', async () => {
  // archive le semestre ; le champ archived du chapitre reste undefined/false
});
test('moveNode préserve les frères archivés masqués', async () => {
  // frères A,B(archivé),C,D (orders 0..3) ; moveNode(D, A)
  // ordre final par order : D,A,B,C ; orders = [0,1,2,3] sans doublon
});
test('moveNode refuse deux parents différents', async () => { /* rejet */ });
test('getDeletionImpact compte descendants par type et contenus liés', async () => {
  // matière avec 2 chapitres, 3 sous-chapitres, 5 cartes, 1 fiche, 2 questions liées
  expect(await getDeletionImpact(subj.id)).toEqual({
    descendants: { year: 0, semester: 0, subject: 0, chapter: 2, subchapter: 3 },
    cards: 5, studySheets: 1, questions: 2,
  });
});
test('deleteNodeCascade supprime sous-arbre, cartes, progressions, fiches, questions, médias orphelins', async () => {
  // média M1 référencé seulement par une carte supprimée → supprimé
  // média M2 référencé aussi par une carte d'une autre matière → conservé
  // studySessions et dailyActivity de la matière → conservés
  // appSettings.subjectNewCardLimits[subj.id] et demoRootIds contenant un id supprimé → retirés
});
test('supprimer un chapitre garde les questions liées seulement à la matière', async () => { /* question {subjectId} conservée, {chapterId} supprimée */ });
```

- [ ] **Step 2: Run** `npx vitest run src/db/hierarchy.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter `src/db/hierarchy.ts`.** Cascade dans **une** transaction `rw` sur `hierarchyNodes, cards, cardProgress, studySheets, questions, media, appSettings`. Ensembles supprimés : `nodeIds = [id, ...descendants]`, `subjectIds`/`chapterIds`/`subchapterIds` filtrés par type ; cartes où `chapterId ∈ chapterIds` ou `subchapterId ∈ subchapterIds` ; fiches où `chapterId ∈ chapterIds` ou `subchapterId ∈ subchapterIds` ; questions où `subjectId ∈ subjectIds` ou `chapterId ∈ chapterIds` ou `cardId ∈ cardIds`. Médias candidats = `frontMediaIds`, `backMediaIds`, `occlusionImageId` des cartes supprimées + `mediaIds` des fiches supprimées ; supprimer ceux qui ne sont plus référencés par aucune carte/fiche restante. `getDeletionImpact` applique les mêmes filtres sans écrire (factoriser dans une fonction interne `collectCascade(id)`).

- [ ] **Step 4: Run** `npx vitest run src/db/hierarchy.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(db): hierarchy repository with archive, reorder and cascade delete"`

---

### Task 5: Données de démonstration (charger / retirer)

**Files:**
- Create: `src/db/demoData.ts`, `src/db/demo.ts`
- Test: `src/db/demo.test.ts`

**Interfaces:**
- Consumes: types (Task 2), `deleteNodeCascade` (Task 4), `getSettings`/`updateSettings`.
- Produces:
  - `interface DemoDataset { nodes: HierarchyNode[]; cards: Card[]; media: MediaItem[]; progress: CardProgress[]; dailyActivity: DailyActivity[]; rootIds: string[] }`
  - `buildDemoDataset(now: Date): DemoDataset` (pur, UUID générés à chaque appel)
  - `loadDemoData(): Promise<boolean>` — `false` sans rien écrire si `hierarchyNodes` n'est pas vide ; sinon écrit `nodes`, `cards`, `media`, `progress`, `dailyActivity` en une transaction, met `appSettings.demoRootIds = rootIds`, renvoie `true`.
  - `removeDemoData(): Promise<void>` — `deleteNodeCascade` sur chaque `demoRootIds` encore présent, puis `demoRootIds = []`.

- [ ] **Step 1: Écrire les tests en échec**

```ts
const d = buildDemoDataset(new Date('2026-12-18T08:00:00Z'));
test('composition minimale du jeu de démo', () => {
  const by = (t: NodeType) => d.nodes.filter(n => n.type === t);
  expect(by('year').length).toBeGreaterThanOrEqual(1);
  expect(by('semester').length).toBeGreaterThanOrEqual(2);
  expect(by('semester').some(n => n.archived)).toBe(true);
  expect(by('subject').length).toBeGreaterThanOrEqual(2);
  expect(by('subject').every(n => n.color && n.examDate)).toBe(true);
  expect(by('chapter').some(c => d.nodes.some(n => n.parentId === c.id))).toBe(true);   // avec sous-chapitres
  expect(by('chapter').some(c => !d.nodes.some(n => n.parentId === c.id))).toBe(true);  // sans
  expect(d.nodes.some(n => (n.type === 'chapter' || n.type === 'subchapter') && !n.seenInClass)).toBe(true);
  expect(new Set(d.cards.map(c => c.type))).toEqual(new Set(['flashcard','cloze','qcm','qcs','occlusion','guided']));
  expect(d.cards.some(c => c.tags.includes('Annale 2024'))).toBe(true);
  expect(d.cards.some(c => c.tags.includes('Annale 2025'))).toBe(true);
  expect(d.cards.some(c => (c.front ?? c.clozeText ?? '').includes('\\ce{'))).toBe(true);
  expect(d.progress.some(p => p.lapses >= 3 && p.isWeakPoint)).toBe(true);
  expect(d.progress.some(p => p.due < '2026-12-18')).toBe(true);           // en retard
  expect(d.progress.some(p => p.due.startsWith('2026-12-18'))).toBe(true); // dû aujourd'hui
  expect(d.progress.length).toBeLessThan(d.cards.length);                   // certaines cartes restent nouvelles
  expect(d.dailyActivity.length).toBeGreaterThan(0);
  expect(d.media.length).toBeGreaterThanOrEqual(1);
  expect(d.cards.filter(c => c.type === 'occlusion').every(c => d.media.some(m => m.id === c.occlusionImageId))).toBe(true);
  expect(JSON.stringify(d).toLowerCase()).not.toContain('sangsue');
});
test('chaque carte pointe vers un chapitre (et sous-chapitre éventuel) du jeu', () => { /* intégrité */ });
test('loadDemoData charge une fois, puis refuse si la base n\'est pas vide', async () => {
  expect(await loadDemoData()).toBe(true);
  const count = await db.hierarchyNodes.count();
  expect(await loadDemoData()).toBe(false);
  expect(await db.hierarchyNodes.count()).toBe(count);
  expect((await getSettings()).demoRootIds.length).toBeGreaterThan(0);
});
test('removeDemoData retire l\'exemple mais garde les nœuds de l\'utilisateur', async () => {
  await loadDemoData(); const mine = await createNode(null, 'Mon année');
  await removeDemoData();
  expect((await db.hierarchyNodes.toArray()).map(n => n.id)).toEqual([mine.id]);
  expect(await db.cards.count()).toBe(0);
  expect((await getSettings()).demoRootIds).toEqual([]);
});
```

- [ ] **Step 2: Run** `npx vitest run src/db/demo.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter `buildDemoDataset`** — contenu français réaliste : année « L2 Sciences de la santé » ; « S3 » (archivé) avec « Chimie générale » ; « S4 » avec « Chimie organique » (chapitres « Mécanismes réactionnels » avec sous-chapitres SN1/SN2 et Éliminations, « Stéréochimie » sans sous-chapitre) et « Biochimie » (« Enzymologie », « Métabolisme glucidique » avec sous-chapitre « Glycolyse » en pause) ; ~15 cartes couvrant les 6 types, QCM à 5 propositions A–E avec `explanation`, carte occlusion avec 2–3 rectangles et `occlusionImageId` pointant vers un schéma SVG simple stocké dans `media` (`mimeType: 'image/svg+xml'`, `dataUrl: 'data:image/svg+xml;base64,...'`). `cardProgress` pour ~60 % des cartes, `dailyActivity` sur les 10 derniers jours.

- [ ] **Step 4: Implémenter `loadDemoData` / `removeDemoData`.**

- [ ] **Step 5: Run** `npx vitest run src/db` — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(db): realistic chemistry/medicine demo dataset with load and remove"`

---

### Task 6: Layout 5 onglets, routage hash, thème clair/sombre/système

**Files:**
- Create: `src/router.tsx`, `src/components/layout/AppLayout.tsx`, `Sidebar.tsx`, `BottomBar.tsx`, `navItems.ts`, `theme.ts`, `src/hooks/useMediaQuery.ts`, `src/hooks/useNodeIndex.ts`, `src/pages/DashboardPage.tsx`, `ProgramPage.tsx` (placeholder pour l'instant), `TrainingPage.tsx`, `CreateSharePage.tsx`, `ToolsPage.tsx`, `src/test/renderApp.tsx`
- Modify: `src/main.tsx`, `index.html`
- Delete: `src/App.tsx`, `src/App.test.tsx`
- Test: `src/components/layout/layout.test.tsx`, `src/components/layout/theme.test.ts`

**Interfaces:**
- Consumes: `getSettings`, `updateSettings` (Task 2) ; `buildNodeIndex` (Task 3).
- Produces:
  - `NAV_ITEMS: { to: string; label: string; icon: LucideIcon }[]` = `/` Accueil (`House`), `/programme` Programme (`ListTree`), `/entrainement` Entraînement (`GraduationCap`), `/creer` Créer & Partager (`Share2`), `/outils` Outils (`Wrench`)
  - `routes: RouteObject[]` (layout + `index`, `programme`, `programme/:nodeId`, `entrainement`, `creer`, `outils`) ; `main.tsx` utilise `createHashRouter(routes)`
  - `renderApp(path: string): ReturnType<typeof render> & { router: ReturnType<typeof createMemoryRouter> }` (test : `createMemoryRouter(routes, { initialEntries: [path] })` + `RouterProvider`)
  - `resolveTheme(pref: ThemePreference, systemDark: boolean): 'light' | 'dark'`
  - `applyTheme(resolved: 'light' | 'dark'): void` (bascule la classe `dark` sur `<html>`)
  - `setThemePreference(pref: ThemePreference): Promise<void>` (écrit `appSettings.theme` **et** `localStorage['reviso-theme']`, puis applique)
  - `useThemeSync(): void` (dans `AppLayout` : applique le thème des réglages, suit `prefers-color-scheme` quand `system`)
  - `useMediaQuery(query: string): boolean`
  - `useNodeIndex(): NodeIndex | undefined` (`useLiveQuery(() => db.hierarchyNodes.toArray())` → `buildNodeIndex`)

- [ ] **Step 1: Écrire les tests en échec**

```ts
// theme.test.ts
test.each([
  ['light', true, 'light'], ['dark', false, 'dark'],
  ['system', true, 'dark'], ['system', false, 'light'],
])('resolveTheme(%s, %s) = %s', (p, sys, out) => expect(resolveTheme(p as ThemePreference, sys)).toBe(out));
test('setThemePreference persiste en base et en localStorage', async () => {
  await setThemePreference('dark');
  expect((await getSettings()).theme).toBe('dark');
  expect(localStorage.getItem('reviso-theme')).toBe('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
});

// layout.test.tsx
test('les 5 onglets sont présents dans l\'ordre', () => {
  renderApp('/');
  const nav = screen.getAllByRole('navigation')[0];
  expect(within(nav).getAllByRole('link').map(l => l.textContent)).toEqual(
    ['Accueil','Programme','Entraînement','Créer & Partager','Outils']);
});
test('cliquer sur Outils affiche la page Outils', async () => { /* heading 'Outils' */ });
test('aucun bouton ni lien d\'administration / connexion', () => {
  renderApp('/');
  expect(screen.queryByText(/admin|connexion|se connecter/i)).toBeNull();
});
```

- [ ] **Step 2: Run** `npx vitest run src/components/layout` — Expected: FAIL.

- [ ] **Step 3: Implémenter le layout.** `Sidebar` : `hidden lg:flex`, pliable (icônes seules), état dans `localStorage['reviso-sidebar-collapsed']`. `BottomBar` : `lg:hidden`, fixée en bas, 5 icônes + libellé court, `padding-bottom: env(safe-area-inset-bottom)`. Les deux utilisent `NavLink` et `NAV_ITEMS`. `<Outlet/>` au centre. Pages placeholder : titre + phrase « Disponible en Phase N » (Entraînement → 3, Créer & Partager → 5, Accueil → 4 ; Outils contient déjà la section Apparence en Task 9).

- [ ] **Step 4: Anti-flash** — dans `index.html`, script inline **avant** le bundle : lit `localStorage['reviso-theme']` (défaut `system`), résout avec `matchMedia('(prefers-color-scheme: dark)')`, ajoute `dark` à `<html>`. Ajouter `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `lang="fr"`, `<title>Reviso</title>`.

- [ ] **Step 5: Run** `npx vitest run` puis `npm run build` — Expected: PASS / build OK.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(layout): 5-tab responsive layout, hash routing and theme"`

---

### Task 7: PWA hors-ligne, mises à jour, persistance, conseil iOS

**Files:**
- Create: `pwa-assets.config.ts`, `public/icons/icon.svg`, `src/components/layout/UpdateBanner.tsx`, `src/components/layout/IosInstallHint.tsx`, `src/lib/platform.ts`, `src/test/pwaRegisterMock.ts`
- Modify: `vite.config.ts`, `tsconfig.app.json` (types `vite-plugin-pwa/react`), `src/main.tsx`, `src/components/layout/AppLayout.tsx`
- Test: `src/lib/platform.test.ts`, `src/components/layout/banners.test.tsx`

**Interfaces:**
- Consumes: événement `'reviso:db-outdated'` (Task 2).
- Produces:
  - `shouldShowIosInstallHint(env: { userAgent: string; maxTouchPoints: number; standalone: boolean; dismissed: boolean }): boolean`
  - `requestPersistentStorage(): Promise<boolean>` (`navigator.storage?.persist?.()`, `false` si indisponible ou en erreur)
  - `<UpdateBanner/>`, `<IosInstallHint/>` montés dans `AppLayout`

- [ ] **Step 1: Écrire les tests en échec**

```ts
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ipadOS = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
test.each([
  ['iPhone Safari non installé', { userAgent: iphone, maxTouchPoints: 5, standalone: false, dismissed: false }, true],
  ['iPadOS (UA Macintosh + tactile)', { userAgent: ipadOS, maxTouchPoints: 5, standalone: false, dismissed: false }, true],
  ['Mac de bureau', { userAgent: ipadOS, maxTouchPoints: 0, standalone: false, dismissed: false }, false],
  ['iPhone installé', { userAgent: iphone, maxTouchPoints: 5, standalone: true, dismissed: false }, false],
  ['masqué par l\'utilisateur', { userAgent: iphone, maxTouchPoints: 5, standalone: false, dismissed: true }, false],
])('shouldShowIosInstallHint — %s', (_l, env, out) => expect(shouldShowIosInstallHint(env)).toBe(out));

test('UpdateBanner affiche « Nouvelle version disponible » quand needRefresh', () => { /* mock needRefresh=true → bouton « Recharger » */ });
test('UpdateBanner apparaît sur reviso:db-outdated', () => { /* dispatch event → texte visible */ });
```

- [ ] **Step 2: Run** `npx vitest run src/lib src/components/layout/banners.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Configurer `vite-plugin-pwa`** dans `vite.config.ts` :

```ts
VitePWA({
  registerType: 'prompt',
  includeAssets: ['icons/*.png', 'icons/icon.svg'],
  manifest: {
    name: 'Reviso', short_name: 'Reviso', lang: 'fr',
    description: 'Révisions universitaires hors-ligne (chimie, médecine, sciences)',
    display: 'standalone', start_url: APP_BASE, scope: APP_BASE,
    theme_color: '#111827', background_color: '#ffffff',
    icons: [ /* 192, 512, 512 maskable générés */ ],
  },
  workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webp,woff,woff2,ttf}'] },
})
```
Alias Vitest : `'virtual:pwa-register/react'` → `src/test/pwaRegisterMock.ts` (exporte `useRegisterSW` contrôlable). Générer les icônes : `public/icons/icon.svg` (monogramme « R » sobre), `pwa-assets.config.ts` (preset `minimal2023Preset`, images `public/icons/icon.svg`), script `"generate-pwa-assets": "pwa-assets-generator"` ; ajouter dans `index.html` `<link rel="apple-touch-icon" href="%BASE_URL%icons/apple-touch-icon-180x180.png">`.

- [ ] **Step 4: Implémenter** `UpdateBanner` (« Nouvelle version disponible » + bouton « Recharger » → `updateServiceWorker(true)` ; sur `reviso:db-outdated` : même bandeau, bouton → `location.reload()`), `IosInstallHint` (texte : « Sur iPhone/iPad, installe Reviso pour protéger tes données : touche Partager puis « Sur l'écran d'accueil ». », bouton fermer → `localStorage['reviso-ios-hint-dismissed']='1'`), appel `requestPersistentStorage()` dans `main.tsx`.

- [ ] **Step 5: Run** `npx vitest run` puis `npm run generate-pwa-assets && npm run build` — Expected: PASS ; `dist/sw.js` et `dist/manifest.webmanifest` existent ; `grep '"start_url":"/reviso/"' dist/manifest.webmanifest` trouve une ligne.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(pwa): offline service worker, update prompt, persistence and iOS install hint"`

---

### Task 8: Écran de nœud partagé + navigation mobile par niveaux

**Files:**
- Create: `src/components/common/Modal.tsx`, `Switch.tsx`, `ConfirmDialog.tsx`, `LoadDemoButton.tsx`, `src/components/program/labels.ts`, `NodeScreen.tsx`, `NodeRow.tsx`, `NodeActionsMenu.tsx`, `NameDialog.tsx`, `ColorDialog.tsx`, `ExamDateDialog.tsx`, `DeleteNodeDialog.tsx`, `Breadcrumb.tsx`
- Modify: `src/pages/ProgramPage.tsx`
- Test: `src/components/program/labels.test.ts`, `src/components/program/NodeScreen.test.tsx`

**Interfaces:**
- Consumes: dépôt Task 4, `loadDemoData` Task 5, `useNodeIndex`/`useMediaQuery`/`renderApp` Task 6, moteur Task 3.
- Produces:
  - `NODE_TYPE_LABEL: Record<NodeType, string>` (Année, Semestre, Matière, Chapitre, Sous-chapitre) et `NODE_TYPE_PLURAL` (années, semestres, matières, chapitres, sous-chapitres)
  - `formatDeletionImpact(name: string, impact: DeletionImpact): string`
  - `SUBJECT_COLORS: string[]` (8 teintes hex sobres) ; couleur par défaut d'une nouvelle matière = `SUBJECT_COLORS[nbFrères % 8]` (appliquée via `updateNode` juste après `createNode`)
  - `<NodeScreen nodeId={string | null} index={NodeIndex} showArchived={boolean} onNavigate={(id: string | null) => void} />`
  - `<LoadDemoButton/>` (libellé « Charger un exemple », rendu seulement si `hierarchyNodes` est vide)
  - `ProgramPage` : lit `:nodeId`, état `showArchived` (`localStorage['reviso-show-archived']`), case « Afficher archivés » ; mobile (`!useMediaQuery('(min-width: 1024px)')`) → `Breadcrumb` + `NodeScreen` plein écran ; `onNavigate(id)` → `navigate(id ? '/programme/'+id : '/programme')`.

- [ ] **Step 1: Écrire les tests en échec**

```ts
// labels.test.ts
test('formatDeletionImpact pluriels et singuliers', () => {
  expect(formatDeletionImpact('Biochimie', { descendants: { year:0, semester:0, subject:0, chapter:4, subchapter:12 }, cards:87, studySheets:0, questions:0 }))
    .toBe('Supprimer « Biochimie » ? 4 chapitres, 12 sous-chapitres, 87 cartes seront supprimés définitivement.');
  expect(formatDeletionImpact('S3', { descendants: { year:0, semester:0, subject:1, chapter:1, subchapter:0 }, cards:1, studySheets:1, questions:2 }))
    .toBe('Supprimer « S3 » ? 1 matière, 1 chapitre, 1 carte, 1 fiche de synthèse, 2 questions seront supprimés définitivement.');
  expect(formatDeletionImpact('Vide', { descendants: { year:0, semester:0, subject:0, chapter:0, subchapter:0 }, cards:0, studySheets:0, questions:0 }))
    .toBe('Supprimer « Vide » définitivement ?');
});

// NodeScreen.test.tsx (via renderApp, matchMedia mobile = false par défaut)
test('état vide : « Charger un exemple » et « + Année »', async () => { /* les deux boutons visibles */ });
test('créer une année ; bouton Créer désactivé tant que le nom est vide', async () => {
  // clic « + Année » → champ vide → bouton « Créer » disabled ; saisir « L2 » → Enter → ligne « L2 » visible
});
test('ouvrir un élément navigue vers son niveau et affiche le fil d\'Ariane', async () => { /* L2 › S3 */ });
test('couper « Vu en cours » d\'un chapitre affiche ses sous-chapitres « En pause »', async () => {});
test('un élément archivé est masqué, puis visible grisé avec « Archivé » si « Afficher archivés »', async () => {});
test('Désarchiver depuis le menu ⋯ le rend à nouveau visible', async () => {});
test('URL vers un id inconnu → « Élément introuvable » + « Retour au programme »', async () => {
  renderApp('/programme/inexistant');
  expect(await screen.findByText('Élément introuvable')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Retour au programme' })).toBeInTheDocument();
});
test('supprimer le nœud affiché confirme avec les comptes puis revient au parent', async () => {
  // sur /programme/<semestre> : ⋯ → Supprimer → texte formatDeletionImpact → Confirmer → URL /programme/<année>
});
test('Charger un exemple remplit le programme et disparaît', async () => {});
```

- [ ] **Step 2: Run** `npx vitest run src/components/program` — Expected: FAIL.

- [ ] **Step 3: Implémenter les primitives** `Modal` (portail, `Échap` ferme, focus sur le premier champ), `Switch` (`role="switch"`, `aria-checked`, libellé « Vu en cours »), `ConfirmDialog`.

- [ ] **Step 4: Implémenter `NodeScreen`.** En-tête : nom, pastille couleur (matière), date d'examen `J-XX`/date courte (semestre, matière), badges « Archivé » / « En pause » d'après `getNodeEffectiveState`, `Switch` « Vu en cours » (chapitre / sous-chapitre), `NodeActionsMenu` (`Renommer`, `Couleur` si matière, `Date d'examen` si semestre/matière, `Archiver`|`Désarchiver`, `Supprimer`). Liste : enfants via `getChildren`, filtrés si `!showArchived` (masquer `archived || archivedInherited`), chaque `NodeRow` cliquable (→ `onNavigate`), avec son switch, ses badges, le nombre d'enfants (« 3 sous-ch. »), son menu. Bouton `+ {NODE_TYPE_LABEL[CHILD_TYPE[type]]}` absent sous un sous-chapitre. Racine (`nodeId === null`) : liste des années, `+ Année`, `LoadDemoButton`. Nœud introuvable : « Élément introuvable » + lien « Retour au programme ». Après suppression : `onNavigate(parentId)` si le nœud supprimé est le nœud affiché ou l'un de ses ancêtres (comparer avec `getAncestors`). Erreurs `HierarchyError` affichées sous le champ du dialogue.

- [ ] **Step 5: Run** `npx vitest run` — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(program): shared node screen, mobile drill-down, archive, seen-in-class, delete"`

---

### Task 9: Desktop arbre + panneau, glisser-déposer, Outils (thème, retirer l'exemple), Accueil

**Files:**
- Create: `src/components/program/ProgramTree.tsx`
- Modify: `src/components/program/NodeScreen.tsx` (liste triable), `src/pages/ProgramPage.tsx`, `src/pages/ToolsPage.tsx`, `src/pages/DashboardPage.tsx`
- Test: `src/components/program/ProgramTree.test.tsx`, `src/pages/ToolsPage.test.tsx`

**Interfaces:**
- Consumes: `moveNode`, `updateNode` (Task 4), `removeDemoData` (Task 5), `setThemePreference` (Task 6), `NodeScreen`, `LoadDemoButton` (Task 8).
- Produces:
  - `<ProgramTree index={NodeIndex} selectedId={string | null} showArchived={boolean} onSelect={(id: string | null) => void} />` — ligne : chevron, pastille couleur, nom, grisé + badge si archivé/en pause ; dépliage local, **ancêtres de `selectedId` dépliés automatiquement** ; double-clic → renommage inline (`Entrée` valide via `updateNode` — si le nom est vide/espaces, annule sans appel DB ; `Échap` annule).
  - `ProgramPage` desktop : grille `[ProgramTree 320px | NodeScreen]`, en-tête « Programme » + `+ Année` + case « Afficher archivés ».
  - Liste des enfants de `NodeScreen` triable avec `@dnd-kit/sortable` (`PointerSensor` avec `activationConstraint: { distance: 5 }`, `TouchSensor` avec `delay: 200, tolerance: 5`, `KeyboardSensor`) via une poignée `GripVertical` ; `onDragEnd` → `moveNode(active.id, over.id)`. Le glisser-déposer vit dans la liste (desktop et mobile), pas dans l'arbre.

- [ ] **Step 1: Écrire les tests en échec**

```ts
test('desktop : sélectionner dans l\'arbre affiche le détail à droite et met à jour l\'URL', async () => {
  // matchMedia mocké (min-width:1024px) → true ; démo chargée ; clic « Biochimie » dans l'arbre
  // → panneau : heading « Biochimie » ; router.state.location.pathname === '/programme/<id>'
});
test('desktop : ouvrir /programme/<sous-chapitre> déplie ses ancêtres dans l\'arbre', async () => {});
test('desktop : double-clic renomme en ligne', async () => {});
test('la poignée de réorganisation est présente sur chaque enfant', async () => {
  // getAllByRole('button', { name: /Réorganiser/ }).length === nombre d'enfants visibles
});
// ToolsPage.test.tsx
test('sélecteur de thème Clair / Sombre / Système', async () => { /* clic « Sombre » → html.dark */ });
test('« Retirer l\'exemple » visible seulement si l\'exemple est chargé, et le retire après confirmation', async () => {});
```
(Le comportement de `moveNode` est déjà couvert en Task 4 ; on ne simule pas le drag pointer en jsdom.)

- [ ] **Step 2: Run** `npx vitest run src/components/program/ProgramTree.test.tsx src/pages` — Expected: FAIL.

- [ ] **Step 3: Implémenter `ProgramTree`, la liste triable, la vue desktop de `ProgramPage`.**

- [ ] **Step 4: Implémenter `ToolsPage`** (section « Apparence » : contrôle segmenté Clair / Sombre / Système → `setThemePreference` ; section « Exemple » : bouton « Retirer l'exemple » si `demoRootIds.length > 0`, `ConfirmDialog` « Retirer les données d'exemple ? Tes propres éléments sont conservés. ») et `DashboardPage` (titre « Accueil », `LoadDemoButton` si base vide, sinon phrase « Le tableau de bord arrive en Phase 4 »).

- [ ] **Step 5: Run** `npx vitest run` puis `npm run build` — Expected: PASS / build OK.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(program): desktop tree with detail panel, drag reorder, tools and dashboard"`

---

### Task 10: Vérification finale de la Phase 1

**Files:**
- Aucun nouveau fichier (corrections éventuelles seulement).

- [ ] **Step 1: Tests et build** — Run: `npx vitest run && npm run build` — Expected: tous les tests PASS, build sans erreur ni avertissement TypeScript.

- [ ] **Step 2: Garde-fous terminologiques** — Run: `grep -rni "sangsue" src index.html; grep -rniE "admin|login|connexion" src --include=*.tsx` — Expected: aucune sortie.

- [ ] **Step 3: Vérification manuelle hors-ligne** — `npm run preview`, ouvrir `http://localhost:4173/reviso/` dans Chrome : DevTools → Application → Service Worker actif, Manifest « Reviso » sans erreur ; « Charger un exemple » ; passer en Offline (Network) et recharger → l'appli et le programme s'affichent ; naviguer `#/programme/<id>` puis bouton retour → niveau parent ; vue mobile (≤ 1023 px) → barre inférieure + navigation par niveaux ; thème Sombre puis rechargement sans flash.

- [ ] **Step 4: Commit éventuel des corrections** — `git add -A && git commit -m "fix: phase 1 verification fixes"` (seulement si des changements).

- [ ] **Step 5: Résumé** — Rédiger pour le propriétaire un court résumé de ce qui est prêt et de ce qui attend la Phase 2.
