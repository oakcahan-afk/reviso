# Reviso Phase 4 — Tableau Rétrospectif & Modules « Études + » — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implémenter le tableau rétrospectif de maîtrise hybride `0–4` et tâches hors-Anki dans **Programme**, les **Fiches de synthèse** Markdown+LaTeX+images (Programme & panneau `F`), le **Carnet de questions** (Outils & panneau `Q`), le **Chronomètre libre / Pomodoro** persistant en arrière-plan (`FloatingTimerBar` dans `AppLayout` et `StudySession`), et le **Dashboard Accueil complet** (streak, heatmap 12 semaines, examens `J-XX`, chapitres *Haut rendement*, temps travaillé).

**Architecture:** Zéro migration de schéma Dexie v1 et zéro nouvelle dépendance npm. Trois moteurs purs (`src/engine/mastery.ts`, `dashboardStats.ts`, `markdownSheet.ts`) + quatre dépôts transactionnels (`studySheets.ts`, `questions.ts`, `timerSessions.ts`, extensions `hierarchy.ts` et `reviews.ts`). Un `TimerProvider` monté dans un `RootLayout` au-dessus de toutes les routes pilote le Chronomètre/Pomodoro sur horloge réelle (`Date.now()` + `localStorage`) et expose le bandeau discret partout y compris pendant `StudySession` (avec anti-double-comptage du temps).

**Tech Stack:** Stack Phases 1–3 inchangée (Vite 8, React 19, TypeScript, Tailwind CSS v4, Dexie 4 + `dexie-react-hooks`, `ts-fsrs@5.4.2`, `katex` 0.19 + `mhchem`, `lucide-react`, `react-router` 8, Vitest + jsdom + Testing Library + `fake-indexeddb`, Oxlint). Aucune nouvelle dépendance npm.

**Spec:** [`docs/superpowers/specs/2026-12-21-reviso-phase4-design.md`](../specs/2026-12-21-reviso-phase4-design.md) et [`SPEC.md`](../../../SPEC.md) (§3.1, §3.4, §4.1, §4.2, §4.5, §5, §6).

## Global Constraints

- Aucun backend, aucun compte utilisateur, aucun bouton d'administration, aucun CDN externe, aucune nouvelle dépendance npm.
- Terminologie unique **`Points faibles`** dans le code, les commentaires et l'UI ; le mot « sangsue » ne doit jamais apparaître.
- Schéma Dexie v1 strictement inchangé (`src/db/database.ts`) ; ne jamais requêter de champs booléens (`resolved`, `archived`, `seenInClass`) via `.where()` dans Dexie (filtrer en mémoire).
- `dangerouslySetInnerHTML` strictement réservé à KaTeX (`MathText.tsx` et `ClozeView.tsx`) ; jamais dans le rendu Markdown des Fiches.
- Dates journalières calculées en **heure locale** (`toLocalDateKey`, `startOfLocalDay` de `src/engine/fsrs.ts`).
- Échelle visuelle stricte des 5 niveaux de maîtrise : `0` Noir (*Non vu*), `1` Rouge (*En difficulté*), `2` Orange (*En cours d'acquisition*), `3` Vert clair (*Acquis*), `4` Vert foncé (*Maîtrisé*).
- Design sobre type Notion / Apple Notes, thème Clair / Sombre, responsive desktop (`>= 1024px`) et mobile.
- `npx vitest run --maxWorkers=2`, `npm run lint` (0 warning, 0 error) et `npm run build` passent sans erreur à la fin de chaque tâche.

## Review Focus

1. **Anti-double-comptage Chronomètre × Session de révision** → 25 min de flashcards pendant un Pomodoro de 25 min comptent pour `25 min` (pas `50 min`) dans `dailyActivity.studySeconds` et dans la répartition par matière (`mergeTimeIntervals`). Testé en Task 1, Task 2 et Task 3.
2. **Annulation ou suppression d'une Fiche de synthèse avec images** → les images collées/importées restent en mémoire (`DraftImage`) jusqu'à l'enregistrement (zéro média orphelin sur annulation) ; la modification/suppression d'une fiche nettoie uniquement les médias qui ne sont référencés par aucune `card` ni aucune autre `studySheet`. Testé en Task 2 et Task 4.
3. **HTML malveillant dans une Fiche Markdown (`<script>`, `<img src=x onerror=...>`)** → affiché comme texte échappé, jamais exécuté, tout en rendant `$...$`, `$$...$$` et `\ce{}` via `MathText`. Testé en Task 2 et Task 4.
4. **Raccourcis clavier `StudySession` pendant l'édition dans `F` (Fiche) ou `Q` (Carnet)** → frapper `Espace`, `1–4`, `H`, `E`, `F`, `Q` dans les champs du tiroir ne déclenche aucune action sur la carte ; `Tab` reste piégé dans le tiroir et `Échap` ferme uniquement le tiroir actif. Testé en Task 5.
5. **Pomodoro en arrière-plan / onglet throttlé** → ancré sur `Date.now()` + `visibilitychange`, la fin d'un cycle Travail enregistre la session exactement une fois et bascule en Pause ; la phase Pause ne s'ajoute jamais à `studySeconds`. Testé en Task 3.

---

## File Structure

```
src/engine/mastery.ts                          # calcul maîtrise 0-4 hybride, stats nœud, Haut rendement
src/engine/dashboardStats.ts                   # streak, heatmap 12 sem., examens J-XX, mergeTimeIntervals, temps, matières dues
src/engine/markdownSheet.ts                    # parseur Markdown scientifique pur sans dépendance
src/db/studySheets.ts                          # StudySheetError, findSheetForNode, upsertStudySheet, deleteStudySheet
src/db/questions.ts                            # QuestionError, createQuestion, updateQuestion, deleteQuestion
src/db/timerSessions.ts                        # recordTimerSession (studySessions + dailyActivity.studySeconds)
src/db/hierarchy.ts                            # (modifié) setManualMastery, setOffAnkiTasks
src/db/reviews.ts                              # (modifié) logReviewSession accepte dailyStudySeconds?: number
src/contexts/TimerContext.tsx                  # Chronomètre libre / Pomodoro persistant (localStorage + Date.now())
src/components/timer/FloatingTimerBar.tsx      # bandeau discret en arrière-plan
src/components/layout/RootLayout.tsx           # enveloppe <TimerProvider><Outlet /></TimerProvider>
src/components/layout/AppLayout.tsx            # (modifié) affiche FloatingTimerBar
src/router.tsx                                 # (modifié) racine RootLayout
src/components/sheets/{MarkdownMathPreview,StudySheetEditor,StudySheetModal}.tsx
src/components/session/SessionSidePanels.tsx   # (modifié) vrais panneaux F (Fiche) & Q (Questions) + focus trap
src/pages/StudySession.tsx                     # (modifié) FloatingTimerBar + overlap chrono + props F/Q
src/components/program/{MasteryBadge,MasteryTableView}.tsx
src/components/program/{NodeRow,NodeScreen}.tsx # (modifiés) pastille maîtrise + bouton Fiche
src/pages/ProgramPage.tsx                      # (modifié) basculeur Arborescence / Tableau de suivi (?view=tree|table)
src/components/tools/{QuestionsTab,TimerTab}.tsx
src/pages/ToolsPage.tsx                        # (modifié) 3 sous-onglets (?tab=questions|timer|settings)
src/components/dashboard/{ActivityHeatmap,UpcomingExamsCard,HighYieldCard}.tsx
src/pages/DashboardPage.tsx                    # (modifié) Dashboard Accueil complet
```

---

### Task 1: Moteurs purs Maîtrise hybride (`src/engine/mastery.ts`) & Statistiques Dashboard (`src/engine/dashboardStats.ts`)

**Files:**
- Create: `src/engine/mastery.ts`, `src/engine/dashboardStats.ts`
- Test: `src/engine/mastery.test.ts`, `src/engine/dashboardStats.test.ts`

**Interfaces:**
- Consumes: `Card`, `CardProgress`, `DailyActivity`, `HierarchyNode`, `StudySession`, `AppSettings`, `NodeIndex`, `getAncestors`, `getNodeEffectiveState`, `isCardEligible`, `toLocalDateKey`, `startOfLocalDay`, `countAnnalesByNode`, `buildDailyQueue`, `isCardArchived`
- Produces (`src/engine/mastery.ts`):
  - `export type MasteryLevel = 0 | 1 | 2 | 3 | 4`
  - `export interface MasteryMeta { level: MasteryLevel; label: string; description: string; badgeClass: string; dotClass: string }`
  - `export const MASTERY_LEVELS: readonly MasteryMeta[]` (0 Noir, 1 Rouge, 2 Orange, 3 Vert clair, 4 Vert foncé)
  - `export interface NodeMasteryStats { nodeId: string; level: MasteryLevel; autoLevel: MasteryLevel; isManual: boolean; lastReviewAt: string | null; totalPasses: number; successRate: number | null; totalCards: number; reviewedCards: number; annaleCount: number }`
  - `export interface HighYieldChapter { chapter: HierarchyNode; subject: HierarchyNode | null; annaleCount: number; mastery: NodeMasteryStats; dailyCardIds: string[]; eligibleCardIds: string[] }`
  - `export function getNodeCardsForMastery(node: HierarchyNode, cards: Card[], index: NodeIndex): Card[]`
  - `export function computeAutoMastery(cards: Card[], progressMap: Map<string, CardProgress>): MasteryLevel`
  - `export function computeNodeMastery(node: HierarchyNode, cards: Card[], progressMap: Map<string, CardProgress>, index: NodeIndex, annaleCounts: Map<string, number>): NodeMasteryStats`
  - `export function computeHighYieldChapters(params: { index: NodeIndex; cards: Card[]; progressMap: Map<string, CardProgress>; settings: AppSettings; now: Date; limit?: number }): HighYieldChapter[]`
- Produces (`src/engine/dashboardStats.ts`):
  - `export interface StreakStats { currentStreak: number; activeToday: boolean; longestStreak: number }`
  - `export interface HeatmapDay { date: string; cardsReviewed: number; studySeconds: number; intensity: 0 | 1 | 2 | 3 | 4; isToday: boolean; isFuture: boolean }`
  - `export interface ActivityHeatmap { weeks: HeatmapDay[][]; totalCards: number; totalSeconds: number }`
  - `export interface UpcomingExam { node: HierarchyNode; parentLabel: string | null; examDate: string; daysRemaining: number }`
  - `export interface SubjectTimeStat { subjectId: string | null; name: string; color?: string; seconds: number }`
  - `export interface StudyTimeStats { todaySeconds: number; weekSeconds: number; bySubject: SubjectTimeStat[] }`
  - `export interface SubjectDueSummary { subject: HierarchyNode; dueCount: number; newCount: number; totalCount: number; cardIds: string[] }`
  - `export function startOfLocalWeek(date: Date): Date` (lundi 00:00 locale)
  - `export function computeStreak(activities: DailyActivity[], now: Date): StreakStats`
  - `export function buildActivityHeatmap(activities: DailyActivity[], now: Date, weeks?: number): ActivityHeatmap`
  - `export function getUpcomingExams(index: NodeIndex, now: Date): UpcomingExam[]`
  - `export function mergeTimeIntervals(intervals: Array<{ startMs: number; endMs: number }>): number` (retourne le total en secondes sans double comptage)
  - `export function computeStudyTimeStats(sessions: StudySession[], activities: DailyActivity[], index: NodeIndex, now: Date): StudyTimeStats`
  - `export function getSubjectsWithDueCards(params: { cards: Card[]; progressMap: Map<string, CardProgress>; index: NodeIndex; settings: AppSettings; now: Date }): SubjectDueSummary[]`
  - `export function formatDurationHuman(seconds: number): string`

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/mastery.test.ts` et `src/engine/dashboardStats.test.ts`**

```ts
// src/engine/mastery.test.ts
// Couvrir :
// 1. computeAutoMastery : 0 tentatives -> 0 ; <50% réussite -> 1 ; >=50% mais stabilité <5 -> 2 ; >=75%, stab>=5, cov>=0.6 -> 3 ; >=85%, stab>=14, cov>=0.8 -> 4
// 2. computeNodeMastery : mode hybride (manualMastery écrase level mais conserve autoLevel et isManual=true) ; totalPasses = sum(totalAttempts) ; lastReviewAt = max(last_review)
// 3. computeHighYieldChapters : exclut chapitres archivés ET chapitres non vus en cours (seenInClass: false) ; filtre annaleCount > 0 && level <= 2 ; trie par annaleCount*(3-level) décroissant ; retourne dailyCardIds et eligibleCardIds

// src/engine/dashboardStats.test.ts
// Couvrir :
// 1. computeStreak : jours consécutifs actifs (cardsReviewed>0 OU studySeconds>0), préserve le streak si hier actif mais aujourd'hui pas encore fait (activeToday=false), calcule longestStreak
// 2. buildActivityHeatmap : 12 semaines Lun->Dim, intensités 0..4, marque isToday et isFuture
// 3. getUpcomingExams : filtre examDate >= aujourd'hui hors archivés (semestres & matières), trie par daysRemaining croissant
// 4. Review Focus #1 : mergeTimeIntervals + computeStudyTimeStats fusionne un Pomodoro 25 min et une session review 25 min qui se chevauchent sur la même matière en 25 min (1500 s), jamais 50 min (3000 s) ; regroupe les sessions sans subjectId sous 'Général'
// 5. getSubjectsWithDueCards & formatDurationHuman (0 -> '0 min', 40 -> '< 1 min', 1500 -> '25 min', 5100 -> '1 h 25')
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/mastery.test.ts src/engine/dashboardStats.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/mastery.ts` et `src/engine/dashboardStats.ts`**

Respecter exactement les signatures et paliers de la spec §5.1 et §5.2. Dans `computeStudyTimeStats`, pour `bySubject`, convertir chaque session de la semaine en `{ startMs, endMs }` et appeler `mergeTimeIntervals` par matière (et soustraire aussi les intervalles `stopwatch`/`pomodoro` recouvrant une session `review` sans `subjectId` si pertinent, ou fusionner par groupe `subjectId`).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/mastery.test.ts src/engine/dashboardStats.test.ts && npm run lint && npm run build`
Expected: PASS (0 warning, 0 error).

- [ ] **Step 5: Commit**

```bash
git add src/engine/mastery.ts src/engine/mastery.test.ts src/engine/dashboardStats.ts src/engine/dashboardStats.test.ts
git commit -m "feat(phase4): add pure hybrid mastery and dashboard stats engines"
```

---

### Task 2: Parseur Markdown scientifique (`markdownSheet.ts`) & Dépôts transactionnels Phase 4

**Files:**
- Create: `src/engine/markdownSheet.ts`, `src/db/studySheets.ts`, `src/db/questions.ts`, `src/db/timerSessions.ts`
- Modify: `src/db/hierarchy.ts` (`setManualMastery`, `setOffAnkiTasks`), `src/db/reviews.ts` (`dailyStudySeconds?: number` sur `logReviewSession`)
- Test: `src/engine/markdownSheet.test.ts`, `src/db/phase4Repos.test.ts`

**Interfaces:**
- Consumes: `db`, `deleteOrphanMediaInTx`, `newId`, `nowIso`, `toLocalDateKey`, `MasteryLevel`
- Produces (`src/engine/markdownSheet.ts`):
  - `export type MarkdownBlock = { type: 'heading'; level: 1 | 2 | 3; text: string } | { type: 'code'; language?: string; code: string } | { type: 'math-block'; expr: string } | { type: 'hr' } | { type: 'blockquote'; text: string } | { type: 'list'; ordered: boolean; items: string[] } | { type: 'paragraph'; text: string }`
  - `export function parseMarkdownSheet(input: string): MarkdownBlock[]`
- Produces (`src/db/studySheets.ts`):
  - `export class StudySheetError extends Error`
  - `export function findSheetForNode(sheets: StudySheet[], chapterId: string, subchapterId?: string | null): StudySheet | undefined`
  - `export function upsertStudySheet(input: { id?: string; chapterId: string; subchapterId?: string | null; title: string; contentMarkdown: string; existingMediaIds: string[]; newMedia?: MediaItem[] }): Promise<StudySheet>`
  - `export function deleteStudySheet(id: string): Promise<void>`
- Produces (`src/db/questions.ts`):
  - `export class QuestionError extends Error`
  - `export function createQuestion(input: { subjectId: string; chapterId?: string; cardId?: string; text: string }): Promise<Question>`
  - `export function updateQuestion(id: string, patch: { text?: string; answer?: string; resolved?: boolean }): Promise<Question>`
  - `export function deleteQuestion(id: string): Promise<void>`
- Produces (`src/db/timerSessions.ts`):
  - `export function recordTimerSession(params: { subjectId?: string; mode: 'stopwatch' | 'pomodoro'; durationSeconds: number; startedAt: string; endedAt: string }): Promise<StudySession | null>`
- Produces (`src/db/hierarchy.ts`):
  - `export function setManualMastery(id: string, level: 0 | 1 | 2 | 3 | 4 | null): Promise<void>`
  - `export function setOffAnkiTasks(id: string, patch: Partial<{ courseRead: boolean; tdDone: boolean; paperAnnalesDone: boolean }>): Promise<void>`
- Produces (`src/db/reviews.ts`):
  - `logReviewSession` accepte en option `dailyStudySeconds?: number` (par défaut `durationSeconds`) afin d'éviter le double comptage dans `dailyActivity.studySeconds` quand le chronomètre tourne en parallèle.

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/markdownSheet.test.ts` et `src/db/phase4Repos.test.ts`**

```ts
// src/engine/markdownSheet.test.ts
// 1. Parse #, ##, ###, listes -/* et 1., citations >, ---, blocs ```code```, blocs $$...$$ multi-lignes, paragraphes, normalisation \r\n
// 2. Review Focus #3 : HTML brut (<script>alert(1)</script>, <img src=x onerror=alert(1)>) reste un bloc paragraph/code en texte brut

// src/db/phase4Repos.test.ts (fake-indexeddb)
// 1. setManualMastery / setOffAnkiTasks : valide chapter/subchapter, refuse subject, supprime manualMastery avec null, renseigne lastUpdated
// 2. Review Focus #2 : upsertStudySheet crée/met à jour avec newMedia, supprime les médias retirés s'ils ne sont plus référencés mais CONSERVE un média encore référencé par une Card ; deleteStudySheet nettoie les médias orphelins
// 3. questions CRUD : createQuestion valide subjectId & texte, updateQuestion pose/retire resolvedAt selon resolved, deleteQuestion supprime
// 4. recordTimerSession : ignore < 5 s, enregistre studySessions + incrémente dailyActivity.studySeconds du jour local
// 5. Review Focus #1 : logReviewSession avec dailyStudySeconds: 0 enregistre la StudySession mais ajoute 0 s à dailyActivity.studySeconds
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/markdownSheet.test.ts src/db/phase4Repos.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `markdownSheet.ts`, `studySheets.ts`, `questions.ts`, `timerSessions.ts`, et étendre `hierarchy.ts` & `reviews.ts`**

Vérifier que toutes les écritures DB utilisent des transactions `rw` explicites sans aucune requête `.where()` sur booléen.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/markdownSheet.test.ts src/db/phase4Repos.test.ts && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/markdownSheet.ts src/engine/markdownSheet.test.ts src/db/studySheets.ts src/db/questions.ts src/db/timerSessions.ts src/db/hierarchy.ts src/db/reviews.ts src/db/phase4Repos.test.ts
git commit -m "feat(phase4): add markdown sheet parser and transactional Phase 4 repositories"
```

---

### Task 3: Chronomètre / Pomodoro persistant (`TimerContext`, `FloatingTimerBar`) & anti-double-comptage `StudySession`

**Files:**
- Create: `src/contexts/TimerContext.tsx`, `src/components/timer/FloatingTimerBar.tsx`, `src/components/layout/RootLayout.tsx`
- Modify: `src/router.tsx`, `src/components/layout/AppLayout.tsx`, `src/pages/StudySession.tsx`
- Test: `src/contexts/TimerContext.test.tsx`

**Interfaces:**
- Consumes: `recordTimerSession`, `db.hierarchyNodes`, `useNodeIndex`
- Produces (`src/contexts/TimerContext.tsx`):
  - `export type TimerMode = 'stopwatch' | 'pomodoro'`
  - `export type TimerPhase = 'work' | 'break'`
  - `export type TimerStatus = 'idle' | 'running' | 'paused'`
  - `export interface TimerContextValue` (état + `displaySeconds`, `elapsedSeconds`, `setMode`, `setSubjectId`, `setPomodoroDurations`, `start`, `pause`, `resume`, `stopAndSave`, `resetDiscard`, `startBreak`, `skipBreak`, `dismissNotice`)
  - `export function TimerProvider({ children }: { children: ReactNode })`
  - `export function useTimer(): TimerContextValue`
  - `export function formatClockMmSs(totalSeconds: number): string`
- Produces (`src/components/timer/FloatingTimerBar.tsx`):
  - `export function FloatingTimerBar({ compact?: boolean }: { compact?: boolean })`

- [ ] **Step 1: Écrire les tests en échec dans `src/contexts/TimerContext.test.tsx`**

```tsx
// src/contexts/TimerContext.test.tsx
// Couvrir :
// 1. Chronomètre libre : start -> avance de 120s (fake Date/interval) -> pause -> resume -> stopAndSave enregistre 1 studySession (mode: 'stopwatch') et +120s dans dailyActivity.studySeconds
// 2. Review Focus #5 : Pomodoro 25 min / 5 min en onglet throttlé (Date jump + visibilitychange) -> à 00:00 enregistre exactement UNE studySession (mode: 'pomodoro', 1500s), passe en phase 'break' avec notice, et la fin de la phase 'break' n'ajoute RIEN à studySessions ni dailyActivity
// 3. Persistance localStorage : remonter TimerProvider restaure un chrono en cours avec le temps écoulé recalculé sur Date.now()
// 4. FloatingTimerBar : masqué en idle sans notice, visible dès running/paused dans AppLayout et StudySession ; pause/reprendre/terminer fonctionnels
// 5. Review Focus #1 : StudySession lancée pendant que le chrono tourne en phase 'work' soustrait le chevauchement via dailyStudySeconds (pas de double comptage dans dailyActivity.studySeconds)
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/contexts/TimerContext.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `TimerContext.tsx`, `FloatingTimerBar.tsx`, `RootLayout.tsx` et brancher `router.tsx`, `AppLayout.tsx`, `StudySession.tsx`**

Points clés :
- Garde anti-doublon (`completingRef`) sur l'expiration automatique d'un cycle Pomodoro.
- Dans `StudySession.tsx`, suivre `overlapSeconds` via un ref accumulant les secondes où `timer.status === 'running' && timer.phase === 'work'` (ou ancré sur un timestamp d'entrée en état running/work) et transmettre `dailyStudySeconds: Math.max(0, elapsedSeconds - overlapSeconds)` à `logReviewSession`.
- Vérifier que les tests existants (`layout.test.tsx`, `StudySession.test.tsx`, `ExamSessionPage.test.tsx`) passent tous (tous utilisent `routes` de `src/router.tsx`, donc `RootLayout` fournit automatiquement `TimerProvider` !).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/contexts/TimerContext.test.tsx src/pages/StudySession.test.tsx src/components/layout/layout.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/TimerContext.tsx src/contexts/TimerContext.test.tsx src/components/timer/FloatingTimerBar.tsx src/components/layout/RootLayout.tsx src/components/layout/AppLayout.tsx src/router.tsx src/pages/StudySession.tsx
git commit -m "feat(phase4): add persistent stopwatch/pomodoro TimerProvider, FloatingTimerBar, and overlap deduplication"
```

---

### Task 4: Fiches de synthèse (`MarkdownMathPreview`, `StudySheetEditor`, `StudySheetModal`)

**Files:**
- Create: `src/components/sheets/MarkdownMathPreview.tsx`, `src/components/sheets/StudySheetEditor.tsx`, `src/components/sheets/StudySheetModal.tsx`
- Test: `src/components/sheets/StudySheetEditor.test.tsx`

**Interfaces:**
- Consumes: `parseMarkdownSheet`, `MathText`, `CardMediaGallery`, `MathToolbar`, `ImageAttachmentBar` (`DraftImage` pattern), `compressImageFile`, `useMediaMap`, `upsertStudySheet`, `deleteStudySheet`, `Modal`, `ConfirmDialog`
- Produces:
  - `<MarkdownMathPreview content={string} mediaIds?: string[] mediaMap?: Map<string, MediaItem> className?: string />`
  - `<StudySheetEditor chapterId={string} subchapterId?: string | null defaultTitle={string} sheet?: StudySheet | null compact?: boolean onSaved?: (sheet: StudySheet) => void onDeleted?: () => void onCancel?: () => void />`
  - `<StudySheetModal open={boolean} chapterId={string} subchapterId?: string | null nodeName={string} onClose={() => void} />`

- [ ] **Step 1: Écrire les tests en échec dans `src/components/sheets/StudySheetEditor.test.tsx`**

```tsx
// src/components/sheets/StudySheetEditor.test.tsx
// Couvrir :
// 1. MarkdownMathPreview : rend titres, listes, citations, blocs code, formules KaTeX / \ce{} ; Review Focus #3 : <img src=x onerror=alert(1)> et <script> affichés en texte échappé, 0 balise <script> ni attribut onerror en DOM
// 2. StudySheetEditor : création d'une fiche avec Markdown + MathToolbar + enregistrement dans db.studySheets ; rouverture affiche en mode Lecture puis passage en Édition met à jour la fiche
// 3. Review Focus #2 : ajout/collage d'image + Annuler -> db.media.count() === 0 (zéro orphelin) ; enregistrement -> image stockée dans db.media ; suppression confirmée de la fiche -> fiche et média supprimés
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/components/sheets/StudySheetEditor.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `MarkdownMathPreview.tsx`, `StudySheetEditor.tsx` et `StudySheetModal.tsx`**

Réutiliser le même pattern `DraftImage` + `draftSeqRef` + `mountedRef` que `CardEditor.tsx` pour les images collées/importées.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/components/sheets/StudySheetEditor.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/sheets/
git commit -m "feat(phase4): add Markdown+LaTeX StudySheet preview, editor, and modal"
```

---

### Task 5: Vrais panneaux `F` (Fiche de synthèse) & `Q` (Carnet de questions) dans `StudySession`

**Files:**
- Modify: `src/components/session/SessionSidePanels.tsx`, `src/pages/StudySession.tsx`
- Modify Test: `src/pages/StudySession.test.tsx`

**Interfaces:**
- Consumes: `StudySheetEditor`, `findSheetForNode`, `createQuestion`, `updateQuestion`, `db.studySheets`, `db.questions`
- Produces: `SessionSidePanels` mis à jour acceptant `subjectId`, `chapterId`, `chapterName`, `subchapterId`, `subchapterName`, `cardId`, `contextLabel`, `activePanel`, `onClose`, avec piège de focus clavier + restauration du focus à la fermeture.

- [ ] **Step 1: Mettre à jour / ajouter les tests dans `src/pages/StudySession.test.tsx`**

```tsx
// Dans src/pages/StudySession.test.tsx :
// 1. Touche 'F' ouvre le tiroir Fiche de synthèse du chapitre courant : affiche la fiche existante (ou formulaire de création), permet de créer/éditer sans perdre la session ; si la carte appartient à un sous-chapitre, permet de basculer Chapitre / Sous-chapitre
// 2. Touche 'Q' ouvre le tiroir Carnet de questions : ajoute une question pré-liée à (subjectId, chapterId, cardId) en base, l'affiche immédiatement et permet de la marquer résolue
// 3. Review Focus #4 : pendant la saisie dans le panneau F ou Q (frapper '1', '3', ' ', 'h', 'e', 'f', 'q'), la carte en arrière-plan n'est ni révélée ni notée ; Tab boucle dans le tiroir ; Échap ferme le tiroir actif et restaure le focus
```

- [ ] **Step 2: Vérifier que les nouveaux tests échouent**

Run: `npx vitest run src/pages/StudySession.test.tsx`
Expected: FAIL (placeholders encore présents).

- [ ] **Step 3: Implémenter les vrais panneaux `F` & `Q` + piège de focus dans `SessionSidePanels.tsx` et mettre à jour `StudySession.tsx`**

Garder le blocage propre des raccourcis clavier de `StudySession` quand `activePanel !== null`, et gérer `Échap` proprement (sans fermer le panneau si une `ConfirmDialog` imbriquée — ex. suppression de fiche — est ouverte).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/pages/StudySession.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/session/SessionSidePanels.tsx src/pages/StudySession.tsx src/pages/StudySession.test.tsx
git commit -m "feat(phase4): wire real StudySheet (F) and Question notebook (Q) side panels in StudySession"
```

---

### Task 6: Programme — Tableau de suivi rétrospectif (`MasteryBadge`, `MasteryTableView`) & intégrations Arborescence

**Files:**
- Create: `src/components/program/MasteryBadge.tsx`, `src/components/program/MasteryTableView.tsx`
- Modify: `src/pages/ProgramPage.tsx`, `src/components/program/NodeRow.tsx`, `src/components/program/NodeScreen.tsx`
- Test: `src/components/program/MasteryTableView.test.tsx`

**Interfaces:**
- Consumes: `MASTERY_LEVELS`, `computeNodeMastery`, `countAnnalesByNode`, `setManualMastery`, `setOffAnkiTasks`, `findSheetForNode`, `StudySheetModal`, `db.cards`, `db.cardProgress`, `db.studySheets`
- Produces:
  - `<MasteryBadge stats={NodeMasteryStats} size?: 'sm' | 'md' />`
  - `<MasteryPicker nodeId={string} stats={NodeMasteryStats} onSelect={(level: MasteryLevel | null) => Promise<void>} />`
  - `<MasteryTableView index={NodeIndex} showArchived={boolean} onNavigateToNode={(id: string) => void} />`
  - `ProgramPage` : basculeur *« Arborescence »* | *« Tableau de suivi »* (`?view=tree|table`).
  - `NodeScreen` / `NodeRow` : pastille de maîtrise `0–4` sur chapitres/sous-chapitres + bouton *« Fiche de synthèse »* dans l'en-tête `NodeScreen`.

- [ ] **Step 1: Écrire les tests en échec dans `src/components/program/MasteryTableView.test.tsx`**

```tsx
// src/components/program/MasteryTableView.test.tsx
// Couvrir :
// 1. Basculeur Arborescence / Tableau de suivi dans ProgramPage (?view=table) affiche les chapitres & sous-chapitres groupés par matière avec les 8 colonnes (Nom, Maîtrise 0-4, Dernière révision, Passages, Réussite, Tombé X×, Hors-Anki, Fiche)
// 2. Forçage manuel en 1 clic via MasteryPicker (ex. passage à 4 Maîtrisé -> persiste manualMastery: 4 dans db.hierarchyNodes + indicateur Manuel), puis "Revenir en auto" remet manualMastery à undefined
// 3. Cases Hors-Anki (Cours lu, TD fait, Annales papier) persistent immédiatement dans node.offAnkiTasks
// 4. Filtre par matière et par niveau de maîtrise ; respecte "Afficher archivés"
// 5. Clic sur Fiche ouvre StudySheetModal ; en vue Arborescence, NodeScreen affiche MasteryPicker et le bouton "Fiche de synthèse"
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/components/program/MasteryTableView.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `MasteryBadge.tsx`, `MasteryTableView.tsx` et mettre à jour `ProgramPage.tsx`, `NodeRow.tsx`, `NodeScreen.tsx`**

Conserver 100 % de compatibilité avec les tests existants (`ProgramTree.test.tsx`, `NodeScreen.test.tsx`, `NodeScreenPhase3.test.tsx`, `CardListSection.test.tsx`) : garder toutes les nouvelles props optionnelles sur `NodeRowProps` et garder `view = 'tree'` par défaut sur `/programme`.

- [ ] **Step 4: Lancer tous les tests Programme + lint + build**

Run: `npx vitest run src/components/program/ && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/program/ src/pages/ProgramPage.tsx
git commit -m "feat(phase4): add retrospective hybrid mastery table, off-Anki tasks, and sheet access in Program"
```

---

### Task 7: Onglet 5 — Outils (`QuestionsTab`, `TimerTab`, 3 sous-onglets dans `ToolsPage.tsx`)

**Files:**
- Create: `src/components/tools/QuestionsTab.tsx`, `src/components/tools/TimerTab.tsx`
- Modify: `src/pages/ToolsPage.tsx`, `src/pages/ToolsPage.test.tsx`, `src/pages/ToolsPagePhase3.test.tsx`
- Test: `src/pages/ToolsPagePhase4.test.tsx`

**Interfaces:**
- Consumes: `createQuestion`, `updateQuestion`, `deleteQuestion`, `useTimer`, `formatClockMmSs`, `computeStudyTimeStats`, `formatDurationHuman`, `useNodeIndex`, `db.questions`, `db.studySessions`, `db.dailyActivity`
- Produces: `ToolsPage` structurée en 3 sous-onglets `?tab=questions|timer|settings` (*Carnet de questions*, *Chronomètre*, *Paramètres*, défaut `questions`).

- [ ] **Step 1: Mettre à jour les tests existants pour `/outils?tab=settings` et écrire `src/pages/ToolsPagePhase4.test.tsx`**

```tsx
// src/pages/ToolsPagePhase4.test.tsx
// Couvrir :
// 1. Carnet de questions (onglet par défaut) : création d'une question liée à une matière + chapitre, filtre par matière et par statut (En attente / Résolues / Toutes), saisie d'une réponse + bascule Résolu (persiste answer/resolved/resolvedAt), suppression confirmée
// 2. Chronomètre (?tab=timer) : bascule Chronomètre libre / Pomodoro, association à une matière, modification durées travail/pause, démarrage/pause/terminer enregistre la session et met à jour les stats jour/semaine/matière et l'historique récent (filtré strictement stopwatch/pomodoro)
// 3. Paramètres (?tab=settings) : navigation vers l'onglet Paramètres rend Apparence, FSRS, Barème QCM et Exemple intacts
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/ToolsPagePhase4.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `QuestionsTab.tsx`, `TimerTab.tsx` et réorganiser `ToolsPage.tsx`**

Mettre à jour `ToolsPage.test.tsx` et `ToolsPagePhase3.test.tsx` pour naviguer vers `/outils?tab=settings` (sans réduire aucune assertion) ; conserver le test `DashboardPage` de `ToolsPage.test.tsx` intact jusqu'à Task 8 (ou laisser Task 8 mettre à jour le test Dashboard).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/pages/ToolsPage.test.tsx src/pages/ToolsPagePhase3.test.tsx src/pages/ToolsPagePhase4.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/tools/ src/pages/ToolsPage.tsx src/pages/ToolsPage.test.tsx src/pages/ToolsPagePhase3.test.tsx src/pages/ToolsPagePhase4.test.tsx
git commit -m "feat(phase4): add Question notebook and Stopwatch/Pomodoro tabs in ToolsPage"
```

---

### Task 8: Dashboard Accueil complet (`src/components/dashboard/*` + `DashboardPage.tsx`) & vérification finale Phase 4

**Files:**
- Create: `src/components/dashboard/ActivityHeatmap.tsx`, `src/components/dashboard/UpcomingExamsCard.tsx`, `src/components/dashboard/HighYieldCard.tsx`
- Modify: `src/pages/DashboardPage.tsx`, `src/pages/ToolsPage.test.tsx` (remplacer l'ancien test placeholder `'Le tableau de bord arrive en Phase 4'`)
- Test: `src/pages/DashboardPagePhase4.test.tsx`

**Interfaces:**
- Consumes: `buildDailyQueue`, `getSubjectsWithDueCards`, `computeStreak`, `buildActivityHeatmap`, `getUpcomingExams`, `computeStudyTimeStats`, `formatDurationHuman`, `computeHighYieldChapters`, `MasteryBadge`, `LoadDemoButton`, `StudySessionConfig`
- Produces: `DashboardPage` complet couvrant `SPEC.md` §4.1 (Session du jour + matières dues, Streak, Temps travaillé + raccourci Chronomètre, Heatmap 12 semaines, Comptes à rebours `J-XX`, Top 5 chapitres *Haut rendement*).

- [ ] **Step 1: Écrire les tests en échec dans `src/pages/DashboardPagePhase4.test.tsx`**

```tsx
// src/pages/DashboardPagePhase4.test.tsx
// Couvrir :
// 1. Sur le jeu de démo : affiche Session du jour + boutons rapides par matière due (clic lance /session scopé sur la matière), Streak (jours d'affilée), Temps travaillé (aujourd'hui / semaine + lien /outils?tab=timer), Calendrier heatmap (84 jours), Comptes à rebours d'examens (J-XX, semestre S3 archivé exclu), et Top chapitres Haut rendement (Tombé X× + maîtrise 0-2, clic Réviser lance /session)
// 2. Chapitre Haut rendement avec 0 carte due FSRS mais cartes éligibles -> clic "Réviser" lance mode: 'targeted', updateFsrs: false
// 3. Base vide : conserve l'état vide avec le bouton strict "Charger un exemple"
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/DashboardPagePhase4.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `ActivityHeatmap.tsx`, `UpcomingExamsCard.tsx`, `HighYieldCard.tsx`, compléter `DashboardPage.tsx`, et actualiser l'ancien test placeholder dans `ToolsPage.test.tsx`**

Vérifier aussi que `DashboardPagePhase3.test.tsx` passe toujours intégralement.

- [ ] **Step 4: Lancer la suite complète de vérification Phase 4**

Run: `npx vitest run --maxWorkers=2 && npm run lint && npm run build`
Expected: 100 % des tests PASS (Phases 1 + 2 + 3 + 4), 0 warning/error `oxlint`, build PWA réussi.

- [ ] **Step 5: Vérifier les gardes sécurité / terminologie / zéro dépendance**

Vérifier qu'aucun nouveau fichier ne contient « sangsue », de CDN externe, ou de `dangerouslySetInnerHTML` hors `MathText.tsx` et `ClozeView.tsx`, et que `package.json` est inchangé.

- [ ] **Step 6: Commit**

```bash
git add src/components/dashboard/ src/pages/DashboardPage.tsx src/pages/DashboardPagePhase4.test.tsx src/pages/ToolsPage.test.tsx
git commit -m "feat(phase4): complete Dashboard with streak, heatmap, exam countdowns, and high-yield chapters"
```
