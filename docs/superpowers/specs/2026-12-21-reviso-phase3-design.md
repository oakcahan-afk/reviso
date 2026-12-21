# Reviso — Phase 3 : Moteur FSRS & Les 4 Modes d'Entraînement

> Document de conception. Référence produit complète : [`SPEC.md`](../../../SPEC.md) (sections 3.3, 3.4, 4.2, 4.3, 4.5, 5, 6).
> Ce document ne couvre **que la Phase 3** et s'appuie sur les Phases 1 et 2 livrées sur `main`.

## 1. Intention

Les Phases 1 et 2 ont livré le socle PWA hors-ligne, l'arborescence à 5 niveaux et les 6 formats de cartes avec rendu KaTeX/chimie et éditeur intégré. La Phase 3 donne à Reviso son cœur d'apprentissage : un étudiant en chimie ou médecine peut **réviser quotidiennement avec l'algorithme FSRS**, **lisser son retard**, **passer des examens blancs d'annales notés au barème médecine (`/20`)**, **bachoter de manière ciblée** (notamment sur ses `Points faibles` ou les notions « Tombé X× ») et **travailler des résolutions guidées étape par étape**, le tout dans une interface plein écran pilotable au clavier sur ordinateur et à une main sur mobile.

Les journaux d'activité (`dailyActivity`, `studySessions`) et la progression (`cardProgress`) produits par la Phase 3 alimenteront directement le Tableau de maîtrise et le Dashboard complet en Phase 4.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (Phase 3)**
1. **Moteur FSRS pur (`src/engine/fsrs.ts`)** basé sur `ts-fsrs@5.4.2` : conversion `CardProgress <-> ts-fsrs Card`, aperçu des 4 prochains intervalles (*À revoir*, *Difficile*, *Bien*, *Facile*), mise à jour de progression (`reps`, `lapses`, `totalAttempts`, `correctAttempts`, `firstReviewedAt`), détection automatique **`Points faibles`** (`lapses >= 3`), plafond quotidien de nouvelles cartes (global et par matière), et lissage du retard (*« Lisser mon retard »*).
2. **Moteur de barèmes QCM/QCS (`src/engine/grading.ts`)** : barème médecine configurable (défaut `1 / 0,5 / 0,2 / 0`, surchargeable par matière via `customGradingScale`), QCS tout-ou-rien (`1 / 0`), calcul de note sur 20 et bilan d'erreurs.
3. **Détection des Annales (`src/engine/annales.ts`)** : reconnaissance des tags d'annale (`Annale 2024`, `Annale 2025`, `Annales …`), extraction d'année et calcul du compteur **« Tombé X× »** par nœud de l'arborescence.
4. **Constructeur de files (`src/engine/sessionQueue.ts`) & dépôt transactionnel (`src/db/reviews.ts`)** : génération des files pour les 4 modes, enregistrement atomique des révisions, journalisation `dailyActivity` + `studySessions`, lissage de retard en base et action « Envoyer mes erreurs en révision ».
5. **Pilotage clavier de `CardViewer` (`CardViewerHandle`)** : extension non cassante de `CardViewer` et de ses 5 vues pour que `Espace` déclenche l'action primaire (retourner / tout révéler / valider le QCM / cache suivant / étape suivante), plus mode contrôlé sur `QcmView` pour l'examen blanc.
6. **Interface plein écran de révision (`src/pages/StudySession.tsx`, route `#/session`)** : Session du jour, Révision ciblée et Résolution guidée, notation manuelle assistée (avec score QCM/QCS affiché), re-mise en file intra-session des étapes courtes (`1 min` / `10 min`), ajout d'indice à la volée, édition rapide sur place (`E`), raccourcis clavier complets (`Espace`, `1–4`, `H`, `E`, `F`, `Q`, `Échap`) et panneaux d'attente propres pour `F`/`Q` (Phase 4).
7. **Interface plein écran d'examen blanc (`src/pages/ExamSessionPage.tsx`, route `#/examen`)** : minuteur décroissant (avec soumission automatique à `00:00`), navigation libre entre questions, option masquage d'indice, bilan `/20` avec correction proposition par proposition et bouton **« Envoyer mes erreurs en révision »** (planification FSRS `due = maintenant` + lancement immédiat proposé).
8. **Onglet 3 — Entraînement (`src/pages/TrainingPage.tsx`)** : 4 sous-onglets (*Session du jour*, *Examen & Annales*, *Révision ciblée*, *Résolution guidée*).
9. **Intégrations Programme, Outils et Accueil** :
   - **Programme (`NodeScreen`, `NodeRow`, `NodeActionsMenu`) :** bouton *« Réviser »* direct sur chaque Matière, Chapitre et Sous-chapitre, badge *« Tombé X× »*, et réglage du barème QCM personnalisé par matière.
   - **Outils (`ToolsPage`) :** réglages FSRS (rétention cible, plafonds quotidiens global et par matière, seuil « Lisser mon retard ») et barème QCM par défaut.
   - **Accueil (`DashboardPage`) :** bloc compact *« Session du jour »* avec nombre de cartes dues et bouton *« Tout réviser »* (en attendant le tableau de bord complet de Phase 4).
10. `npx vitest run`, `npm run build` et `npm run lint` passent sans erreur ni avertissement.

**Non-objectifs (phases ultérieures)**
- Tableau rétrospectif de maîtrise 0–4, tâches hors-Anki, éditeur/lecteur réel des Fiches de synthèse (`F`), Carnet de questions (`Q`), Chronomètre/Pomodoro, Dashboard complet (streak, heatmap, comptes à rebours, haut rendement) : **Phase 4**.
- Import IA JSON (`zod`), Import CSV, Export sélectif, Bibliothèque, Backup complet et rappels : **Phase 5**.
- Gestion globale des tags (renommer/fusionner/supprimer) : **Phase 5** (ou Phase 4/5).
- Audit offline final et workflow GitHub Actions : **Phase 6**.

**Anti-objectifs**
- Aucun backend, aucun compte utilisateur, aucun appel réseau.
- Zéro occurrence du terme « sangsue » hors liste d'exclusion existante (`RESERVED_TAGS`) : utiliser exclusivement **`Points faibles`**.
- Ne jamais écrire **`Points faibles`** dans `Card.tags` : ce statut vit uniquement sur `CardProgress.isWeakPoint` (pour garantir qu'il ne soit jamais exporté en Phase 5).
- Aucune migration destructive de Dexie : le schéma v1 reste intact (tous les champs optionnels ajoutés sont non indexés).

## 3. Contraintes

- `ts-fsrs` est épinglé en exact `5.4.2` (`package.json`) ; `CardProgress` possède déjà `learning_steps?: number`.
- Deux champs optionnels non indexés sont ajoutés aux types TypeScript (sans changement de version Dexie) :
  - `CardProgress.firstReviewedAt?: string` (ISO timestamp posé une seule fois lors de la création de la ligne `cardProgress`, servant au décompte exact des nouvelles cartes introduites aujourd'hui) ;
  - `AppSettings.overdueSmoothingThreshold?: number` (défaut `20`, seuil de cartes en retard déclenchant le bouton *« Lisser mon retard »*).
- Les dates journalières (`DailyActivity.date`, début/fin de journée locale) sont calculées en **heure locale** (`YYYY-MM-DD` local) afin d'éviter un décalage à minuit UTC.
- Les cartes archivées (à l'un des 5 niveaux) et les cartes en pause (`seenInClass === false` à l'un des 3 niveaux) ne doivent **jamais** entrer dans la Session du jour (`isCardEligible`).
- Dans Dexie, ne pas indexer ni requêter par `.where()` sur des champs booléens (`isWeakPoint`, `seenInClass`, `archived`) : filtrer en mémoire.
- `updateSettings` dans `src/db/settings.ts` doit exécuter sa lecture/écriture dans une transaction `rw` sur `db.appSettings`.

## 4. Approches considérées

### Architecture des sessions

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Moteur pur découplé + routes plein écran dédiées (`#/session` et `#/examen`)** | Zéro duplication de `CardViewer`, bouton Retour mobile/navigateur natif, raccourcis clavier isolés d'`AppLayout`, branchement direct des panneaux `F`/`Q` et du chrono en Phase 4 | Un `ref` impératif sur `CardViewer` ; un `F5` en pleine session ramène proprement sur *Entraînement* (les cartes déjà notées sont toutefois sauvegardées en temps réel) |
| B. Overlay plein écran au-dessus de l'onglet actif + file persistée en `sessionStorage` | Survit à un `F5` accidentel | Bouton Retour mobile casse l'expérience, conflits de focus/clavier avec `AppLayout`, resynchronisation fragile si des cartes sont éditées/supprimées |

**Choix du propriétaire : Approche A.**

### Action « Envoyer mes erreurs en révision » (bilan d'examen blanc)

| Option | Comportement |
|---|---|
| **Option A (retenue par le propriétaire)** | Planifie immédiatement les cartes ratées (`score < 1`) pour révision FSRS (`due = maintenant`, en créant une progression si la carte était nouvelle) **et** propose de lancer immédiatement la session de rattrapage dessus |
| Option B | Ouvre seulement une session ciblée immédiate sans modifier les dates FSRS |

## 5. Conception détaillée

### 5.1 Moteur FSRS (`src/engine/fsrs.ts`)

- **Configuration `ts-fsrs` :**
  - `createFsrs(retention: number)` : retourne `fsrs(generatorParameters({ request_retention: clampRetention(retention), enable_fuzz: true, enable_short_term: true }))`.
  - `clampRetention(value)` : borne la rétention cible dans `[0.70, 0.97]` (défaut `0.90`).
- **Conversion :**
  - `progressToFsrsCard(progress: CardProgress | null, now: Date): FsrsCard` : si `progress === null`, retourne `createEmptyCard(now)`. Sinon reconstruit l'objet `Card` `ts-fsrs` avec `due: new Date(progress.due)`, `last_review: progress.last_review ? new Date(progress.last_review) : undefined`, `learning_steps: progress.learning_steps ?? 0`, et les autres champs numériques.
  - `fsrsCardToProgress(cardId, fsrsCard, prev, grade, now)`:
    - `reps`, `lapses`, `state`, `stability`, `difficulty`, `elapsed_days`, `scheduled_days`, `learning_steps`, `due: fsrsCard.due.toISOString()`, `last_review: now.toISOString()`.
    - `firstReviewedAt: prev?.firstReviewedAt ?? now.toISOString()`.
    - `totalAttempts: (prev?.totalAttempts ?? 0) + 1`.
    - `correctAttempts: (prev?.correctAttempts ?? 0) + (grade !== Rating.Again ? 1 : 0)`.
    - `isWeakPoint: (prev?.isWeakPoint ?? false) || fsrsCard.lapses >= 3`.
    - *Note sur `lapses` :* conformément à `ts-fsrs` / Anki, `lapses` s'incrémente lorsqu'une carte en état *Review* est notée *À revoir (1)*. Le statut `isWeakPoint` s'active automatiquement dès `lapses >= 3`.
- **Aperçu des 4 boutons (`previewRatings`) :**
  - Appelle `scheduler.repeat(card, now)` et retourne un tableau ordonné pour `[Rating.Again, Rating.Hard, Rating.Good, Rating.Easy]` avec `{ grade, label, nextDue, intervalMs, intervalLabel }`.
  - `formatIntervalLabel(intervalMs: number): string` (en français, sobre) :
    - `< 60 s` → `< 1 min`
    - `< 60 min` → `${Math.round(min)} min`
    - `< 24 h` → `${Math.round(hours)} h`
    - `< 30 j` → `${Math.round(days)} j`
    - `< 365 j` → `${Math.round(days / 30)} mois` (ou `1,5 mois` si `< 60 j` ; au choix simple : arrondi entier en mois `>= 1 mois`)
    - `>= 365 j` → `${(days / 365).toFixed(1).replace('.', ',')} an(s)` (ex. `1,2 an`, `2 ans`).
- **Re-mise en file intra-session :**
  - `INTRA_SESSION_WINDOW_MS = 20 * 60 * 1000` (20 minutes).
  - `applyReview(...)` retourne `{ progress, requeueInSession }` où `requeueInSession = (nextCard.state === State.Learning || nextCard.state === State.Relearning) && (nextCard.due.getTime() - now.getTime() <= INTRA_SESSION_WINDOW_MS)`.
- **Dates locales :**
  - `toLocalDateKey(date: Date): string` → `YYYY-MM-DD` en heure locale (`getFullYear`, `getMonth + 1`, `getDate`).
  - `startOfLocalDay(date: Date): Date` → `00:00:00.000` locale.
  - `endOfLocalDay(date: Date): Date` → `23:59:59.999` locale.
- **Plafond quotidien de nouvelles cartes :**
  - Une carte est considérée « introduite aujourd'hui » si `progress.firstReviewedAt` existe et `toLocalDateKey(new Date(progress.firstReviewedAt)) === toLocalDateKey(now)`.
  - `countIntroducedToday(progressList, cardsById, index, now)` retourne `{ global: number, bySubject: Map<string, number> }`.
  - Une carte nouvelle (sans `cardProgress`) rattachée à la matière `subjectId` est admissible tant que :
    - `globalUsed < settings.dailyNewCardLimit`, ET
    - `subjectUsed < (settings.subjectNewCardLimits[subjectId] ?? settings.dailyNewCardLimit)`.
- **Cartes dues, en retard et lissage (*« Lisser mon retard »*) :**
  - Carte **due** : `new Date(progress.due).getTime() <= endOfLocalDay(now).getTime()`.
  - Carte **en retard (overdue)** : `new Date(progress.due).getTime() < startOfLocalDay(now).getTime()`.
  - `computeSmoothedDueDates(overdueList: CardProgress[], days: number, now: Date): Array<{ cardId: string; newDue: string; dayOffset: number }>` :
    - Valide `days` entier entre `2` et `14`.
    - Trie `overdueList` par `due` croissant (les plus en retard d'abord), puis par `cardId` pour la stabilité.
    - Attribue `dayOffset = Math.floor((index * days) / total)` (les plus en retard passent dès `dayOffset = 0`, répartition équilibrée à ±1 carte/jour sur les `days` jours).
    - Pour `dayOffset === 0`, `newDue = now.toISOString()` ; pour `dayOffset > 0`, `newDue = startOfLocalDay(addDays(now, dayOffset)).toISOString()`.

### 5.2 Moteur de barèmes QCM/QCS (`src/engine/grading.ts`)

- `DEFAULT_QCM_GRADING_SCALE: QcmGradingScale = { zeroErrors: 1, oneError: 0.5, twoErrors: 0.2, threeOrMore: 0 }`.
- `gradeQcm(options: QcmOption[], selectedOptionIds: string[], scale: QcmGradingScale): GradeResult` :
  - `selectedSet = new Set(selectedOptionIds)` (filtré sur les `option.id` existants).
  - Pour chaque option :
    - `isCorrect && !selected` → `missedCorrects++`
    - `!isCorrect && selected` → `falsePositives++`
  - `errors = missedCorrects + falsePositives`.
  - **Règle copie blanche (décision prise) :** si `selectedSet.size === 0` (aucune proposition cochée, par ex. question passée ou fin du chronomètre), la note est **toujours `0`** (`score = 0`, `isPerfect = false`), afin d'éviter d'attribuer des points gratuits (`0,5` ou `0,2`) sur une question laissée vide.
  - Sinon (`selectedSet.size > 0`), `score`: `0 → scale.zeroErrors`, `1 → scale.oneError`, `2 → scale.twoErrors`, `>= 3 → scale.threeOrMore`.
  - Retourne `{ score, maxScore: 1, errors, falsePositives, missedCorrects, isPerfect: selectedSet.size > 0 && errors === 0 }`.
- `gradeQcs(options: QcmOption[], selectedOptionIds: string[]): GradeResult` :
  - `correctIds = options.filter(o => o.isCorrect).map(o => o.id)`.
  - `isPerfect = selectedOptionIds.length === 1 && correctIds.length === 1 && selectedOptionIds[0] === correctIds[0]`.
  - `score = isPerfect ? 1 : 0`, `errors = isPerfect ? 0 : 1`.
- `gradeCardAnswer(card, selectedOptionIds, scale)` : dispatche selon `card.type` (`qcm` ou `qcs`).
- `resolveCardGradingScale(card, index, settings)` : trouve l'ancêtre `type === 'subject'` de `card.chapterId` ; retourne `subject?.customGradingScale ?? settings.defaultQcmGradingScale`.
- `computeExamSummary(items: ExamGradedItem[])` :
  - `totalScore = sum(item.result.score)`, `maxScore = items.length`.
  - `scoreOutOf20 = maxScore > 0 ? Math.round((totalScore / maxScore) * 20 * 100) / 100 : 0`.
  - `perfectCount`, `partialCount` (`score > 0 && !isPerfect`), `zeroCount` (`score === 0`), `failedCardIds` (cartes avec `!result.isPerfect`, c.-à-d. toute carte où au moins une erreur a été commise, afin de toutes les proposer dans « Envoyer mes erreurs en révision »).
- `validateGradingScale(scale: QcmGradingScale): string | null` : vérifie que chaque valeur est un nombre fini dans `[0, 1]` et que `zeroErrors >= oneError >= twoErrors >= threeOrMore`.

### 5.3 Détection Annales & « Tombé X× » (`src/engine/annales.ts`)

- `isAnnaleTag(tag: string): boolean` : `/^annales?(?:\b|\s|$)/i.test(tag.trim())`.
- `extractAnnaleYear(tag: string): string | null` : si `isAnnaleTag(tag)`, renvoie la première année 4 chiffres (`/\b(19|20)\d{2}\b/`) trouvée, sinon `null`.
- `isAnnaleCard(card: Pick<Card, 'tags'>): boolean` : `card.tags.some(isAnnaleTag)`.
- `getCardAnnaleYears(card: Pick<Card, 'tags'>): string[]` : années uniques présentes sur les tags annales de la carte.
- `countAnnalesByNode(cards: Card[], index: NodeIndex, options?: { includeArchived?: boolean }): Map<string, number>` :
  - Par défaut `includeArchived = false` (ignore les cartes dans une branche archivée).
  - Pour chaque carte Annale, incrémente le compteur de son `subchapterId` (si présent), de son `chapterId`, et de tous ses ancêtres (`subject`, `semester`, `year`).
- `getAvailableAnnaleYears(cards: Card[]): string[]` : liste dédoublonnée triée par ordre décroissant (ex. `['2025', '2024']`).

### 5.4 Construction des files (`src/engine/sessionQueue.ts`)

- Helpers hiérarchiques :
  - `getCardSubjectId(card, index): string | null` : remonte les ancêtres de `card.chapterId` pour retourner l'ID du nœud `type === 'subject'`.
  - `isCardInScope(card, scopeNodeId: string | null, index: NodeIndex): boolean` : `true` si `scopeNodeId === null`, ou si `card.subchapterId === scopeNodeId`, ou `card.chapterId === scopeNodeId`, ou `scopeNodeId` figure parmi les ancêtres de `card.chapterId`.
  - `isCardArchived(card, index): boolean` : vérifie si le chapitre, le sous-chapitre ou l'un de leurs ancêtres est `archived === true`.
- **Mode 1 — `buildDailyQueue({ cards, progressMap, index, settings, scopeNodeId, now })` :**
  - Garde uniquement les cartes avec `isCardEligible(card, index)` et `isCardInScope(card, scopeNodeId, index)`.
  - Sépare :
    - **Dues :** cartes ayant un `progress` avec `due <= endOfLocalDay(now)`, triées par `due` croissant (plus anciennes d'abord), puis `card.id`.
    - **En retard (`overdueCards`) :** sous-ensemble des dues avec `due < startOfLocalDay(now)`.
    - **Nouvelles :** cartes sans `progress`, triées par ordre hiérarchique (`subject.order`, `chapter.order`, `subchapter?.order`, `card.createdAt`), filtrées par le plafond global restant et le plafond matière restant (en tenant compte de `countIntroducedToday` sur **toutes** les cartes de la base, pas seulement celles du périmètre).
  - File finale : `[...dueCards, ...admittedNewCards]`.
  - Retourne `{ queue, dueCards, overdueCards, newCards: admittedNewCards, totalAvailableNew: allNewInScope.length, remainingGlobalNewCap }`.
- **Mode 2 — `buildExamQueue({ cards, index, scopeNodeId, annalesOnly, annaleYears, questionCount, includePaused, rng })` :**
  - Filtre : `type === 'qcm' || type === 'qcs'`, `!isCardArchived(card, index)`, `isCardInScope`, `includePaused ? true : isCardEligible(card, index)`.
  - Si `annalesOnly` : `isAnnaleCard(card)` ; si `annaleYears.length > 0` : au moins une année de la carte figure dans `annaleYears`.
  - Mélange Fisher-Yates (avec `rng = Math.random` injectable pour les tests) puis tronque à `questionCount` (si défini).
- **Mode 3 — `buildTargetedQueue({ cards, progressMap, index, scopeNodeId, tags, weakPointsOnly, highYieldOnly, types, includePaused, shuffle, rng })` :**
  - Exclut les nœuds archivés ; si `!includePaused`, exige `isCardEligible(card, index)`.
  - Filtres combinables :
    - `scopeNodeId` ;
    - `tags.length > 0` → la carte possède au moins un tag parmi `tags` (comparaison insensible à la casse) ;
    - `weakPointsOnly` → `progressMap.get(card.id)?.isWeakPoint === true` ;
    - `highYieldOnly` → carte Annale **ou** appartenant à un chapitre dont `countAnnalesByNode > 0` ; lorsqu'activé et `!shuffle`, trie par score « Tombé X× » du chapitre décroissant (et cartes Annales en premier) ;
    - `types.length > 0` → `types.includes(card.type)`.
  - Mélange si `shuffle === true`.
- **Mode 4 — `buildGuidedQueue({ cards, index, scopeNodeId, tags, includePaused })` :**
  - `card.type === 'guided'`, hors archivés, `isCardInScope`, `includePaused ? true : isCardEligible`, filtre optionnel `tags`, trié par ordre du programme.

### 5.5 Dépôt transactionnel des révisions (`src/db/reviews.ts`)

- `recordCardReview({ cardId, grade, updateFsrs, retention, now })` :
  - Transaction `rw` sur `[db.cardProgress, db.dailyActivity]` :
    - Si `updateFsrs` : lit `prev = await db.cardProgress.get(cardId)`, calcule `applyReview(cardId, prev ?? null, grade, retention, now)`, écrit `db.cardProgress.put(result.progress)`.
    - Met à jour `db.dailyActivity` pour `date = toLocalDateKey(now)` : incrémente `cardsReviewed` de `1` (crée la ligne `{ date, cardsReviewed: 1, studySeconds: 0 }` si absente).
  - Retourne `{ progress, requeueInSession }`.
- `smoothOverdueCards(cardIds: string[], days: number, now?: Date)` :
  - Transaction `rw` sur `db.cardProgress` : récupère les lignes existantes, filtre celles réellement en retard (`due < startOfLocalDay(now)`), calcule `computeSmoothedDueDates`, applique `bulkPut` avec uniquement `due` modifié. Retourne le nombre de cartes lissées.
- `sendExamErrorsToReview(cardIds: string[], index: NodeIndex, now?: Date)` :
  - Transaction `rw` sur `[db.cards, db.cardProgress]` : pour chaque `cardId` unique existant :
    - si une ligne `CardProgress` existe : met à jour `due = nowIso` (sans altérer `stability`, `difficulty`, `reps`, `lapses`, `state`) ;
    - sinon : crée une ligne `CardProgress` à partir de `createEmptyCard(now)` avec `due = nowIso`, `firstReviewedAt = nowIso`, `isWeakPoint = false`, `totalAttempts = 1`, `correctAttempts = 0`.
  - **Ne modifie jamais `seenInClass`** (respect strict des 3 niveaux de pause). Compte séparément les cartes planifiées non éligibles car en pause (`pausedCount`) via `isCardEligible(card, index)` et retourne `{ scheduledCount, pausedCount }`.
- `logReviewSession({ subjectId, durationSeconds, cardsReviewed, startedAt, endedAt, incrementDailyCards = false })` :
  - Ignore si `cardsReviewed <= 0 && durationSeconds < 5`.
  - Transaction `rw` sur `[db.studySessions, db.dailyActivity]` : ajoute la `StudySession` (`id: newId()`, `mode: 'review'`, `durationSeconds: Math.max(1, Math.round(durationSeconds))`, `cardsReviewed`, `startedAt`, `endedAt`, `subjectId?`), additionne `durationSeconds` dans `dailyActivity` pour `toLocalDateKey(new Date(endedAt))`, et — si `incrementDailyCards === true` (utilisé par `ExamSessionPage`, contrairement à `StudySessionPage` qui incrémente déjà carte par carte via `recordCardReview`) — additionne aussi `cardsReviewed` (nombre de questions répondues) dans `dailyActivity.cardsReviewed`.

### 5.6 Extension de `CardViewer` et `QcmView`

- **`CardViewer` (`src/components/cards/CardViewer.tsx`) :**
  - Converti avec `forwardRef<CardViewerHandle, CardViewerProps>` (toutes les props existantes inchangées, 100 % rétrocompatible avec les tests Phase 2).
  - `CardViewerHandle = { triggerPrimaryAction: () => boolean }`.
  - Transmet un ref interne aux vues ayant une action progressive (`QcmView`, `OcclusionView`, `GuidedView`) et gère directement `flashcard` et `cloze` (`onRevealChange(true)`).
  - Ajoute les props optionnelles :
    - `qcmSelectedIds?: string[]`, `onQcmSelectedIdsChange?: (ids: string[]) => void`, `hideSubmitButton?: boolean` (utilisées en Mode Examen blanc pour naviguer sans révéler la correction),
    - `isWeakPoint?: boolean` (affiche le badge discret rouge/ambre **`Points faibles`** dans l'en-tête de la carte).
- **`QcmView` (`src/components/cards/QcmView.tsx`) :**
  - Supporte le mode contrôlé (`selectedIds` / `onSelectedIdsChange`) en plus de son état local par défaut.
  - Exposes `triggerPrimaryAction()` : si `!revealed`, appelle `handleSubmit()` et retourne `true`.
  - Fix HTML mineur Phase 2 : remplacer le `<div>` imbriqué dans `<span>` (explication par option) par `<span className="block ...">`.
- **`OcclusionView` & `GuidedView` :**
  - Exposent `triggerPrimaryAction()` :
    - `OcclusionView` : si `allRevealed` → `false` ; si `one_by_one` → `revealNext()` et `true` ; si `all_at_once` → `revealAll()` et `true`.
    - `GuidedView` : si `revealed` → `false` ; si `unlockedCount < steps.length` → `revealNextStep()` et `true` ; sinon → `revealAll()` (révèle la solution finale) et `true`.

### 5.7 Écran plein écran `StudySessionPage` (`src/pages/StudySession.tsx`, route `#/session`)

- Déclaré dans `src/router.tsx` comme route sœur de `AppLayout` (`{ path: 'session', element: <StudySessionPage /> }`, idem `{ path: 'examen', element: <ExamSessionPage /> }`).
- **Contrat d'entrée (`StudySessionConfig` dans `location.state`) :**
  ```ts
  export interface StudySessionConfig {
    mode: 'daily' | 'targeted' | 'guided';
    title: string;
    cardIds: string[];
    updateFsrs: boolean;
    subjectId?: string;
    returnTo?: string;
  }
  ```
- **Cycle de vie d'une carte :**
  1. Charge les cartes de la file depuis Dexie (avec `useLiveQuery` ou chargement initial + rafraîchissement live après édition `E`), leurs `cardProgress` et leurs médias (`useMediaMap`).
  2. Affiche `CardViewer` (`revealed={false}` au changement d'étape de file).
  3. Pour QCM/QCS, `onQcmSubmit(selectedIds)` calcule `gradeCardAnswer` avec `resolveCardGradingScale` et affiche un bandeau de score assisté (`1 / 1 pt · Sans faute`, `0,5 / 1 pt · 1 faute`, `0 / 1 pt · 3 fautes`).
  4. Une fois `revealed === true` :
     - Si `updateFsrs === true` : affiche les 4 boutons FSRS (`1 À revoir`, `2 Difficile`, `3 Bien`, `4 Facile`) avec l'intervalle prévisualisé par `previewRatings`. Au clic (ou touche `1–4`) : appelle `recordCardReview`, met à jour les stats de session ; si `requeueInSession === true` (et que la carte n'a pas déjà été re-mise plus de 5 fois dans cette session pour éviter un blocage infini), réinsère son `cardId` 3 positions plus loin (ou en fin de file) ; passe à la carte suivante.
     - Si `updateFsrs === false` : appelle un enregistrement léger `recordCardReview({ updateFsrs: false })` au passage « Carte suivante » (pour compter dans `dailyActivity.cardsReviewed` sans modifier FSRS).
  5. **Ajout d'indice à la volée (`H`) :** si `card.hint` existe, `H` affiche/masque l'indice. Si `card.hint` est vide, le bouton *« + Indice »* (ou la touche `H`) ouvre un petit champ inline/modale rapide permettant de saisir un indice et de l'enregistrer via `updateCard(card.id, { hint })`.
  6. **Édition rapide (`E`) :** ouvre `CardEditorModal` avec `card` ; à la sauvegarde (`onSaved`), recharge la carte sans perdre la position ni la file.
  7. **Panneaux `F` et `Q` (stubs propres prêts pour Phase 4) :**
     - `F` : panneau latéral droit (slide-over) intitulé *« Fiche de synthèse — <Nom du chapitre> »* indiquant que l'éditeur/lecteur de fiches arrive en Phase 4.
     - `Q` : modale/tiroir *« Carnet de questions »* pré-affichant le contexte (`Matière › Chapitre`) et indiquant que le carnet de questions arrive en Phase 4.
  8. **Raccourcis clavier (`SPEC.md` §5) :**
     - Ignorés si focus dans `INPUT`, `TEXTAREA`, `SELECT`, `[contenteditable="true"]`, ou si modale/panneau ouvert (sauf `Échap`).
     - `Espace` (avec `preventDefault()` pour éviter le scroll) : `triggerPrimaryAction()` si `!revealed` ; sinon si `!updateFsrs`, passe à la carte suivante.
     - `1` / `2` / `3` / `4` : note la carte si `revealed && updateFsrs` (empêche double-clic pendant sauvegarde).
     - `H` / `E` / `F` / `Q` / `Échap` : actions décrites ci-dessus.
  9. **Fin de session & sortie anticipée :**
     - À la fin de la file (ou au clic « Quitter »), appelle `logReviewSession` une seule fois (garde par ref anti-doublon).
     - Écran de fin : cartes révisées, durée, répartition des notes (si FSRS), alerte douce si des cartes sont passées en **`Points faibles`**, bouton « Terminer » vers `returnTo ?? '/entrainement'`.

### 5.8 Écran plein écran `ExamSessionPage` (`src/pages/ExamSessionPage.tsx`, route `#/examen`)

- **Contrat d'entrée (`ExamSessionConfig` dans `location.state`) :**
  ```ts
  export interface ExamSessionConfig {
    title: string;
    cardIds: string[];
    durationMinutes: number | null; // null = non chronométré
    hideHint: boolean;
    subjectId?: string;
    returnTo?: string;
  }
  ```
- **Phase passage :**
  - Conserve `answers: Record<string, string[]>` (sélections par `cardId`) et `currentIndex`.
  - Affiche `CardViewer` avec `revealed={false}`, `hideHint={config.hideHint}`, `hideSubmitButton={true}`, `qcmSelectedIds` et `onQcmSelectedIdsChange`.
  - Minuteur décrémenté chaque seconde si `durationMinutes !== null` ; à `0`, termine l'examen automatiquement (une seule fois) avec bannière *« Temps écoulé — copie rendue automatiquement »*.
  - Palette numérotée `1..N` pour naviguer librement + boutons *Précédent* / *Suivant* / *Rendre la copie* (avec `ConfirmDialog` si des questions restent sans réponse).
- **Phase bilan :**
  - Calcule `computeExamSummary` en résolvant le barème de chaque carte (`resolveCardGradingScale`).
  - Appelle `logReviewSession` avec `cardsReviewed = answeredCount` (nombre de questions ayant au moins 1 proposition cochée) et `incrementDailyCards: true` afin que l'examen blanc alimente `dailyActivity.cardsReviewed` et `studySeconds` sans double comptage.
  - Affiche : note `/20`, score brut, temps écoulé, répartition (sans faute / partiel / 0 pt).
  - Si `failedCardIds.length > 0` :
    - Bouton **« Envoyer mes erreurs en révision »** (`failedCardIds.length` erreur(s)) : appelle `sendExamErrorsToReview(failedCardIds, index)`, passe en état confirmé *« X erreur(s) ajoutée(s) à votre Session du jour »* (avec mention explicite si `pausedCount > 0` que les cartes en pause restent accessibles immédiatement ci-dessous et entreront dans la Session du jour dès que leur chapitre sera marqué « Vu en cours ») et affiche le bouton **« Réviser mes erreurs maintenant »** qui navigue vers `#/session` (`mode: 'daily'`, `cardIds: failedCardIds`, `updateFsrs: true`).
  - Liste de correction détaillée (onglets *Toutes* / *Erreurs uniquement*) : affiche chaque carte avec `QcmView` en mode `revealed={true}` et les `selectedIds` choisis par l'utilisateur + badge de note (`0,5 / 1 pt · 1 faute`) et explication globale.

### 5.9 Onglet 3 — Entraînement (`src/pages/TrainingPage.tsx`)

4 sous-onglets persistés par état local (ou query param `?tab=daily|exam|targeted|guided`) :
1. **Session du jour :**
   - Sélecteur de périmètre hiérarchique (Tout le programme / Matière / Chapitre / Sous-chapitre — liste plate indentée construite depuis `NodeIndex`, nœuds archivés exclus).
   - Carte récapitulative : nombre de cartes dues, nombre de nouvelles cartes disponibles aujourd'hui (et reste du plafond quotidien), nombre de cartes en retard.
   - Bouton principal **« Lancer la session »** (désactivé si 0 carte due et 0 nouvelle carte).
   - Bannière/bouton **« Lisser mon retard »** visible dès que `overdueCount >= (settings.overdueSmoothingThreshold ?? 20)` : ouvre une modale permettant de choisir `3`, `5`, `7` jours (ou un nombre entre `2` et `14`), prévisualisant le nombre de cartes par jour, puis appelle `smoothOverdueCards`.
2. **Examen & Annales :**
   - **Banque d'annales :** filtre Matière + filtre Année(s) + liste des chapitres concernés avec badge **« Tombé X× »** (comptant toutes les annales non archivées du chapitre, y compris non vues en cours, pour refléter le rendement réel à l'examen) et bouton rapide pour lancer une révision ciblée sur toutes les annales non archivées du chapitre.
   - **Générateur d'examen blanc :** périmètre, case *« Annales uniquement »* (cochée par défaut), sélection d'années d'annales, case *« Inclure les cartes non vues en cours »* (décochée par défaut, cohérent avec les Modes 3 et 4), nombre de questions (`10`, `20`, `30`, ou *Toutes*), durée (`15 min`, `30 min`, `45 min`, `60 min`, ou *Sans limite*), case *« Masquer le bouton Indice 💡 »* (cochée par défaut en examen), compteur en direct des QCM/QCS disponibles et bouton **« Démarrer l'examen »**.
3. **Révision ciblée :**
   - Filtres combinables : périmètre, tags existants (chips cliquables), interrupteur **`Points faibles`** uniquement, interrupteur **Notions les plus tombées (« Tombé X× »)**, format(s) de carte, case *« Inclure les cartes non vues en cours »*, option *« Ordre mélangé »*, et case **« Mettre à jour mon planning FSRS »** (décochée par défaut).
   - Compteur en direct + bouton **« Lancer la révision ciblée »**.
4. **Résolution guidée :**
   - Périmètre, filtre tags, case *« Inclure les cartes non vues en cours »*, case **« Mettre à jour mon planning FSRS »** (décochée par défaut), liste/aperçu des exercices disponibles + bouton **« Lancer la résolution guidée »** (ou lancement direct d'un exercice précis).

### 5.10 Intégrations Programme, Outils et Accueil

- **Programme (`src/components/program/*`) :**
  - `NodeScreen` & `NodeRow` : sur chaque `subject`, `chapter` et `subchapter` non archivé, bouton **« Réviser »** lançant `#/session` (`mode: 'daily'`, `updateFsrs: true`) sur la file quotidienne du nœud (affiche le nombre de cartes dues + nouvelles ; si 0 carte dans la session du jour, propose un état désactivé explicite ou « À jour »).
  - Badge discret **« Tombé X× »** sur les `chapter` et `subchapter` (et `subject` si pertinent) ayant `annaleCount > 0`.
  - `NodeActionsMenu` + `GradingScaleDialog` : au niveau `subject`, entrée *« Barème QCM »* permettant de définir un `customGradingScale` ou de revenir au barème par défaut (`updateNode(id, { customGradingScale })`).
- **Outils (`src/pages/ToolsPage.tsx`) :**
  - Carte **Répétition espacée (FSRS)** : rétention cible (`0,70` à `0,97`), plafond quotidien global de nouvelles cartes (`0` à `500`), plafonds personnalisés par matière (liste des matières actives avec saisie optionnelle ou réinitialisation au plafond global), seuil *« Lisser mon retard »* (`5` à `200`, défaut `20`).
  - Carte **Barème QCM par défaut** : champs 0 faute / 1 faute / 2 fautes / 3+ fautes avec validation (`validateGradingScale`) et bouton *« Rétablir les valeurs par défaut »*.
- **Accueil (`src/pages/DashboardPage.tsx`) :**
  - Si le programme n'est pas vide, affiche un bloc compact **Session du jour** (compteur global de cartes à réviser aujourd'hui + bouton **« Tout réviser »** + raccourci vers *Entraînement*) au-dessus de la note indiquant l'arrivée du tableau de bord complet en Phase 4.

## 6. Ce qui est laissé au constructeur

- Choix visuels fins (espacements, classes Tailwind cohérentes avec le thème neutre clair/sombre existant, icônes `lucide-react`).
- Libellés secondaires des états vides et transitions légères.
- Découpage interne des sous-composants dans `src/components/training/` et `src/components/session/`.
- Couverture de tests unitaires (moteurs purs `fsrs`, `grading`, `annales`, `sessionQueue`, dépôt `db/reviews`) et tests composants (`StudySession`, `ExamSessionPage`, `TrainingPage`, raccourcis clavier, réglages `ToolsPage`, intégration `NodeScreen`).
