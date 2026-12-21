# Reviso Phase 3 — Moteur FSRS & Les 4 Modes d'Entraînement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implémenter le moteur de répétition espacée `ts-fsrs` (plafond quotidien, lissage de retard, `Points faibles`), les barèmes QCM médecine / QCS, la détection des annales (« Tombé X× »), les écrans plein écran `StudySession` (`#/session`, raccourcis clavier complets) et `ExamSessionPage` (`#/examen`), les 4 modes dans l'onglet **Entraînement**, ainsi que les lancements *« Réviser »* et réglages FSRS/barèmes dans **Programme**, **Outils** et **Accueil**.

**Architecture:** Moteur 100 % pur et découplé dans `src/engine/` (`fsrs.ts`, `grading.ts`, `annales.ts`, `sessionQueue.ts`) + dépôt transactionnel `src/db/reviews.ts` (aucune migration de version Dexie : uniquement deux champs optionnels non indexés sur `CardProgress` et `AppSettings`). Les sessions plein écran vivent sur deux routes sœurs d'`AppLayout` (`#/session` et `#/examen`) et réutilisent le `CardViewer` de Phase 2 enrichi d'un handle impératif (`triggerPrimaryAction`) et du mode contrôlé sur `QcmView`.

**Tech Stack:** Stack Phase 1–2 inchangée (Vite 8, React 19, TypeScript, Tailwind CSS v4, Dexie 4 + `dexie-react-hooks`, `ts-fsrs@5.4.2`, `katex` 0.19, `lucide-react`, `react-router` 8, Vitest + jsdom + Testing Library + `fake-indexeddb`, Oxlint). Aucune nouvelle dépendance npm requise.

**Spec:** [`docs/superpowers/specs/2026-12-21-reviso-phase3-design.md`](../specs/2026-12-21-reviso-phase3-design.md) et [`SPEC.md`](../../../SPEC.md) (§3.3, §3.4, §4.2, §4.3, §4.5, §5, §6).

## Global Constraints

- Aucun backend, aucun compte utilisateur, aucun bouton d'administration, aucun CDN externe.
- Terminologie unique **`Points faibles`** dans le code, les commentaires et l'UI ; le mot « sangsue » ne doit jamais apparaître (hors `RESERVED_TAGS` et tests négatifs Phase 2). Ne jamais écrire `Points faibles` dans `Card.tags` : ce statut vit exclusivement sur `CardProgress.isWeakPoint`.
- Schéma Dexie v1 inchangé (`src/db/database.ts`) ; ne jamais requêter de champs booléens via `.where()` dans Dexie (filtrer en mémoire).
- Dates journalières (`DailyActivity.date`, début/fin de journée) calculées en **heure locale** (`YYYY-MM-DD`).
- Session du jour : strictement filtrée par `isCardEligible` (exclut tout nœud archivé aux 5 niveaux et toute pause `seenInClass === false` aux 3 niveaux).
- `ts-fsrs` épinglé à `5.4.2` (`learning_steps` inclus dans `CardProgress`).
- Design sobre type Notion / Apple Notes, thème Clair / Sombre, responsive desktop (`>= 1024px`) et mobile.
- `npx vitest run`, `npm run build` et `npm run lint` passent sans erreur ni avertissement à la fin de chaque tâche.

## Review Focus

1. **QCM laissé vide (`selectedOptionIds = []`) ou examen expiré à `00:00`** → note strictement `0 / 1 pt` (jamais de points partiels gratuits), et auto-soumission exécutée une seule fois sans doublon dans `studySessions` / `dailyActivity`. Testé en Task 2 et Task 6.
2. **Raccourcis clavier `StudySession` pendant une modale/tiroir (`E`, `F`, `Q`, ajout d'indice) ou dans un champ texte** → `Espace`, `1–4`, `H`, `E`, `F`, `Q` sont strictement ignorés tant qu'un contrôle de saisie ou un panneau est ouvert ; `Échap` ferme uniquement le panneau actif. Testé en Task 5.
3. **Plafond quotidien de nouvelles cartes avec introductions antérieures dans la journée** → `countIntroducedToday` compte les `firstReviewedAt` du jour local sur toute la base (global + par matière), et une carte révisée plusieurs fois aujourd'hui ne compte qu'une fois. Testé en Task 1 et Task 3.
4. **Erreurs d'examen blanc incluant une carte en pause (`seenInClass = false`)** → `sendExamErrorsToReview` ne modifie jamais `seenInClass`, retourne `{ scheduledCount, pausedCount }`, affiche un avertissement explicite, et *« Réviser mes erreurs maintenant »* ouvre la session sur toutes les erreurs. Testé en Task 3 et Task 6.
5. **Re-mise en file intra-session (`requeueInSession`) et édition sur place (`E`)** → une carte notée *À revoir (1)* est réinsérée plus loin (plafonnée à 5 re-mises/carte pour éviter toute boucle infinie) et une modification via `E` rafraîchit immédiatement la carte sans perdre la file. Testé en Task 5.

---

## File Structure

```
src/types/progress.ts                          # (modifié) firstReviewedAt?: string
src/types/settings.ts                          # (modifié) overdueSmoothingThreshold?: number
src/types/session.ts                           # StudySessionConfig, ExamSessionConfig
src/types/index.ts                             # (modifié) export types session
src/db/settings.ts                             # (modifié) overdueSmoothingThreshold=20 + transaction rw
src/db/hierarchy.ts                            # (modifié) updateNode accepte customGradingScale
src/db/reviews.ts                              # recordCardReview, smoothOverdueCards, sendExamErrorsToReview, logReviewSession
src/engine/fsrs.ts                             # wrapper ts-fsrs@5.4.2, preview, applyReview, dates locales, plafond, lissage
src/engine/grading.ts                          # gradeQcm, gradeQcs, resolveCardGradingScale, computeExamSummary, validateGradingScale
src/engine/annales.ts                          # isAnnaleTag, extractAnnaleYear, countAnnalesByNode, getAvailableAnnaleYears
src/engine/sessionQueue.ts                     # buildDailyQueue, buildExamQueue, buildTargetedQueue, buildGuidedQueue, buildScopeOptions
src/components/cards/{QcmView,OcclusionView,GuidedView,CardViewer}.tsx  # (modifiés) CardViewerHandle + mode contrôlé QCM
src/components/session/{RatingBar,SessionSidePanels}.tsx
src/pages/StudySession.tsx                     # route #/session plein écran + raccourcis clavier
src/pages/ExamSessionPage.tsx                  # route #/examen plein écran + bilan /20
src/components/training/{ScopeSelect,SmoothOverdueModal,DailyModeTab,ExamModeTab,TargetedModeTab,GuidedModeTab}.tsx
src/pages/TrainingPage.tsx                     # (modifié) 4 sous-onglets Entraînement
src/components/program/GradingScaleDialog.tsx
src/components/program/{NodeActionsMenu,NodeRow,NodeScreen}.tsx  # (modifiés) bouton Réviser, Tombé X×, Barème QCM
src/pages/ToolsPage.tsx                        # (modifié) réglages FSRS + barème QCM par défaut
src/pages/DashboardPage.tsx                    # (modifié) bloc compact Session du jour
src/router.tsx                                 # (modifié) routes #/session et #/examen hors AppLayout
```

---

### Task 1: Types optionnels + Moteur FSRS pur (`src/engine/fsrs.ts`)

**Files:**
- Modify: `src/types/progress.ts`, `src/types/settings.ts`, `src/db/settings.ts`
- Create: `src/engine/fsrs.ts`
- Test: `src/engine/fsrs.test.ts`

**Interfaces:**
- Consumes: `CardProgress`, `AppSettings`, `Card`, `NodeIndex` (`src/types/`, `src/engine/hierarchy.ts`), `ts-fsrs@5.4.2` (`fsrs`, `generatorParameters`, `createEmptyCard`, `Rating`, `State`)
- Produces (`src/engine/fsrs.ts`):
  - `export type FsrsGrade = 1 | 2 | 3 | 4`
  - `export interface RatingPreview { grade: FsrsGrade; label: string; nextDue: string; intervalMs: number; intervalLabel: string }`
  - `export interface ApplyReviewResult { progress: CardProgress; requeueInSession: boolean }`
  - `export interface SmoothedDueUpdate { cardId: string; newDue: string; dayOffset: number }`
  - `export const INTRA_SESSION_WINDOW_MS = 20 * 60 * 1000`
  - `export const DEFAULT_OVERDUE_THRESHOLD = 20`
  - `export function clampRetention(value: number): number` (borne dans `[0.7, 0.97]`, repli `0.9` si non fini)
  - `export function toLocalDateKey(date: Date): string` (`YYYY-MM-DD` local)
  - `export function startOfLocalDay(date: Date): Date`
  - `export function endOfLocalDay(date: Date): Date`
  - `export function formatIntervalLabel(intervalMs: number): string`
  - `export function progressToFsrsCard(progress: CardProgress | null, now: Date): FsrsCard`
  - `export function previewRatings(progress: CardProgress | null, retention: number, now: Date): RatingPreview[]`
  - `export function applyReview(cardId: string, progress: CardProgress | null, grade: FsrsGrade, retention: number, now: Date): ApplyReviewResult`
  - `export function isDueToday(progress: CardProgress, now: Date): boolean`
  - `export function isOverdue(progress: CardProgress, now: Date): boolean`
  - `export function countIntroducedToday(progressList: CardProgress[], cardsById: Map<string, Card>, index: NodeIndex, now: Date): { global: number; bySubject: Map<string, number> }`
  - `export function computeSmoothedDueDates(overdueList: CardProgress[], days: number, now: Date): SmoothedDueUpdate[]`

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/fsrs.test.ts`**

```ts
// src/engine/fsrs.test.ts
// Couvrir :
// 1. toLocalDateKey / startOfLocalDay / endOfLocalDay en heure locale (incl. 00:05 et 23:55)
// 2. formatIntervalLabel : 30s -> '< 1 min', 10m -> '10 min', 2h -> '2 h', 4j -> '4 j', 45j -> '2 mois' (ou >=1 mois), 400j -> '1,1 an', 730j -> '2 ans'
// 3. previewRatings(null, 0.9, now) renvoie 4 entrées ordonnées [1, 2, 3, 4] avec libellés 'À revoir', 'Difficile', 'Bien', 'Facile' et dates ISO croissantes/cohérentes
// 4. applyReview sur nouvelle carte : crée firstReviewedAt = now.toISOString(), totalAttempts = 1, correctAttempts = 1 pour Bien (3) et 0 pour À revoir (1), requeueInSession = true pour À revoir (1)
// 5. applyReview sur carte Review avec lapses = 2 puis note À revoir (1) : lapses passe à 3 et isWeakPoint passe à true ; une révision ultérieure réussie conserve firstReviewedAt et isWeakPoint = true
// 6. countIntroducedToday : compte uniquement firstReviewedAt du jour local, globalement et par matière ; une carte notée 2 fois aujourd'hui (reps=2) ne compte qu'une fois
// 7. isDueToday / isOverdue : due hier -> overdue=true & dueToday=true ; due aujourd'hui 18h -> overdue=false & dueToday=true ; due demain 00:00 -> false/false
// 8. computeSmoothedDueDates : 7 cartes en retard lissées sur 3 jours -> triées par due croissant (plus anciennes à dayOffset=0 avec due=now), répartition équilibrée [3, 2, 2] ou [2, 3, 2] (±1), refuse days < 2 ou > 14
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/fsrs.test.ts`
Expected: FAIL (module `src/engine/fsrs` introuvable).

- [ ] **Step 3: Mettre à jour les types & `src/db/settings.ts`, puis implémenter `src/engine/fsrs.ts`**

- `src/types/progress.ts` : ajouter `firstReviewedAt?: string;`.
- `src/types/settings.ts` : ajouter `overdueSmoothingThreshold?: number;`.
- `src/db/settings.ts` : ajouter `overdueSmoothingThreshold: 20` à `DEFAULT_SETTINGS`, et exécuter `updateSettings` dans `db.transaction('rw', db.appSettings, async () => { ... })`.
- `src/engine/fsrs.ts` : implémenter toutes les fonctions listées dans **Interfaces** avec `ts-fsrs@5.4.2` (`enable_fuzz: true`, `enable_short_term: true`). Pour `computeSmoothedDueDates`, attribuer `dayOffset = Math.floor((idx * days) / total)` après tri par `(due asc, cardId asc)`.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/fsrs.test.ts && npm run lint && npm run build`
Expected: PASS (0 erreur).

- [ ] **Step 5: Commit**

```bash
git add src/types/progress.ts src/types/settings.ts src/db/settings.ts src/engine/fsrs.ts src/engine/fsrs.test.ts
git commit -m "feat(phase3): add pure FSRS engine and transactional settings"
```

---

### Task 2: Moteurs purs Barèmes QCM/QCS (`src/engine/grading.ts`) & Annales (`src/engine/annales.ts`)

**Files:**
- Create: `src/engine/grading.ts`, `src/engine/annales.ts`
- Test: `src/engine/grading.test.ts`, `src/engine/annales.test.ts`

**Interfaces:**
- Consumes: `Card`, `QcmOption`, `QcmGradingScale`, `AppSettings`, `NodeIndex` (`src/types/`, `src/engine/hierarchy.ts`)
- Produces (`src/engine/grading.ts`):
  - `export const DEFAULT_QCM_GRADING_SCALE: QcmGradingScale = { zeroErrors: 1, oneError: 0.5, twoErrors: 0.2, threeOrMore: 0 }`
  - `export interface GradeResult { score: number; maxScore: 1; errors: number; falsePositives: number; missedCorrects: number; isPerfect: boolean }`
  - `export interface ExamGradedItem { card: Card; selectedOptionIds: string[]; result: GradeResult }`
  - `export interface ExamSummary { totalScore: number; maxScore: number; scoreOutOf20: number; answeredCount: number; perfectCount: number; partialCount: number; zeroCount: number; failedCardIds: string[] }`
  - `export function validateGradingScale(scale: QcmGradingScale): string | null`
  - `export function gradeQcm(options: QcmOption[], selectedOptionIds: string[], scale?: QcmGradingScale): GradeResult`
  - `export function gradeQcs(options: QcmOption[], selectedOptionIds: string[]): GradeResult`
  - `export function gradeCardAnswer(card: Pick<Card, 'type' | 'options'>, selectedOptionIds: string[], scale?: QcmGradingScale): GradeResult`
  - `export function resolveCardGradingScale(card: Pick<Card, 'chapterId'>, index: NodeIndex, settings: Pick<AppSettings, 'defaultQcmGradingScale'>): QcmGradingScale`
  - `export function computeExamSummary(items: ExamGradedItem[]): ExamSummary`
- Produces (`src/engine/annales.ts`):
  - `export function isAnnaleTag(tag: string): boolean`
  - `export function extractAnnaleYear(tag: string): string | null`
  - `export function isAnnaleCard(card: Pick<Card, 'tags'>): boolean`
  - `export function getCardAnnaleYears(card: Pick<Card, 'tags'>): string[]`
  - `export function countAnnalesByNode(cards: Card[], index: NodeIndex, options?: { includeArchived?: boolean }): Map<string, number>`
  - `export function getAvailableAnnaleYears(cards: Card[]): string[]`

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/grading.test.ts` et `src/engine/annales.test.ts`**

```ts
// src/engine/grading.test.ts
// Couvrir :
// 1. gradeQcm : 0 faute -> 1, 1 faute (oubli ou faux positif) -> 0.5, 2 fautes -> 0.2, 3+ fautes -> 0
// 2. Review Focus #1 : gradeQcm avec selectedOptionIds = [] sur QCM à 1 ou 2 réponses vraies -> score === 0, isPerfect === false, missedCorrects === nbVraies
// 3. gradeQcm avec barème personnalisé (ex. 1 / 0.6 / 0.2 / 0)
// 4. gradeQcs : exactement la bonne option -> 1/isPerfect=true ; mauvaise, vide ou multiple -> 0/isPerfect=false
// 5. resolveCardGradingScale : utilise subject.customGradingScale si défini, sinon settings.defaultQcmGradingScale
// 6. computeExamSummary : note /20 arrondie à 2 décimales, answeredCount (uniquement questions avec >=1 sélection), perfectCount / partialCount / zeroCount, failedCardIds inclut toute carte avec !isPerfect
// 7. validateGradingScale : refuse NaN, hors [0,1], ou ordre non décroissant (ex. oneError > zeroErrors)

// src/engine/annales.test.ts
// Couvrir :
// 1. isAnnaleTag : 'Annale 2025', 'annales 2024', 'ANNALE', 'Annale Session 2 2023' -> true ; 'Canal', 'Mécanisme' -> false
// 2. extractAnnaleYear : 'Annale 2025' -> '2025', 'Annale' -> null
// 3. countAnnalesByNode : remonte subchapter -> chapter -> subject -> semester -> year ; exclut les branches archivées par défaut mais compte les cartes en pause (seenInClass: false) non archivées
// 4. getAvailableAnnaleYears : tri décroissant dédoublonné ['2025', '2024']
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/grading.test.ts src/engine/annales.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/grading.ts` et `src/engine/annales.ts`**

Suivre les signatures exactes et la règle copie blanche (`selectedSet.size === 0 → score = 0`) de la spec §5.2 et §5.3.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/grading.test.ts src/engine/annales.test.ts && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/grading.ts src/engine/grading.test.ts src/engine/annales.ts src/engine/annales.test.ts
git commit -m "feat(phase3): add QCM/QCS grading and annales detection engines"
```

---

### Task 3: Constructeur de files (`src/engine/sessionQueue.ts`), Dépôt `src/db/reviews.ts` & `customGradingScale`

**Files:**
- Create: `src/engine/sessionQueue.ts`, `src/db/reviews.ts`
- Modify: `src/db/hierarchy.ts` (`updateNode` accepte `customGradingScale?: QcmGradingScale | null`)
- Test: `src/engine/sessionQueue.test.ts`, `src/db/reviews.test.ts`

**Interfaces:**
- Consumes: `fsrs.ts`, `annales.ts`, `grading.ts` (`validateGradingScale`), `hierarchy.ts` (`NodeIndex`, `getAncestors`, `isCardEligible`), `db` (`src/db/database.ts`), `newId`, `nowIso`
- Produces (`src/engine/sessionQueue.ts`):
  - `export interface DailyQueueResult { queue: Card[]; dueCards: Card[]; overdueCards: Card[]; newCards: Card[]; totalAvailableNew: number; remainingGlobalNewCap: number }`
  - `export interface ScopeOption { id: string | null; label: string; depth: number; type: NodeType | 'all' }`
  - `export function getCardSubjectId(card: Pick<Card, 'chapterId'>, index: NodeIndex): string | null`
  - `export function isCardArchived(card: Pick<Card, 'chapterId' | 'subchapterId'>, index: NodeIndex): boolean`
  - `export function isCardInScope(card: Pick<Card, 'chapterId' | 'subchapterId'>, scopeNodeId: string | null, index: NodeIndex): boolean`
  - `export function buildScopeOptions(index: NodeIndex): ScopeOption[]` (nœuds non archivés uniquement, triés hiérarchiquement)
  - `export function buildDailyQueue(params: { cards: Card[]; progressMap: Map<string, CardProgress>; index: NodeIndex; settings: AppSettings; scopeNodeId: string | null; now: Date }): DailyQueueResult`
  - `export function buildExamQueue(params: { cards: Card[]; index: NodeIndex; scopeNodeId: string | null; annalesOnly: boolean; annaleYears: string[]; questionCount: number | null; includePaused?: boolean; rng?: () => number }): Card[]`
  - `export function buildTargetedQueue(params: { cards: Card[]; progressMap: Map<string, CardProgress>; index: NodeIndex; scopeNodeId: string | null; tags: string[]; weakPointsOnly: boolean; highYieldOnly: boolean; types: CardType[]; includePaused?: boolean; shuffle?: boolean; rng?: () => number }): Card[]`
  - `export function buildGuidedQueue(params: { cards: Card[]; index: NodeIndex; scopeNodeId: string | null; tags: string[]; includePaused?: boolean }): Card[]`
- Produces (`src/db/reviews.ts`):
  - `export function recordCardReview(params: { cardId: string; grade?: FsrsGrade; updateFsrs: boolean; retention: number; now?: Date }): Promise<{ progress: CardProgress | null; requeueInSession: boolean }>`
  - `export function smoothOverdueCards(cardIds: string[], days: number, now?: Date): Promise<number>`
  - `export function sendExamErrorsToReview(cardIds: string[], index: NodeIndex, now?: Date): Promise<{ scheduledCount: number; pausedCount: number }>`
  - `export function logReviewSession(params: { subjectId?: string; durationSeconds: number; cardsReviewed: number; startedAt: string; endedAt: string; incrementDailyCards?: boolean }): Promise<void>`

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/sessionQueue.test.ts` et `src/db/reviews.test.ts`**

```ts
// src/engine/sessionQueue.test.ts
// Couvrir :
// 1. buildDailyQueue : exclut cartes archivées (tous niveaux) et en pause (seenInClass: false aux 3 niveaux) ; trie dues par due croissant ; respecte plafond global ET plafond par matière en déduisant firstReviewedAt du jour sur TOUTE la base (Review Focus #3)
// 2. buildExamQueue : garde uniquement qcm/qcs hors archivés ; filtre annalesOnly, annaleYears, includePaused ; tronque à questionCount avec rng déterministe
// 3. buildTargetedQueue : combine scope + tags (insensible à la casse) + weakPointsOnly + highYieldOnly (tri Tombé X× décroissant quand !shuffle) + types + includePaused
// 4. buildGuidedQueue : garde uniquement type === 'guided', hors archivés, respecte scope/tags/includePaused

// src/db/reviews.test.ts (avec fake-indexeddb via setup existant)
// Couvrir :
// 1. recordCardReview(updateFsrs: true) : crée puis met à jour cardProgress, incrémente dailyActivity.cardsReviewed, active isWeakPoint dès 3 lapses
// 2. recordCardReview(updateFsrs: false) : ne touche pas à cardProgress mais incrémente dailyActivity.cardsReviewed
// 3. smoothOverdueCards : met à jour uniquement due sur les cartes réellement en retard, conserve stability/difficulty/reps/lapses
// 4. Review Focus #4 : sendExamErrorsToReview crée progress due=now pour cartes nouvelles, met due=now sans modifier lapses pour existantes, ne touche JAMAIS seenInClass, et retourne pausedCount exact
// 5. logReviewSession : ajoute studySessions (mode: 'review'), additionne studySeconds dans dailyActivity ; n'ajoute cardsReviewed à dailyActivity que si incrementDailyCards === true ; ignore sessions vides (<5s & 0 carte)
// 6. updateNode(subjectId, { customGradingScale }) : persiste sur matière, efface avec null, rejette sur chapitre ou barème invalide
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/sessionQueue.test.ts src/db/reviews.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/sessionQueue.ts`, `src/db/reviews.ts` et étendre `updateNode` dans `src/db/hierarchy.ts`**

- Dans `src/db/hierarchy.ts`, ajouter `customGradingScale?: QcmGradingScale | null` au type de `patch` dans `updateNode` : rejeter avec `HierarchyError` si `node.type !== 'subject'` ou si `validateGradingScale(patch.customGradingScale)` renvoie une erreur ; supprimer la propriété si `null`.
- Dans `src/db/reviews.ts`, utiliser des transactions Dexie `rw` explicites.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/sessionQueue.test.ts src/db/reviews.test.ts && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/sessionQueue.ts src/engine/sessionQueue.test.ts src/db/reviews.ts src/db/reviews.test.ts src/db/hierarchy.ts
git commit -m "feat(phase3): add session queue builders, review repository, and subject grading scale"
```

---

### Task 4: Extension de `CardViewer` (`CardViewerHandle`) & `QcmView` contrôlé

**Files:**
- Modify: `src/components/cards/QcmView.tsx`, `src/components/cards/OcclusionView.tsx`, `src/components/cards/GuidedView.tsx`, `src/components/cards/CardViewer.tsx`
- Test: `src/components/cards/CardViewerHandle.test.tsx`

**Interfaces:**
- Produces (`src/components/cards/CardViewer.tsx`):
  - `export interface CardViewerHandle { triggerPrimaryAction: () => boolean }`
  - `CardViewer` converti en `forwardRef<CardViewerHandle, CardViewerProps>` avec nouvelles props optionnelles rétrocompatibles :
    - `qcmSelectedIds?: string[]`
    - `onQcmSelectedIdsChange?: (selectedOptionIds: string[]) => void`
    - `hideSubmitButton?: boolean`
    - `isWeakPoint?: boolean`
- Produces (`QcmView`, `OcclusionView`, `GuidedView`):
  - Chacun accepte un `ref` exposant `{ triggerPrimaryAction: () => boolean }`.
  - `QcmView` accepte `selectedIds?: string[]`, `onSelectedIdsChange?: (ids: string[]) => void`, `hideSubmitButton?: boolean`. Corriger aussi le `<div>` dans `<span>` (ligne ~146) en `<span className="block ...">`.

- [ ] **Step 1: Écrire les tests en échec dans `src/components/cards/CardViewerHandle.test.tsx`**

```tsx
// src/components/cards/CardViewerHandle.test.tsx
// Couvrir :
// 1. flashcard : ref.current.triggerPrimaryAction() révèle le verso et retourne true ; second appel retourne false
// 2. cloze : triggerPrimaryAction() révèle tous les trous et retourne true
// 3. qcm / qcs : coche une option puis triggerPrimaryAction() appelle onQcmSubmit avec les IDs sélectionnés et révèle la correction
// 4. occlusion (one_by_one et all_at_once) : one_by_one dévoile cache 1 puis cache 2 puis passe revealed=true ; all_at_once révèle tout d'un coup
// 5. guided : dévoile étape 1, étape 2, puis solution finale (revealed=true)
// 6. mode examen QCM (hideSubmitButton=true, qcmSelectedIds contrôlé) : le bouton "Valider" n'apparaît pas, cocher appelle onQcmSelectedIdsChange
// 7. isWeakPoint=true affiche le badge "Points faibles" dans l'en-tête
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/components/cards/CardViewerHandle.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Mettre à jour `QcmView.tsx`, `OcclusionView.tsx`, `GuidedView.tsx` et `CardViewer.tsx`**

Garder la rétrocompatibilité totale avec les tests Phase 2 existants (`CardViewer.test.tsx`).

- [ ] **Step 4: Lancer tous les tests cartes + lint + build**

Run: `npx vitest run src/components/cards/ && npm run lint && npm run build`
Expected: PASS (anciens + nouveaux tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/cards/QcmView.tsx src/components/cards/OcclusionView.tsx src/components/cards/GuidedView.tsx src/components/cards/CardViewer.tsx src/components/cards/CardViewerHandle.test.tsx
git commit -m "feat(phase3): add imperative CardViewerHandle and controlled QCM exam mode"
```

---

### Task 5: Interface plein écran `StudySessionPage` (`#/session`) + raccourcis clavier complets

**Files:**
- Create: `src/types/session.ts`, `src/components/session/RatingBar.tsx`, `src/components/session/SessionSidePanels.tsx`, `src/pages/StudySession.tsx`
- Modify: `src/types/index.ts`, `src/router.tsx`
- Test: `src/pages/StudySession.test.tsx`

**Interfaces:**
- Consumes: `CardViewer` + `CardViewerHandle`, `CardEditorModal`, `ConfirmDialog`, `useMediaMap`, `useNodeIndex`, `fsrs.ts` (`previewRatings`), `grading.ts` (`gradeCardAnswer`, `resolveCardGradingScale`), `reviews.ts` (`recordCardReview`, `logReviewSession`), `cards.ts` (`updateCard`)
- Produces (`src/types/session.ts`):
  - `export interface StudySessionConfig { mode: 'daily' | 'targeted' | 'guided'; title: string; cardIds: string[]; updateFsrs: boolean; subjectId?: string; returnTo?: string }`
  - `export interface ExamSessionConfig { title: string; cardIds: string[]; durationMinutes: number | null; hideHint: boolean; subjectId?: string; returnTo?: string }`
- Produces: Route `{ path: 'session', element: <StudySessionPage /> }` dans `src/router.tsx` (hors `AppLayout`).

- [ ] **Step 1: Écrire les tests en échec dans `src/pages/StudySession.test.tsx`**

```tsx
// src/pages/StudySession.test.tsx
// Couvrir :
// 1. Accès direct sans location.state -> affiche état propre avec lien retour vers /entrainement
// 2. Flux FSRS clavier complet : Espace révèle la flashcard, affiche les 4 boutons + intervalles prévisualisés ; touche '3' (Bien) sauvegarde cardProgress + dailyActivity et passe à la carte suivante ; fin de session affiche le résumé et enregistre studySessions
// 3. Flux QCM assisté : cocher option(s) + Espace valide et affiche le bandeau de score ('1 / 1 pt' ou '0,5 / 1 pt · 1 faute') au-dessus des boutons 1-4
// 4. Mode libre (updateFsrs: false) : après révélation, affiche "Carte suivante" (pas 1-4) ; Espace avance et n'écrit pas dans cardProgress
// 5. Review Focus #5 (requeueInSession + édition E) : noter '1' (À revoir) sur une carte réinsère la carte dans la file (plafonné à 5 re-mises) ; touche 'E' ouvre CardEditorModal, enregistrer met à jour immédiatement le texte affiché sans réinitialiser la file
// 6. Ajout d'indice à la volée : touche 'H' sur carte avec indice bascule l'indice ; sur carte sans indice ouvre le champ rapide et enregistre hint via updateCard
// 7. Review Focus #2 : touche 'F' ouvre le panneau Fiche (placeholder Phase 4), 'Q' ouvre le panneau Questions (placeholder Phase 4), 'Échap' ferme le panneau actif ; tant qu'une modale/panneau ou un champ texte est focalisé, Espace et 1-4 sont ignorés
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/StudySession.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `session.ts`, `RatingBar.tsx`, `SessionSidePanels.tsx`, `StudySession.tsx` et ajouter `/session` dans `src/router.tsx`**

Points clés à respecter :
- Guard anti-doublon (`loggedRef`) pour `logReviewSession` à la fin ou sortie anticipée.
- `requeueCountMap` par `cardId` (max `5` re-mises) ; réinsertion à `Math.min(queue.length, currentIndex + 4)`.
- Ignorer les raccourcis clavier (sauf `Échap`) quand `activePanel !== null`, `editOpen`, `hintEditorOpen`, `exitConfirmOpen`, ou focus dans `INPUT`/`TEXTAREA`/`SELECT`/`[contenteditable="true"]`.
- `event.preventDefault()` sur `Espace` afin d'éviter le scroll de page.
- Si `currentCard` disparaît de la base, sauter proprement vers la suivante.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/pages/StudySession.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/types/session.ts src/types/index.ts src/components/session/RatingBar.tsx src/components/session/SessionSidePanels.tsx src/pages/StudySession.tsx src/router.tsx src/pages/StudySession.test.tsx
git commit -m "feat(phase3): add fullscreen StudySession page with FSRS rating and keyboard shortcuts"
```

---

### Task 6: Interface plein écran `ExamSessionPage` (`#/examen`)

**Files:**
- Create: `src/pages/ExamSessionPage.tsx`
- Modify: `src/router.tsx`
- Test: `src/pages/ExamSessionPage.test.tsx`

**Interfaces:**
- Consumes: `ExamSessionConfig`, `CardViewer` (`hideSubmitButton`, `qcmSelectedIds`, `onQcmSelectedIdsChange`, `hideHint`), `ConfirmDialog`, `useMediaMap`, `useNodeIndex`, `grading.ts` (`gradeCardAnswer`, `resolveCardGradingScale`, `computeExamSummary`), `reviews.ts` (`sendExamErrorsToReview`, `logReviewSession`)
- Produces: Route `{ path: 'examen', element: <ExamSessionPage /> }` dans `src/router.tsx` (hors `AppLayout`).

- [ ] **Step 1: Écrire les tests en échec dans `src/pages/ExamSessionPage.test.tsx`**

```tsx
// src/pages/ExamSessionPage.test.tsx
// Couvrir :
// 1. Accès direct sans location.state -> état propre avec lien retour /entrainement
// 2. Passage examen : navigation libre 1..N, hideHint masque le bouton Indice, pas de correction tant que non rendu ; confirmation si questions vides
// 3. Soumission & bilan : affiche note /20 exacte, correction détaillée proposition par proposition (filtre Toutes / Erreurs uniquement), incrémente studySessions et dailyActivity.cardsReviewed du nombre de questions répondues (incrementDailyCards: true)
// 4. Review Focus #1 : minuteur atteignant 00:00 (fake timers) déclenche l'auto-soumission une seule fois, note 0 sur questions non répondues, et affiche la bannière temps écoulé
// 5. Review Focus #4 : clic sur "Envoyer mes erreurs en révision" appelle sendExamErrorsToReview, affiche l'avertissement si une erreur vient d'une carte en pause (sans modifier seenInClass), et le bouton "Réviser mes erreurs maintenant" navigue vers /session avec failedCardIds et updateFsrs: true
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/ExamSessionPage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/pages/ExamSessionPage.tsx` et ajouter `/examen` dans `src/router.tsx`**

Utiliser un `submittedRef` pour empêcher toute double soumission entre clic utilisateur et expiration du minuteur.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/pages/ExamSessionPage.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pages/ExamSessionPage.tsx src/router.tsx src/pages/ExamSessionPage.test.tsx
git commit -m "feat(phase3): add fullscreen timed ExamSessionPage with /20 summary and error review"
```

---

### Task 7: Onglet 3 — Entraînement (`TrainingPage.tsx`) & les 4 modes

**Files:**
- Create: `src/components/training/ScopeSelect.tsx`, `src/components/training/SmoothOverdueModal.tsx`, `src/components/training/DailyModeTab.tsx`, `src/components/training/ExamModeTab.tsx`, `src/components/training/TargetedModeTab.tsx`, `src/components/training/GuidedModeTab.tsx`
- Modify: `src/pages/TrainingPage.tsx`
- Test: `src/pages/TrainingPage.test.tsx`

**Interfaces:**
- Consumes: `buildScopeOptions`, `buildDailyQueue`, `buildExamQueue`, `buildTargetedQueue`, `buildGuidedQueue`, `countAnnalesByNode`, `getAvailableAnnaleYears`, `computeSmoothedDueDates`, `smoothOverdueCards`, `useNodeIndex`, `StudySessionConfig`, `ExamSessionConfig`
- Produces: `TrainingPage` avec 4 sous-onglets (`Session du jour`, `Examen & Annales`, `Révision ciblée`, `Résolution guidée`) naviguant vers `/session` ou `/examen` avec leur config typée.

- [ ] **Step 1: Écrire les tests en échec dans `src/pages/TrainingPage.test.tsx`**

```tsx
// src/pages/TrainingPage.test.tsx
// Couvrir :
// 1. Onglet Session du jour : affiche compteurs dues / nouvelles / en retard sur le jeu de démo ; bouton "Lancer la session" navigue vers /session (updateFsrs: true) ; le bouton "Lisser mon retard" apparaît dès que overdueCount >= threshold et sa modale prévisualise puis exécute smoothOverdueCards
// 2. Onglet Examen & Annales : liste les chapitres avec badge "Tombé X×", filtre par matière/année, case "Inclure les cartes non vues en cours" (décochée par défaut) change le compteur de QCM/QCS disponibles, "Démarrer l'examen" navigue vers /examen avec hideHint et durationMinutes
// 3. Onglet Révision ciblée : filtrage combiné (Points faibles, tags, Tombé X×, format), case "Mettre à jour mon planning FSRS" décochée par défaut, lancement vers /session avec updateFsrs correspondant
// 4. Onglet Résolution guidée : filtre uniquement les cartes guided, lancement vers /session (mode: 'guided')
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/TrainingPage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter les 6 composants `src/components/training/*` et `src/pages/TrainingPage.tsx`**

Supporter `?tab=daily|exam|targeted|guided` en query param initial si fourni (repli `daily`).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/pages/TrainingPage.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/training/ src/pages/TrainingPage.tsx src/pages/TrainingPage.test.tsx
git commit -m "feat(phase3): implement TrainingPage with all 4 study modes and overdue smoothing"
```

---

### Task 8: Intégrations Programme, Outils & Accueil + vérification complète Phase 3

**Files:**
- Create: `src/components/program/GradingScaleDialog.tsx`
- Modify: `src/components/program/NodeActionsMenu.tsx`, `src/components/program/NodeRow.tsx`, `src/components/program/NodeScreen.tsx`, `src/pages/ToolsPage.tsx`, `src/pages/DashboardPage.tsx`
- Test: `src/components/program/NodeScreenPhase3.test.tsx`, `src/pages/ToolsPagePhase3.test.tsx`, `src/pages/DashboardPagePhase3.test.tsx`

**Interfaces:**
- Consumes: `buildDailyQueue`, `countAnnalesByNode`, `validateGradingScale`, `DEFAULT_QCM_GRADING_SCALE`, `updateNode` (`customGradingScale`), `updateSettings`, `StudySessionConfig`
- Produces:
  - Bouton **« Réviser »** (avec compteur dues+nouvelles) sur chaque Matière, Chapitre et Sous-chapitre non archivé dans `NodeScreen` et `NodeRow`.
  - Badge **« Tombé X× »** sur les chapitres, sous-chapitres et matières ayant `annaleCount > 0`.
  - Action **« Barème QCM »** dans `NodeActionsMenu` (Matière uniquement) → `GradingScaleDialog`.
  - Réglages **Répétition espacée (FSRS)** (rétention, plafond global, plafonds par matière, seuil lissage) et **Barème QCM par défaut** dans `ToolsPage.tsx`.
  - Bloc compact **Session du jour** + bouton **« Tout réviser »** dans `DashboardPage.tsx`.

- [ ] **Step 1: Écrire les tests en échec**

```tsx
// src/components/program/NodeScreenPhase3.test.tsx
// 1. Sur matière / chapitre / sous-chapitre non archivé : affiche le bouton "Réviser" avec le compteur et lance /session (mode: 'daily', updateFsrs: true) ; masqué/désactivé si archivé
// 2. Affiche le badge "Tombé 2×" sur un chapitre contenant 2 cartes Annale
// 3. Menu actions d'une matière -> "Barème QCM" ouvre GradingScaleDialog, enregistre customGradingScale dans Dexie, et "Revenir au barème par défaut" remet à undefined

// src/pages/ToolsPagePhase3.test.tsx
// 1. Modifie fsrsRetention, dailyNewCardLimit, subjectNewCardLimits et overdueSmoothingThreshold et vérifie la persistance dans db.appSettings
// 2. Modifie defaultQcmGradingScale, rejette un barème non décroissant avec message d'erreur clair, et réinitialise aux valeurs par défaut (1 / 0.5 / 0.2 / 0)

// src/pages/DashboardPagePhase3.test.tsx
// 1. Programme non vide : affiche le bloc Session du jour (nombre de cartes à réviser) et le bouton "Tout réviser" navigue vers /session
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/components/program/NodeScreenPhase3.test.tsx src/pages/ToolsPagePhase3.test.tsx src/pages/DashboardPagePhase3.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `GradingScaleDialog.tsx` et mettre à jour `NodeActionsMenu.tsx`, `NodeRow.tsx`, `NodeScreen.tsx`, `ToolsPage.tsx` et `DashboardPage.tsx`**

Attention à ne pas casser les tests Phase 1 et Phase 2 existants sur `NodeScreen`, `NodeRow`, `ToolsPage` et `DashboardPage` (garder tous les labels, `aria-label` et comportements existants intacts).

- [ ] **Step 4: Lancer la suite complète de vérification Phase 3**

Run: `npx vitest run && npm run lint && npm run build`
Expected: 100 % des tests PASS (Phases 1 + 2 + 3), 0 warning/error `oxlint`, build PWA réussi.

- [ ] **Step 5: Vérifier les gardes sécurité / terminologie**

Run: vérifier qu'aucun nouveau fichier ne contient « sangsue » ni de CDN externe ni de `dangerouslySetInnerHTML` hors `MathText.tsx` et `ClozeView.tsx`.

- [ ] **Step 6: Commit**

```bash
git add src/components/program/ src/pages/ToolsPage.tsx src/pages/DashboardPage.tsx src/pages/ToolsPagePhase3.test.tsx src/pages/DashboardPagePhase3.test.tsx
git commit -m "feat(phase3): wire granular review buttons, annale badges, FSRS/grading settings, and dashboard CTA"
```
