# Reviso — Phase 4 : Tableau Rétrospectif & Modules « Études + »

> Document de conception. Référence produit complète : [`SPEC.md`](../../../SPEC.md) (sections 3.1, 3.4, 4.1, 4.2, 4.5, 5, 6).
> Ce document ne couvre **que la Phase 4** et s'appuie sur les Phases 1 à 3 livrées sur `main`.

## 1. Intention

Les Phases 1 à 3 ont livré le socle PWA hors-ligne, l'arborescence à 5 niveaux, les 6 formats de cartes, le moteur FSRS et les 4 modes d'entraînement. La Phase 4 apporte le **pilotage global des études** : un étudiant en chimie ou médecine peut suivre sa maîtrise chapitre par chapitre (en mode hybride auto + forçage manuel `0–4` et tâches hors-Anki), rédiger et consulter des **Fiches de synthèse** scientifiques (y compris en pleine session via `F`), noter ses doutes dans un **Carnet de questions** (y compris via `Q` en session), mesurer son temps de travail au **Chronomètre libre ou Pomodoro** en arrière-plan, et piloter sa journée depuis un **Dashboard Accueil complet** (streak, heatmap, comptes à rebours `J-XX`, chapitres *Haut rendement*).

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (Phase 4)**
1. **Moteur de maîtrise hybride (`src/engine/mastery.ts`)** : calcul automatique `0–4` basé sur le taux de réussite, la stabilité FSRS moyenne et la couverture des cartes actives du chapitre/sous-chapitre, surchargeable en 1 clic par `manualMastery`, statistiques par nœud (dernière révision, passages, taux de réussite) et classement **Haut rendement** (*« Tombé X× »* × maîtrise `0–2`).
2. **Moteur de statistiques Dashboard (`src/engine/dashboardStats.ts`)** : calcul du *streak* (jours consécutifs en heure locale), grille heatmap d'activité sur 12 semaines, comptes à rebours d'examens (`J-XX`), temps travaillé aujourd'hui / cette semaine / par matière, et liste des matières ayant des cartes dues.
3. **Parseur Markdown scientifique sécurisé (`src/engine/markdownSheet.ts`) & rendu `MarkdownMathPreview`** : zéro dépendance externe, rendu titres / listes / citations / blocs de code / séparateurs / blocs `$$...$$` et délégation du texte inline et des formules (`$...$`, `\ce{}`) à `MathText`, plus galerie d'images locales compressées (`Ctrl/Cmd+V`).
4. **Dépôts transactionnels** :
   - Extension `src/db/hierarchy.ts` : `setManualMastery` et `setOffAnkiTasks` (chapitre/sous-chapitre).
   - `src/db/studySheets.ts` : `upsertStudySheet` et `deleteStudySheet` avec nettoyage transactionnel des médias orphelins (`deleteOrphanMediaInTx`).
   - `src/db/questions.ts` : CRUD + bascule résolu (`resolved` / `resolvedAt`).
   - `src/db/timerSessions.ts` : `recordTimerSession` (`studySessions` + cumul `dailyActivity.studySeconds`).
5. **Programme — Tableau de suivi rétrospectif & Fiches (`ProgramPage`)** :
   - Basculeur **« Arborescence / Tableau de suivi »** en haut de l'onglet *Programme* (Option A validée).
   - Tableau filtrable par semestre/matière et niveau de maîtrise affichant toutes les colonnes de `SPEC.md` §4.2 : *Nom*, *Maîtrise 0–4* (code couleur strict + popover 1 clic + retour auto), *Dernière révision*, *Passages*, *Taux de réussite*, *Badge « Tombé X× »*, *Tâches hors-Anki* (*Cours lu*, *TD fait*, *Annales papier*), et *Accès Fiche de synthèse*.
   - En vue *Arborescence* (`NodeScreen` / `NodeRow`) : pastille de maîtrise `0–4` et bouton *« Fiche de synthèse »* sur tout chapitre et sous-chapitre.
6. **Fiches de synthèse (`StudySheetModal`, panneau `F` dans `StudySession`)** :
   - Éditeur Markdown enrichi (aperçu en direct, `MathToolbar`, collage d'images `Ctrl/Cmd+V` en mémoire jusqu'à l'enregistrement).
   - Branché en lecture + édition rapide dans le panneau latéral `F` de `StudySession` (remplaçant le placeholder Phase 3).
7. **Carnet de questions (`QuestionsTab`, panneau `Q` dans `StudySession`)** :
   - Onglet dédié dans **Outils** : ajout rapide, filtres par matière et statut (*En attente* / *Résolu*), champ réponse, bascule résolu, suppression confirmée.
   - Branché dans le panneau `Q` de `StudySession` (ajout rapide pré-lié à `subjectId`, `chapterId`, `cardId` + liste des questions en attente sur la carte/chapitre courant).
8. **Chronomètre libre / Pomodoro persistant (`TimerProvider`, `FloatingTimerBar`, `TimerTab`)** :
   - Mode Chronomètre libre et mode Pomodoro (durées travail/pause personnalisables, défaut `25 min / 5 min`), associé à une matière optionnelle, ancré sur `Date.now()` (sans dérive en arrière-plan) et persisté en `localStorage`.
   - Bandeau discret `FloatingTimerBar` affiché dans `AppLayout` **et** dans `StudySession` dès qu'un minuteur est actif ou en pause.
   - Statistiques jour / semaine / répartition par matière et historique récent dans **Outils › Chronomètre**.
9. **Dashboard Accueil complet (`DashboardPage`)** :
   - Bloc Session du jour (*« Tout réviser »* + liste rapide des matières ayant des cartes dues).
   - Compteur **Jours d'affilée (Streak)** & résumé temps travaillé (aujourd'hui / cette semaine) avec accès rapide Chronomètre.
   - **Calendrier d'activité (Heatmap 12 semaines)** sobre et accessible.
   - **Compte à rebours des examens (`J-XX`)** (semestres et matières actives).
   - **Top chapitres prioritaires (*Haut rendement*)** croisant *« Tombé X× »* et faible maîtrise (`0–2`), avec lancement direct en révision.
10. `npx vitest run`, `npm run build` et `npm run lint` passent sans erreur ni avertissement.

**Non-objectifs (phases ultérieures)**
- Import IA JSON (`zod`), Import CSV (`papaparse`), Export sélectif, Bibliothèque `/decks/manifest.json`, Sauvegarde complète `.reviso-backup.json` et bannière de rappel sauvegarde (100 cartes / 7 jours), gestion globale des tags : **Phase 5**.
- Audit 100 % hors-ligne final, code-splitting du bundle, responsive mobile QA et workflow GitHub Actions : **Phase 6**.

**Anti-objectifs**
- Aucune nouvelle dépendance npm (zéro `react-markdown`, zéro bibliothèque de graphiques).
- Aucun backend, aucun compte utilisateur, aucun bouton d'administration, aucun CDN externe.
- Aucun `dangerouslySetInnerHTML` en dehors de `MathText.tsx` et `ClozeView.tsx`.
- Zéro occurrence du terme « sangsue » (exclusivement **`Points faibles`**).
- Aucune migration de schéma Dexie (les 10 tables v1 de `src/db/database.ts` couvrent déjà 100 % des besoins Phase 4).

## 3. Contraintes

- Schéma Dexie v1 strictement inchangé (`studySheets`, `questions`, `studySessions`, `dailyActivity`, `hierarchyNodes`). Ne jamais requêter de champs booléens (`resolved`, `archived`, `seenInClass`) via `.where()` dans Dexie — filtrer en mémoire.
- Dates journalières calculées en **heure locale** (`toLocalDateKey`, `startOfLocalDay` de `src/engine/fsrs.ts`).
- Échelle visuelle stricte des 5 niveaux de maîtrise (`SPEC.md` §4.2) :
  - `0` : **Noir** — *Non vu / Non commencé*
  - `1` : **Rouge** — *En difficulté*
  - `2` : **Orange** — *En cours d'acquisition*
  - `3` : **Vert clair** — *Acquis*
  - `4` : **Vert foncé** — *Maîtrisé*
- `StudySheet` : les médias d'une fiche sont nettoyés à la modification et à la suppression via `deleteOrphanMediaInTx` (vérifiant `cards` ET `studySheets`), et les images nouvellement collées restent en mémoire (`DraftImage`) jusqu'à l'enregistrement (zéro média orphelin sur annulation).
- `SessionSidePanels.tsx` (`F` et `Q`) : piège de focus clavier + restauration du focus à la fermeture + blocage des raccourcis `StudySession` pendant la saisie (seul `Échap` ferme le panneau).

## 4. Approches considérées

### Architecture Phase 4 (Markdown des Fiches & Chronomètre persistant)

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Moteurs purs (`mastery`, `dashboardStats`, `markdownSheet` sur `MathText`) + `TimerProvider` global monté dans le routeur** | Zéro nouvelle dépendance, cohérence totale avec `MathText` KaTeX/`\ce{}` et `db/media.ts`, zéro `dangerouslySetInnerHTML` additionnel, bandeau Chronomètre temps réel dans `AppLayout` et `StudySession` sans dérive (`Date.now()`) | Markdown ciblé pour la prise de notes scientifique (titres, listes, citations, code, séparateurs, formules, images) sans tableaux GFM imbriqués complexes |
| B. `react-markdown` + `remark-gfm` + chrono découplé sans contexte global | Markdown GFM exhaustif | Alourdit le bundle PWA, risque de conflits délimiteurs math/chimie avec `MathText`, bandeau chrono en session plus fragile |

**Choix du propriétaire : Approche A.**

### Accès au Tableau de suivi rétrospectif dans *Programme*

| Option | Comportement |
|---|---|
| **Option A (retenue par le propriétaire)** | Basculeur **« Arborescence / Tableau de suivi »** en haut de l'onglet *Programme* (vue globale filtrable par semestre/matière + pastille de maîtrise et accès Fiche dans l'Arborescence) |
| Option B | Tableau uniquement à l'intérieur d'une Matière, sans vue globale |

## 5. Conception détaillée

### 5.1 Moteur de maîtrise hybride & Haut rendement (`src/engine/mastery.ts`)

- **Constantes & métadonnées visuelles (`MASTERY_LEVELS`) :**
  - `0` : label `'Non vu'`, description `'Non vu / Non commencé'`, couleur Noir (`bg-neutral-900 text-white dark:bg-neutral-950 dark:border dark:border-neutral-600`)
  - `1` : label `'En difficulté'`, couleur Rouge (`bg-red-600 text-white`)
  - `2` : label `'En cours'`, description `'En cours d\'acquisition'`, couleur Orange (`bg-amber-500 text-white`)
  - `3` : label `'Acquis'`, couleur Vert clair (`bg-lime-500 text-neutral-950` ou `bg-emerald-400 text-neutral-950`)
  - `4` : label `'Maîtrisé'`, couleur Vert foncé (`bg-emerald-700 text-white`)
- **Sélection des cartes d'un nœud (`getNodeCardsForMastery`) :**
  - Pour un `subchapter` : cartes non archivées avec `card.subchapterId === node.id && card.seenInClass`.
  - Pour un `chapter` : cartes non archivées avec `card.chapterId === node.id && card.seenInClass` et dont le `subchapter` éventuel a `seenInClass === true` (ou si `node.seenInClass === false`, on garde les cartes avec `card.seenInClass === true` du chapitre pour ne pas effacer l'historique d'un chapitre mis en pause ; dans tous les cas, un chapitre archivé n'apparaît pas dans les classements actifs).
- **Calcul automatique (`computeAutoMastery(cards, progressMap)`) :**
  - Extrait les cartes révisées (`progress && progress.totalAttempts > 0`).
  - Si `reviewed.length === 0` → `0`.
  - Calcule `totalAttempts = sum(p.totalAttempts)`, `correctAttempts = sum(p.correctAttempts)`, `successRate = correctAttempts / totalAttempts`, `avgStability = mean(p.stability)`, `coverage = reviewed.length / cards.length`.
  - Paliers :
    - `successRate >= 0.85 && avgStability >= 14 && coverage >= 0.8` → `4`
    - `successRate >= 0.75 && avgStability >= 5 && coverage >= 0.6` → `3`
    - `successRate >= 0.5` → `2`
    - sinon → `1`
- **`computeNodeMastery(node, cards, progressMap, index, annaleCounts)` :**
  - `totalPasses` = somme de `progress.totalAttempts` sur les cartes de maîtrise du nœud (cohérent avec `successRate = sum(correctAttempts) / sum(totalAttempts)`, affiché en entier dans la colonne *Passages*).
  - `lastReviewAt` = date ISO `progress.last_review` la plus récente parmi les cartes révisées du nœud (ou `null`).
  - Retourne `NodeMasteryStats`:
    ```ts
    export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

    export interface NodeMasteryStats {
      nodeId: string;
      level: MasteryLevel;
      autoLevel: MasteryLevel;
      isManual: boolean;
      lastReviewAt: string | null;
      totalPasses: number;
      successRate: number | null; // 0..1 ou null si 0 tentative
      totalCards: number;
      reviewedCards: number;
      annaleCount: number;
    }
    ```
- **`computeHighYieldChapters({ index, cards, progressMap, settings, now, limit = 5 })` :**
  - Parcourt les chapitres non archivés **et vus en cours** (`!isNodeArchivedEffective(index, ch.id) && ch.seenInClass === true`), afin qu'un chapitre futur non encore abordé en cours n'encombre pas les priorités.
  - Garde ceux qui ont `annaleCount > 0` **et** `mastery.level <= 2`.
  - Score de priorité : `annaleCount * (3 - mastery.level)` décroissant, bris d'égalité par `annaleCount` décroissant, puis `mastery.level` croissant, puis `chapter.name` (`localeCompare('fr')`).
  - Retourne les `limit` premiers avec `{ chapter, subject, annaleCount, mastery, dailyCardIds, eligibleCardIds }` (si `dailyCardIds.length > 0`, le bouton *« Réviser »* lance une Session du jour FSRS `mode: 'daily', updateFsrs: true` ; sinon, si `eligibleCardIds.length > 0`, il lance une révision ciblée libre `mode: 'targeted', updateFsrs: false` sur les cartes éligibles du chapitre sans dérégler le planning FSRS).

### 5.2 Moteur de statistiques Dashboard (`src/engine/dashboardStats.ts`)

- **Streak (`computeStreak(activities: DailyActivity[], now: Date)`) :**
  - Construit `activeDates: Set<string>` des `date` avec `cardsReviewed > 0 || studySeconds > 0`.
  - `todayKey = toLocalDateKey(now)`, `yesterdayKey = toLocalDateKey(shiftDays(now, -1))`.
  - `activeToday = activeDates.has(todayKey)`.
  - `currentStreak` : si `activeToday`, compte les jours consécutifs en reculant depuis `todayKey` ; sinon si `activeDates.has(yesterdayKey)`, compte les jours consécutifs en reculant depuis `yesterdayKey` ; sinon `0`.
  - `longestStreak` : plus longue séquence consécutive dans `activeDates`.
- **Heatmap d'activité (`buildActivityHeatmap(activities, now, weeks = 12)`) :**
  - Aligne la grille sur des semaines Lun→Dim se terminant à la fin de la semaine contenant `now` (ou s'arrêtant à `today` avec les jours futurs de la semaine marqués `isFuture: true`).
  - Pour chaque jour, `score = cardsReviewed + Math.floor(studySeconds / 180)` → `intensity: 0 | 1 | 2 | 3 | 4` (`0`: `0`, `1`: `1–5`, `2`: `6–15`, `3`: `16–30`, `4`: `> 30`).
  - Retourne `{ weeks: HeatmapDay[][], totalCards, totalSeconds }` avec `date`, `cardsReviewed`, `studySeconds`, `intensity`, `isToday`, `isFuture`.
- **Comptes à rebours d'examens (`getUpcomingExams(index, now)`) :**
  - Nœuds non archivés (ni directement ni par héritage) de type `semester` ou `subject` ayant `examDate` valide (`YYYY-MM-DD`).
  - Calcule `daysRemaining` en jours calendaires locaux par rapport à `startOfLocalDay(now)`.
  - Garde `daysRemaining >= 0`, trie par `daysRemaining` croissant puis nom. Retourne `{ node, parentLabel, examDate, daysRemaining }[]`.
- **Temps travaillé (`computeStudyTimeStats(sessions, activities, index, now)`) & règle anti-double-comptage :**
  - `todaySeconds` : depuis `activities` pour `toLocalDateKey(now)`.
  - `weekSeconds` : somme de `dailyActivity.studySeconds` du lundi de la semaine locale courante (`startOfLocalWeek(now)`) jusqu'à `todayKey` inclus.
  - **Anti-double-comptage Chronomètre × Session de révision (décision prise) :**
    - Dans `StudySessionPage`, un compteur léger suit le nombre de secondes écoulées pendant lesquelles le Chronomètre/Pomodoro tourne en phase `work` (`overlapSeconds`), et transmet `dailyStudySeconds = Math.max(0, durationSeconds - overlapSeconds)` à `logReviewSession` (`src/db/reviews.ts`), afin que 25 min de flashcards faites pendant un Pomodoro de 25 min n'ajoutent pas 50 min dans `dailyActivity.studySeconds`.
    - Pour `bySubject` (semaine en cours, depuis `studySessions` dont `toLocalDateKey(new Date(endedAt))` est dans `[mondayKey, todayKey]`), les intervalles `[startedAt, endedAt]` qui se chevauchent au sein d'une même matière (ou d'une session `review` couverte par un `stopwatch`/`pomodoro`) sont fusionnés par union d'intervalles (`mergeTimeIntervals`) avant cumul — garantissant un temps exact sans double comptage. Regroupe les sessions sans `subjectId` sous `'Général'`, trié par durée décroissante.
  - Dans **Outils › Chronomètre (`TimerTab`)**, les totaux (*Aujourd'hui*, *Cette semaine*, *Répartition par matière*) utilisent `computeStudyTimeStats` (cohérents avec le Dashboard), tandis que l'**historique récent** (10 dernières entrées) filtre strictement sur `mode === 'stopwatch' || mode === 'pomodoro'`.
  - `formatDurationHuman(seconds: number): string` : `0` → `0 min`, `1..59 s` → `< 1 min`, `< 3600 s` → `24 min`, `>= 3600 s` → `1 h 25`.
- **Matières avec cartes dues (`getSubjectsWithDueCards(cards, progressMap, index, settings, now)`) :**
  - Pour chaque matière non archivée, calcule `buildDailyQueue` sur son `scopeNodeId` ; garde celles avec `queue.length > 0`, trie par `queue.length` décroissant.

### 5.3 Parseur Markdown scientifique sécurisé (`src/engine/markdownSheet.ts`) & `MarkdownMathPreview`

- `parseMarkdownSheet(input: string): MarkdownBlock[]` (pur, normalise `\r\n?` → `\n`) :
  - `{ type: 'heading'; level: 1 | 2 | 3; text: string }` (`#`, `##`, `###`)
  - `{ type: 'code'; language?: string; code: string }` (clôtures ```` ``` ````)
  - `{ type: 'math-block'; expr: string }` (bloc `$$...$$` multi-lignes sur lignes dédiées)
  - `{ type: 'hr' }` (`---` ou `***`)
  - `{ type: 'blockquote'; text: string }` (lignes `> ...` regroupées)
  - `{ type: 'list'; ordered: boolean; items: string[] }` (lignes `- ` / `* ` ou `1. ` regroupées)
  - `{ type: 'paragraph'; text: string }` (lignes consécutives non vides)
- `MarkdownMathPreview` (`src/components/sheets/MarkdownMathPreview.tsx`) :
  - Rend chaque bloc en éléments React natifs (`h1`/`h2`/`h3`, `ul`/`ol`, `blockquote`, `pre > code`, `hr`, `p`), en déléguant le contenu inline à `<MathText text={...} />` (et `math-block` à `<MathText text={`$$\n${expr}\n$$`} />`).
  - Affiche les images attachées (`mediaIds`) via `CardMediaGallery`.
  - Zéro `dangerouslySetInnerHTML` direct dans ce composant.

### 5.4 Dépôts transactionnels

- **`src/db/hierarchy.ts` :**
  - `setManualMastery(id: string, level: MasteryLevel | null): Promise<void>` : transaction `rw` sur `db.hierarchyNodes` ; vérifie `chapter` ou `subchapter` ; si `level === null` supprime `manualMastery`, sinon valide `0 | 1 | 2 | 3 | 4` et enregistre + `updatedAt`.
  - `setOffAnkiTasks(id: string, patch: Partial<{ courseRead: boolean; tdDone: boolean; paperAnnalesDone: boolean }>): Promise<void>` : transaction `rw` sur `db.hierarchyNodes` ; vérifie `chapter` ou `subchapter` ; fusionne avec les défauts `false` et met à jour `lastUpdated = nowIso()` + `updatedAt`.
- **`src/db/studySheets.ts` :**
  - `class StudySheetError extends Error`
  - `findSheetForNode(sheets: StudySheet[], chapterId: string, subchapterId?: string | null): StudySheet | undefined` : trouve la fiche correspondant exactement à `(chapterId, subchapterId ?? null)`.
  - `upsertStudySheet(input: { id?: string; chapterId: string; subchapterId?: string | null; title: string; contentMarkdown: string; existingMediaIds: string[]; newMedia?: MediaItem[] }): Promise<StudySheet>` :
    - Transaction `rw` sur `[db.hierarchyNodes, db.cards, db.studySheets, db.media]` :
    - Valide `chapterId` (`type === 'chapter'`) et `subchapterId` (`type === 'subchapter' && parentId === chapterId` si fourni).
    - Valide qu'au moins le contenu Markdown ou 1 image est non vide (sinon `StudySheetError`).
    - Enregistre les `newMedia` dans `db.media`, met à jour ou crée la `StudySheet` (réutilisant la fiche existante de `(chapterId, subchapterId ?? null)` si `id` n'est pas fourni), puis nettoie les médias retirés via `deleteOrphanMediaInTx`.
  - `deleteStudySheet(id: string): Promise<void>` :
    - Transaction `rw` sur `[db.cards, db.studySheets, db.media]` : supprime la fiche et nettoie ses `mediaIds` devenus orphelins via `deleteOrphanMediaInTx`.
- **`src/db/questions.ts` :**
  - `class QuestionError extends Error`
  - `createQuestion(input: { subjectId: string; chapterId?: string; cardId?: string; text: string }): Promise<Question>` : transaction `rw` sur `[db.hierarchyNodes, db.questions]` ; valide texte non vide et `subjectId` (`type === 'subject'`).
  - `updateQuestion(id: string, patch: { text?: string; answer?: string; resolved?: boolean }): Promise<Question>` : transaction `rw` sur `db.questions` ; met à jour `resolvedAt` lors des transitions de `resolved`.
  - `deleteQuestion(id: string): Promise<void>`.
- **`src/db/timerSessions.ts` :**
  - `recordTimerSession(params: { subjectId?: string; mode: 'stopwatch' | 'pomodoro'; durationSeconds: number; startedAt: string; endedAt: string }): Promise<StudySession | null>` :
    - Retourne `null` si `durationSeconds < 5`.
    - Transaction `rw` sur `[db.studySessions, db.dailyActivity]` : insère la `StudySession` et ajoute `Math.round(durationSeconds)` à `dailyActivity.studySeconds` du jour local (`toLocalDateKey(new Date(endedAt))`, créant la ligne avec `cardsReviewed: 0` si absente).

### 5.5 Chronomètre / Pomodoro persistant (`TimerContext` & `FloatingTimerBar`)

- **`src/contexts/TimerContext.tsx`** monté dans un composant racine `RootLayout` de `src/router.tsx` (enveloppant à la fois `AppLayout`, `StudySessionPage` et `ExamSessionPage`) :
  - État persisté sous `localStorage['reviso-active-timer-v1']` :
    - `mode: 'stopwatch' | 'pomodoro'`
    - `phase: 'work' | 'break'`
    - `status: 'idle' | 'running' | 'paused'`
    - `subjectId: string | null`
    - `workMinutes: number` (défaut `25`, borné `1..120`)
    - `breakMinutes: number` (défaut `5`, borné `1..60`)
    - `accumulatedSeconds: number`
    - `startedAtMs: number | null` (timestamp de reprise courante)
    - `sessionStartedAtIso: string | null` (ISO du début de la session courante)
    - `lastNotice: string | null` (ex. *« Cycle Pomodoro terminé (25 min enregistrées) — pause prête. »*)
  - Actions exposées : `setMode`, `setSubjectId`, `setPomodoroDurations(workMinutes, breakMinutes)`, `start()`, `pause()`, `resume()`, `stopAndSave()`, `resetDiscard()`, `startBreak()`, `skipBreak()`, `dismissNotice()`.
  - Calcul du temps affiché :
    - En `stopwatch` : croissant `elapsedSeconds`.
    - En `pomodoro` : décroissant `Math.max(0, targetSeconds - elapsedSeconds)`.
    - Tick `setInterval(1000)` + écouteur `visibilitychange` pour recalcul instantané sur horloge réelle (`Date.now()`).
  - Fin automatique d'un cycle Pomodoro **Travail** : enregistre la session (`recordTimerSession` avec garde anti-doublon), bascule en `phase: 'break'`, `status: 'paused'`, `accumulatedSeconds: 0`, et affiche `lastNotice`. Fin automatique d'une **Pause** : repasse en `phase: 'work'`, `status: 'idle'`, prêt pour le cycle suivant (aucune écriture dans `studySessions`).
- **`src/components/timer/FloatingTimerBar.tsx`** :
  - Rendu dans `AppLayout` (au-dessus d'`<Outlet />`) et dans `StudySessionPage` (juste sous l'en-tête de session) uniquement lorsque `status === 'running' || status === 'paused'` ou qu'une `lastNotice` est active.
  - Compact, sobre, non intrusif : badge mode/phase, nom de la matière, compteur `mm:ss`, boutons *Pause/Reprendre*, *Terminer* (enregistre la session), et lien *Ouvrir* vers `/outils?tab=timer`.

### 5.6 Fiches de synthèse (`StudySheetEditor`, `StudySheetModal`, panneau `F`)

- **`src/components/sheets/StudySheetEditor.tsx`** :
  - Mode *Lecture* (par défaut si la fiche existe déjà) et mode *Édition* (par défaut si aucune fiche n'existe encore), avec aperçu en direct (`MarkdownMathPreview`) sur desktop ou bascule *Éditer / Aperçu* sur mobile.
  - Champ titre (pré-rempli avec le nom du chapitre/sous-chapitre), `MathToolbar` reliée au `<textarea>` Markdown, collage `Ctrl/Cmd+V` d'images + `ImageAttachmentBar` (gérant les `DraftImage` en mémoire jusqu'à l'enregistrement, même pattern que `CardEditor`), boutons *Enregistrer*, *Annuler* et *Supprimer la fiche* (avec `ConfirmDialog`).
- **`src/components/sheets/StudySheetModal.tsx`** : modale large (`size="xl"`) utilisée depuis *Programme* (vue Arborescence et Tableau de suivi).
- **Intégration `SessionSidePanels.tsx` (`F` dans `StudySession`)** :
  - Affiche la fiche du chapitre (ou sous-chapitre, avec sélecteur rapide si la carte est dans un sous-chapitre) en mode lecture + bouton *Modifier* / *Créer la fiche* directement dans le panneau latéral, sans perdre la session en cours.

### 5.7 Carnet de questions (`QuestionsTab` & panneau `Q`)

- **`src/components/tools/QuestionsTab.tsx`** :
  - Formulaire d'ajout rapide (sélecteur Matière active, sélecteur Chapitre optionnel dépendant de la matière, champ question).
  - Filtres combinables : Matière (*Toutes* / matière active) + Statut (*En attente* par défaut / *Résolues* / *Toutes*) + compteur de questions en attente.
  - Carte question : contexte `Matière › Chapitre` (+ lien aperçu si `cardId` existe), texte, zone de réponse enregistrable, bouton *Marquer résolu* / *Rouvrir*, et *Supprimer* (avec `ConfirmDialog`).
- **Intégration `SessionSidePanels.tsx` (`Q` dans `StudySession`)** :
  - Formulaire d'ajout rapide pré-lié automatiquement à `(subjectId, chapterId, cardId)` de la carte en cours.
  - Liste des questions existantes sur cette carte ou ce chapitre avec possibilité de marquer résolue à la volée.
  - Piège de focus clavier dans `SessionSidePanels.tsx` (focus initial sur le premier contrôle focalisable ou le bouton fermer, `Tab` bouclé dans le tiroir, restauration du focus à la fermeture).

### 5.8 Programme — Tableau de suivi rétrospectif (`MasteryTableView`, `MasteryBadge`)

- **`ProgramPage.tsx`** :
  - Ajoute un sélecteur segmenté **« Arborescence » | « Tableau de suivi »** en haut de la page (supporte `?view=tree|table`, défaut `tree`).
- **`src/components/program/MasteryBadge.tsx`** :
  - Pastille couleur stricte `0–4` avec libellé accessible (`aria-label="Maîtrise : 3 — Acquis (automatique)"` ou `"(manuel)"`).
  - Composant `MasteryPicker` (popover en 1 clic) proposant les 5 niveaux `0–4` + indication du niveau calculé automatiquement + bouton *« Revenir en auto »* lorsque `isManual === true`.
- **`src/components/program/MasteryTableView.tsx`** :
  - Filtres : Semestre / Matière (*Tout* ou un nœud), Niveau de maîtrise (*Tous* ou `0–4`). Respecte `showArchived`.
  - Lignes : chapitres et sous-chapitres groupés sous leur Matière (avec pastille couleur de la matière).
  - Colonnes exactes `SPEC.md` §4.2 :
    1. *Nom* (bouton naviguant vers la fiche du nœud dans l'arborescence)
    2. *Maîtrise (0–4)* (`MasteryPicker` 1 clic + badge discret *Manuel* si forcé)
    3. *Dernière révision* (date relative courte FR ou `—`)
    4. *Passages* (`totalPasses`)
    5. *Réussite* (`XX %` ou `—`)
    6. *Annales* (badge *« Tombé X× »* si `annaleCount > 0`, sinon `—`)
    7. *Hors-Anki* (3 cases à cocher : *Cours*, *TD*, *Annales* appelant `setOffAnkiTasks`)
    8. *Fiche* (bouton ouvrant `StudySheetModal`, mis en évidence si une fiche existe déjà)
- **`NodeScreen.tsx` & `NodeRow.tsx`** (vue Arborescence) :
  - Sur chaque chapitre/sous-chapitre : affiche `MasteryBadge` (et `MasteryPicker` cliquable dans l'en-tête `NodeScreen`) + bouton *« Fiche de synthèse »* dans l'en-tête `NodeScreen` ouvrant `StudySheetModal`.

### 5.9 Onglet 5 — Réorganisation de `ToolsPage.tsx`

- 3 sous-onglets propres pilotés par `?tab=questions|timer|settings` (défaut `questions`, suivant l'ordre de `SPEC.md` §4.5) :
  1. **Carnet de questions** (`QuestionsTab`)
  2. **Chronomètre** (`TimerTab` : contrôles Chronomètre/Pomodoro, sélecteur matière, durées travail/pause, stats jour/semaine/matière, historique récent)
  3. **Paramètres** (sections existantes : Apparence, Répétition espacée FSRS, Barème QCM par défaut, Exemple)
- Mise à jour des tests existants `ToolsPage.test.tsx` et `ToolsPagePhase3.test.tsx` pour ouvrir `/outils?tab=settings` (ou cliquer l'onglet *Paramètres*) tout en conservant 100 % de leurs assertions.

### 5.10 Dashboard Accueil complet (`DashboardPage.tsx` + `src/components/dashboard/*`)

- Si le programme est vide (`index.byId.size === 0`) : conserve exactement l'état vide avec `<LoadDemoButton />` (« Charger un exemple »).
- Sinon, affiche un tableau de bord sobre et hiérarchisé :
  1. **Session du jour :** compteur global + détail dues/nouvelles + bouton principal **« Tout réviser »** + chips/liste rapide des matières ayant des cartes dues (clic lance `#/session` sur cette matière).
  2. **Ligne Synthèse (2 cartes) :**
     - **Jours d'affilée (Streak)** : nombre de jours consécutifs, indicateur *« Validé aujourd'hui »* ou *« À valider aujourd'hui »*, record personnel.
     - **Temps travaillé** : aujourd'hui + cette semaine + bouton rapide **« Ouvrir le chronomètre »** (`/outils?tab=timer`).
  3. **Calendrier d'activité :** heatmap 12 semaines (lundi→dimanche, 5 niveaux d'intensité vert/émeraude sobre, légende, info-bulles par jour).
  4. **Examens à venir (`J-XX`) :** liste triée des prochains examens (semestres/matières avec date), badge `J-XX` (ou `Aujourd'hui`), état vide discret si aucune date renseignée.
  5. **Chapitres prioritaires (*Haut rendement*) :** top 5 des chapitres avec *« Tombé X× »* et maîtrise `0–2`, pastille couleur maîtrise + badge « Tombé X× » + bouton rapide *« Réviser »* (lançant la session du jour sur ce chapitre, ou révision ciblée des cartes du chapitre si 0 carte due en FSRS).

## 6. Ce qui est laissé au constructeur

- Choix visuels fins (espacements, classes Tailwind neutres clair/sombre cohérentes avec les Phases 1–3, icônes `lucide-react`).
- Libellés secondaires des états vides et formats courts de dates relatives.
- Découpage interne des sous-composants dans `src/components/dashboard/`, `src/components/sheets/`, `src/components/tools/` et `src/components/timer/`.
- Couverture de tests unitaires et d'intégration (moteurs purs, dépôts, `TimerContext` + `FloatingTimerBar`, `StudySheetModal` + panneau `F`, `QuestionsTab` + panneau `Q`, `MasteryTableView`, `ToolsPage`, `DashboardPage`).
