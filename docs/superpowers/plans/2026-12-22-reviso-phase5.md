# Reviso Phase 5 — Import/Export, Bibliothèque & Sauvegardes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Livrer l'import massif IA / paquets `.json` (`zod`) avec prompt prêt à l'emploi et fusion intelligente par UUID (comparateur de conflits cartes & fiches), l'import CSV (`papaparse`, Excel/Numbers), l'export sélectif sans fuite de données privées, l'onglet Bibliothèque branché sur `/public/decks/manifest.json` (cache hors-ligne + mise à jour), la sauvegarde complète `.reviso-backup.json` (10 tables) avec rappels (100 cartes / 7 jours), le gestionnaire global de tags et l'espace de stockage dans *Outils › Paramètres*.

**Architecture:** Zéro nouvelle dépendance npm (`zod@4.6.7` et `papaparse@5.7.2` sont déjà installés) et zéro migration de schéma Dexie v1. Format JSON versionné unifié (`schemaVersion: 1`) géré par des moteurs purs (`deckSchema.ts`, `deckMerge.ts`, `csvImport.ts`, `backupReminder.ts`) et des dépôts transactionnels (`src/db/backup.ts`, `src/db/tags.ts`). Séparation stricte Officiel / Utilisateur : seul `LibraryTab` (via `/public/decks/manifest.json`) marque `isOfficial: true` et met à jour `installedDecks`.

**Tech Stack:** Stack Phases 1–4 inchangée (Vite 8, React 19, TypeScript, Tailwind CSS v4, Dexie 4 + `dexie-react-hooks`, `zod@4.6.7`, `papaparse@5.7.2`, `lucide-react`, `react-router` 8, `vite-plugin-pwa`, Vitest + jsdom + Testing Library + `fake-indexeddb`, Oxlint). Aucune nouvelle dépendance npm.

**Spec:** [`docs/superpowers/specs/2026-12-22-reviso-phase5-design.md`](../specs/2026-12-22-reviso-phase5-design.md) et [`SPEC.md`](../../../SPEC.md) (§1.2, §2.2, §3.4, §4.1, §4.4, §4.5, §6).

## Global Constraints

- Aucun backend, aucun compte utilisateur, aucun bouton d'administration, aucun CDN externe, aucune nouvelle dépendance npm.
- Terminologie unique **`Points faibles`** dans l'UI, les prompts IA et les messages ; « sangsue » autorisé uniquement dans la liste d'exclusion interne et les tests négatifs.
- Schéma Dexie v1 strictement inchangé (`src/db/database.ts`, 10 tables) ; ne jamais requêter de champs booléens via `.where()`.
- `dangerouslySetInnerHTML` strictement limité à `MathText.tsx` et `ClozeView.tsx`.
- Export sélectif : ne **jamais** exporter `cardProgress`, `questions`, `studySessions`, `dailyActivity`, `installedDecks`, `appSettings`, `manualMastery`, `offAnkiTasks`, `isOfficial`, `sourceDeckId`, `locallyModified`, ni le tag `Points faibles`.
- Sécurité médias importés : `dataUrl` doit commencer strictement par `data:image/` et `mimeType` par `image/`.
- Chemins vers la Bibliothèque construits avec `import.meta.env.BASE_URL` (`${BASE_URL}decks/...`).
- Design sobre type Notion / Apple Notes, thème Clair / Sombre, responsive desktop (`>= 1024px`) et mobile.
- `npx vitest run --maxWorkers=1`, `npm run lint` (0 warning, 0 error) et `npm run build` passent sans erreur à la fin de chaque tâche.

## Review Focus

1. **Zéro fuite de données privées à l'export sélectif** → `exportSelectiveDeck` n'exporte jamais `cardProgress`, données personnelles, `manualMastery`/`offAnkiTasks`, `isOfficial`/`sourceDeckId`/`locallyModified`, ni `Points faibles`, et embarque uniquement les `media` référencés. Testé en Task 3 et Task 6.
2. **Sécurité des médias et fichiers JSON importés** → `dataUrl` non `data:image/` rejeté par `zod` ; un backup déposé dans *Import IA* renvoie une erreur orientant vers *Outils › Paramètres* (et inversement) ; `fetchOfficialDeck` rejette tout chemin relatif dangereux (`..`, URL absolue). Testé en Task 1, Task 3 et Task 4.
3. **Préservation FSRS & conflits cartes + fiches à la fusion UUID** → `applyDeckMerge` ne touche jamais `cardProgress` ni `seenInClass`, et ouvre le comparateur en mode `'ask'` pour les cartes officielles modifiées, les cartes d'amis/personnelles divergentes ET les fiches de synthèse locales différentes. Testé en Task 2, Task 3 et Task 5.
4. **CSV Excel / Apple Numbers (BOM UTF-8 + `;`) avec lignes partiellement invalides** → `parseCsvText` gère BOM + `;` sans corrompre le premier en-tête, et `buildCardsFromCsvRows` isole les erreurs par numéro de ligne sans bloquer les cartes valides. Testé en Task 2 et Task 6.
5. **Restauration complète `.reviso-backup.json` atomique & rappels de sauvegarde** → un backup invalide ne modifie rien en base ; un backup valide remplace atomiquement les 10 tables ; la bannière de rappel ne s'affiche jamais sur une base vide et disparaît immédiatement après *« Sauvegarder maintenant »*. Testé en Task 1, Task 3 et Task 7.

---

## File Structure

```
src/engine/deckSchema.ts                           # schémas zod (paquet, IA, manifeste, backup), prompt IA, compareVersions
src/engine/backupReminder.ts                       # seuils purs 100 cartes / 7 jours
src/engine/deckMerge.ts                            # planDeckMerge, areCardsContentEqual, areSheetsContentEqual
src/engine/csvImport.ts                            # papaparse BOM/séparateur auto, modèle CSV, mappage & validation
src/lib/download.ts                                # slugifyFilename, downloadJsonFile, downloadTextFile
src/db/backup.ts                                   # BackupError, exportSelectiveDeck, applyDeckMerge, exportFullBackup, restoreFullBackup
src/db/tags.ts                                     # listAllTags, renameOrMergeTag, deleteTagGlobally
public/decks/manifest.json                         # catalogue officiel (1 paquet exemple v1.0)
public/decks/chimie-organique-bases.json           # paquet officiel v1.0 (8 cartes + 1 fiche)
src/lib/deckLibrary.ts                             # loadDeckManifest (cache localStorage offline), fetchOfficialDeck
vite.config.ts                                     # (modifié) workbox.runtimeCaching NetworkFirst sur /decks/*.json
src/components/importExport/ConflictResolutionModal.tsx
src/components/importExport/AiJsonImportTab.tsx
src/components/importExport/CsvImportTab.tsx
src/components/importExport/ExportDeckTab.tsx
src/components/importExport/LibraryTab.tsx
src/pages/CreateSharePage.tsx                      # (modifié) 5 sous-onglets actifs (?tab=quick|ai|csv|export|library)
src/components/backup/BackupReminderBanner.tsx
src/components/tools/BackupStorageCard.tsx
src/components/tools/TagManagerCard.tsx
src/pages/ToolsPage.tsx                            # (modifié) BackupReminderBanner, BackupStorageCard, TagManagerCard dans Paramètres
src/pages/DashboardPage.tsx                        # (modifié) BackupReminderBanner en tête quand programme non vide
```

---

### Task 1: Schémas `zod`, Prompt IA & Comparateur (`deckSchema.ts`) + Rappel sauvegarde (`backupReminder.ts`)

**Files:**
- Create: `src/engine/deckSchema.ts`, `src/engine/backupReminder.ts`
- Test: `src/engine/deckSchema.test.ts`, `src/engine/backupReminder.test.ts`

**Interfaces:**
- Consumes: `zod`, `Card`, `CardType`, `HierarchyNode`, `MediaItem`, `StudySheet`, `CardProgress`, `Question`, `StudySession`, `DailyActivity`, `InstalledDeck`, `AppSettings`, `validateAndNormalizeCardPayload`, `newId`, `toLocalDateKey`
- Produces (`src/engine/deckSchema.ts`):
  - `export interface NodePathSpec { year: string; semester: string; subject: string; chapter: string; subchapter?: string | null }`
  - `export type ExportedHierarchyNode = Omit<HierarchyNode, 'manualMastery' | 'offAnkiTasks'>`
  - `export type ExportedCard = Omit<Card, 'locallyModified' | 'isOfficial' | 'sourceDeckId'>`
  - `export interface RevisoDeckPackage { kind: 'reviso-deck'; schemaVersion: 1; exportedAt: string; meta?: { deckId?: string; title?: string; description?: string; version?: string; isOfficial?: boolean }; hierarchyNodes: ExportedHierarchyNode[]; cards: ExportedCard[]; studySheets?: StudySheet[]; media?: MediaItem[] }`
  - `export interface NormalizedImportCard { id: string; payload: Omit<Card, 'id' | 'createdAt' | 'updatedAt' | 'sourceDeckId' | 'isOfficial' | 'locallyModified'>; path?: NodePathSpec; sourceChapterId?: string; sourceSubchapterId?: string | null }`
  - `export interface NormalizedImportBundle { sourceKind: 'deck' | 'ai'; meta?: RevisoDeckPackage['meta']; hierarchyNodes: ExportedHierarchyNode[]; cards: NormalizedImportCard[]; studySheets: Array<StudySheet & { path?: NodePathSpec }>; media: MediaItem[]; warnings: string[] }`
  - `export interface RevisoFullBackup { kind: 'reviso-backup'; schemaVersion: 1; exportedAt: string; data: { hierarchyNodes: HierarchyNode[]; cards: Card[]; media: MediaItem[]; cardProgress: CardProgress[]; studySheets: StudySheet[]; questions: Question[]; studySessions: StudySession[]; dailyActivity: DailyActivity[]; installedDecks: InstalledDeck[]; appSettings: AppSettings[] } }`
  - `export interface DeckManifestEntry { id: string; title: string; description: string; subject?: string; version: string; cardCount: number; file: string; updatedAt?: string; tags?: string[] }`
  - `export interface DeckManifest { schemaVersion: 1; updatedAt: string; decks: DeckManifestEntry[] }`
  - `export function sanitizeImportedTags(tags: string[]): { tags: string[]; strippedReservedCount: number }`
  - `export function stripMarkdownJsonFence(rawText: string): string`
  - `export const mediaItemSchema`, `revisoDeckPackageSchema`, `revisoFullBackupSchema`, `deckManifestSchema`
  - `export function parseDeckOrAiJson(rawText: string): { ok: true; bundle: NormalizedImportBundle } | { ok: false; errors: string[] }`
  - `export function compareVersions(a: string, b: string): number`
  - `export function generateAiPrompt(options?: { targetPathLabel?: string }): string`
- Produces (`src/engine/backupReminder.ts`):
  - `export const BACKUP_REMINDER_CARD_THRESHOLD = 100`
  - `export const BACKUP_REMINDER_DAYS_THRESHOLD = 7`
  - `export interface BackupReminderStatus { shouldRemind: boolean; reason: 'cards' | 'days' | 'both' | null; cardsSinceBackup: number; daysSinceBackup: number | null }`
  - `export function getBackupReminderStatus(params: { settings: Pick<AppSettings, 'lastBackupDate' | 'cardsCreatedSinceBackup'>; totalCardsCount: number; oldestCardCreatedAt: string | null; now: Date }): BackupReminderStatus`

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/deckSchema.test.ts` et `src/engine/backupReminder.test.ts`**

```ts
// src/engine/deckSchema.test.ts
// 1. parseDeckOrAiJson : parse un RevisoDeckPackage complet, un JSON IA avec path encadré par ```json ... ```, et un tableau nu de cartes IA ; retire silencieusement le tag "Points faibles" en ajoutant un warning
// 2. Review Focus #2 : rejette un mediaItem avec dataUrl 'javascript:alert(1)' ou 'data:text/html,...' ; renvoie une erreur orientant vers Outils › Paramètres si kind === 'reviso-backup' ; signale les erreurs de validation par carte (ex. QCS à 2 réponses vraies)
// 3. revisoFullBackupSchema valide les 10 tables et rejette un objet incomplet ou reviso-deck
// 4. compareVersions : 'v1.0' < 'v1.1' < 'v1.10' < '2.0.0', '1.0' === 'v1.0.0'
// 5. generateAiPrompt contient les 5 formats textuels, \ce{}, {{...}}, ne contient jamais « sangsue »

// src/engine/backupReminder.test.ts
// 1. Review Focus #5 : base vide (totalCardsCount === 0) -> shouldRemind: false même si dates anciennes
// 2. cardsCreatedSinceBackup >= 100 -> reason: 'cards' ; >= 7 jours depuis lastBackupDate (ou oldestCardCreatedAt si null) -> reason: 'days' ; les deux -> reason: 'both' ; < 100 et < 7j -> shouldRemind: false
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/deckSchema.test.ts src/engine/backupReminder.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/deckSchema.ts` et `src/engine/backupReminder.ts`**

Utiliser `zod` v4 (`zod/v4` ou import standard `import { z } from 'zod'`) en vérifiant la compatibilité TS avec `zod@4.6.7`.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/deckSchema.test.ts src/engine/backupReminder.test.ts && npm run lint && npm run build`
Expected: PASS (0 warning, 0 error).

- [ ] **Step 5: Commit**

```bash
git add src/engine/deckSchema.ts src/engine/deckSchema.test.ts src/engine/backupReminder.ts src/engine/backupReminder.test.ts
git commit -m "feat(phase5): add Zod deck/backup schemas, AI prompt generator, and backup reminder engine"
```

---

### Task 2: Planificateur pur de fusion UUID (`deckMerge.ts`) & Import CSV (`csvImport.ts`)

**Files:**
- Create: `src/engine/deckMerge.ts`, `src/engine/csvImport.ts`
- Test: `src/engine/deckMerge.test.ts`, `src/engine/csvImport.test.ts`

**Interfaces:**
- Consumes: `NormalizedImportBundle`, `ExportedHierarchyNode`, `NormalizedImportCard`, `sanitizeImportedTags` (`deckSchema.ts`), `validateAndNormalizeCardPayload`, `getCardMediaIds` (`cardValidation.ts`), `papaparse`, `newId`, `nowIso`
- Produces (`src/engine/deckMerge.ts`):
  - `export type ConflictStrategy = 'update' | 'skip' | 'ask'`
  - `export type ConflictResolution = 'keep_local' | 'use_incoming'`
  - `export interface CardConflict { cardId: string; existing: Card; incoming: Card }`
  - `export interface SheetConflict { key: string; existing: StudySheet; incoming: StudySheet }`
  - `export interface DeckMergePlan { nodesToCreate: HierarchyNode[]; cardsToCreate: Card[]; cardsToUpdate: Array<{ existing: Card; incoming: Card }>; cardsSkipped: number; conflicts: CardConflict[]; sheetsToCreate: StudySheet[]; sheetsToUpdate: Array<{ existing: StudySheet; incoming: StudySheet }>; sheetsSkipped: number; sheetConflicts: SheetConflict[]; mediaToUpsert: MediaItem[]; countsByType: Record<CardType, number>; warnings: string[]; errors: string[] }`
  - `export function areCardsContentEqual(a: Card, b: Card): boolean`
  - `export function areSheetsContentEqual(a: StudySheet, b: StudySheet): boolean`
  - `export function planDeckMerge(params: { bundle: NormalizedImportBundle; existingNodes: HierarchyNode[]; existingCards: Card[]; existingSheets: StudySheet[]; strategy: ConflictStrategy; fallbackChapterId?: string | null; fallbackSubchapterId?: string | null; nowIsoStr?: string }): DeckMergePlan`
- Produces (`src/engine/csvImport.ts`):
  - `export type CsvTargetField = 'ignore' | 'type' | 'front' | 'back' | 'clozeText' | 'hint' | 'explanation' | 'tags' | 'optionA' | 'optionB' | 'optionC' | 'optionD' | 'optionE' | 'correctOptions'`
  - `export const CSV_TEMPLATE_CONTENT: string`
  - `export interface CsvParseResult { headers: string[]; rows: Record<string, string>[]; delimiter: string; parseErrors: string[] }`
  - `export interface CsvBuildResult { validCards: Card[]; rowErrors: Array<{ rowNumber: number; message: string }>; warnings: string[] }`
  - `export function parseCsvText(rawText: string): CsvParseResult`
  - `export function suggestCsvMapping(headers: string[]): Record<string, CsvTargetField>`
  - `export function buildCardsFromCsvRows(params: { rows: Record<string, string>[]; mapping: Record<string, CsvTargetField>; chapterId: string; subchapterId?: string | null; delimiter?: string }): CsvBuildResult`

- [ ] **Step 1: Écrire les tests en échec dans `src/engine/deckMerge.test.ts` et `src/engine/csvImport.test.ts`**

```ts
// src/engine/deckMerge.test.ts
// 1. Appariement arborescence : réutilise les nœuds par UUID puis par (parentId, type, name) insensible à la casse sans dupliquer ; crée les nœuds manquants ; gère path IA et fallbackChapterId (erreur claire si manquant)
// 2. Review Focus #3 : stratégie 'ask' -> carte officielle !locallyModified passe en cardsToUpdate ; carte officielle locallyModified=true passe en conflicts ; carte non-officielle divergente passe en conflicts ; carte identique passe en cardsSkipped ; stratégie 'skip' ignore toutes les existantes ; stratégie 'update' met tout à jour
// 3. Fiches de synthèse : en mode 'ask', fiche locale différente sur le même (chapterId, subchapterId) passe en sheetConflicts (jamais écrasée silencieusement) ; fiche identique -> sheetsSkipped

// src/engine/csvImport.test.ts
// 1. Review Focus #4 : BOM UTF-8 (\uFEFF) + séparateur ';' (Excel/Numbers) et séparateur ',' ; premier en-tête intact sans \uFEFF ; suggestCsvMapping reconnaît les colonnes FR/EN
// 2. buildCardsFromCsvRows : construit flashcard, cloze, qcm (A,C), qcs (B) ; isole les lignes invalides dans rowErrors avec leur numéro de ligne (2-indexed avec en-tête) sans bloquer les lignes valides ; filtre "Points faibles" en warning
// 3. CSV_TEMPLATE_CONTENT parsé par parseCsvText + suggestCsvMapping + buildCardsFromCsvRows produit 0 erreur
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/engine/deckMerge.test.ts src/engine/csvImport.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/deckMerge.ts` et `src/engine/csvImport.ts`**

Vérifier les règles exactes de la spec §5.2 et §5.3 (ordre topologique des `hierarchyNodes`, comparaison profonde normalisée pour `areCardsContentEqual` et `areSheetsContentEqual`, support BOM UTF-8).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/engine/deckMerge.test.ts src/engine/csvImport.test.ts && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/deckMerge.ts src/engine/deckMerge.test.ts src/engine/csvImport.ts src/engine/csvImport.test.ts
git commit -m "feat(phase5): add UUID merge planner and PapaParse CSV importer"
```

---

### Task 3: Dépôts transactionnels (`src/db/backup.ts`, `src/db/tags.ts`) & téléchargement (`src/lib/download.ts`)

**Files:**
- Create: `src/lib/download.ts`, `src/db/backup.ts`, `src/db/tags.ts`
- Test: `src/db/backup.test.ts`, `src/db/tags.test.ts`

**Interfaces:**
- Consumes: `db`, `deleteOrphanMediaInTx`, `DEFAULT_SETTINGS`, `revisoFullBackupSchema`, `sanitizeImportedTags`, `DeckMergePlan`, `ConflictResolution`, `getCardMediaIds`, `CardError`, `buildNodeIndex`, `getAncestors`, `getDescendantIds`, `getNodeEffectiveState`, `nowIso`
- Produces (`src/lib/download.ts`):
  - `export function slugifyFilename(value: string): string`
  - `export function downloadTextFile(filename: string, content: string, mimeType: string): void`
  - `export function downloadJsonFile(filename: string, data: unknown): void`
- Produces (`src/db/backup.ts`):
  - `export class BackupError extends Error`
  - `export interface SelectiveExportOptions { scopeNodeId: string | null; includeHints: boolean; includeTags: boolean; includeSheets: boolean; meta?: RevisoDeckPackage['meta'] }`
  - `export interface ApplyDeckMergeResult { nodesCreated: number; cardsCreated: number; cardsUpdated: number; cardsSkipped: number; sheetsCreated: number; sheetsUpdated: number; sheetsSkipped: number }`
  - `export interface RestoreBackupSummary { nodes: number; cards: number; progress: number; sheets: number; questions: number; sessions: number }`
  - `export function exportSelectiveDeck(options: SelectiveExportOptions): Promise<RevisoDeckPackage>`
  - `export function applyDeckMerge(params: { plan: DeckMergePlan; conflictResolutions?: Record<string, ConflictResolution>; sheetConflictResolutions?: Record<string, ConflictResolution>; markAsOfficial?: boolean; sourceDeckId?: string; deckVersion?: string }): Promise<ApplyDeckMergeResult>`
  - `export function exportFullBackup(): Promise<RevisoFullBackup>`
  - `export function restoreFullBackup(rawText: string): Promise<RestoreBackupSummary>`
- Produces (`src/db/tags.ts`):
  - `export interface TagSummary { tag: string; count: number }`
  - `export function listAllTags(): Promise<TagSummary[]>`
  - `export function renameOrMergeTag(fromTag: string, toTag: string): Promise<{ updatedCards: number; merged: boolean }>`
  - `export function deleteTagGlobally(tag: string): Promise<number>`

- [ ] **Step 1: Écrire les tests en échec dans `src/db/backup.test.ts` et `src/db/tags.test.ts`**

```ts
// src/db/backup.test.ts (fake-indexeddb)
// 1. Review Focus #1 : exportSelectiveDeck respecte includeHints/includeTags/includeSheets ; exclut TOUJOURS cardProgress, manualMastery, offAnkiTasks, isOfficial, sourceDeckId, locallyModified, "Points faibles" ; inclut uniquement les media référencés (pas les médias d'autres chapitres ni ceux des fiches si includeSheets=false)
// 2. Review Focus #3 : applyDeckMerge crée/met à jour cartes & fiches, PRÉSERVE cardProgress et existing.seenInClass, nettoie les médias devenus orphelins, incrémente cardsCreatedSinceBackup uniquement du nb de créations ; met à jour installedDecks + isOfficial/sourceDeckId UNIQUEMENT si markAsOfficial=true ; remet locallyModified=false sur update/use_incoming
// 3. Review Focus #5 : exportFullBackup exporte les 10 tables, met à jour lastBackupDate et remet cardsCreatedSinceBackup à 0 ; restoreFullBackup remplace atomiquement les 10 tables ; un JSON invalide ou reviso-deck lève BackupError sans altérer la base existante

// src/db/tags.test.ts
// 1. listAllTags compte et trie les tags par fréquence décroissante
// 2. renameOrMergeTag renomme un tag sur toutes les cartes, fusionne sans doublon si le tag cible existe déjà (insensible à la casse), rejette "Points faibles" / vide
// 3. deleteTagGlobally retire un tag sur toutes les cartes et retourne le nombre de cartes modifiées
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/db/backup.test.ts src/db/tags.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implémenter `src/lib/download.ts`, `src/db/backup.ts` et `src/db/tags.ts`**

Toutes les écritures dans des transactions Dexie `rw` explicites (10 tables listées pour `restoreFullBackup`), zéro `.where()` sur booléen.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/db/backup.test.ts src/db/tags.test.ts && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/download.ts src/db/backup.ts src/db/backup.test.ts src/db/tags.ts src/db/tags.test.ts
git commit -m "feat(phase5): add transactional selective export, UUID merge, full backup/restore, and global tag manager"
```

---

### Task 4: Paquet officiel (`public/decks/*`), Client Bibliothèque (`src/lib/deckLibrary.ts`) & Workbox (`vite.config.ts`)

**Files:**
- Create: `public/decks/manifest.json`, `public/decks/chimie-organique-bases.json`, `src/lib/deckLibrary.ts`
- Modify: `vite.config.ts` (`workbox.runtimeCaching` `NetworkFirst` sur `/\/decks\/.*\.json$/`)
- Test: `src/lib/deckLibrary.test.ts`

**Interfaces:**
- Consumes: `deckManifestSchema`, `revisoDeckPackageSchema`, `DeckManifest`, `RevisoDeckPackage` (`deckSchema.ts`)
- Produces (`src/lib/deckLibrary.ts`):
  - `export const LIBRARY_CACHE_KEY = 'reviso-library-manifest-cache-v1'`
  - `export class LibraryError extends Error`
  - `export interface LoadedManifest { manifest: DeckManifest; fromCache: boolean; cachedAt?: string }`
  - `export function loadDeckManifest(): Promise<LoadedManifest>`
  - `export function fetchOfficialDeck(file: string): Promise<RevisoDeckPackage>`

- [ ] **Step 1: Écrire les tests en échec dans `src/lib/deckLibrary.test.ts`**

```ts
// src/lib/deckLibrary.test.ts
// 1. Valide directement les vrais fichiers public/decks/manifest.json et public/decks/chimie-organique-bases.json via deckManifestSchema et parseDeckOrAiJson (cardCount exact === 8, 1 fiche, 0 donnée perso, 0 "sangsue"/"Points faibles")
// 2. loadDeckManifest : fetch en ligne valide + met en cache dans localStorage ; en cas d'échec réseau (offline), sert le cache localStorage avec fromCache: true ; sans cache et offline, lève LibraryError
// 3. Review Focus #2 : fetchOfficialDeck rejette les chemins dangereux ('../secret.json', 'https://evil.test/x.json', '/etc/passwd') avec LibraryError ; valide et retourne un paquet officiel valide
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/lib/deckLibrary.test.ts`
Expected: FAIL.

- [ ] **Step 3: Créer `public/decks/manifest.json`, `public/decks/chimie-organique-bases.json`, `src/lib/deckLibrary.ts` et ajouter `runtimeCaching` dans `vite.config.ts`**

Dans `chimie-organique-bases.json`, inclure 8 cartes scientifiques riches en français (Flashcard, Cloze avec `\ce{}`, QCM, QCS, Résolution guidée) + 1 fiche de synthèse Markdown+LaTeX, toutes avec des UUIDs v4 fixes et stables.

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/lib/deckLibrary.test.ts && npm run lint && npm run build`
Expected: PASS (vérifier que `dist/decks/manifest.json` et `dist/decks/chimie-organique-bases.json` sont bien copiés dans `dist/`).

- [ ] **Step 5: Commit**

```bash
git add public/decks/ src/lib/deckLibrary.ts src/lib/deckLibrary.test.ts vite.config.ts
git commit -m "feat(phase5): add official sample deck, offline-cached library client, and Workbox deck caching"
```

---

### Task 5: Onglet 4 — Import IA / JSON & Comparateur de conflits (`ConflictResolutionModal`, `AiJsonImportTab`)

**Files:**
- Create: `src/components/importExport/ConflictResolutionModal.tsx`, `src/components/importExport/AiJsonImportTab.tsx`
- Test: `src/components/importExport/AiJsonImportTab.test.tsx`

**Interfaces:**
- Consumes: `generateAiPrompt`, `parseDeckOrAiJson`, `planDeckMerge`, `applyDeckMerge`, `CardConflict`, `SheetConflict`, `ConflictStrategy`, `ConflictResolution`, `CARD_TYPE_LABEL`, `MathText`, `Modal`, `useNodeIndex`, `db`
- Produces:
  - `<ConflictResolutionModal open={boolean} cardConflicts={CardConflict[]} sheetConflicts={SheetConflict[]} submitting?: boolean onConfirm={(res: { cards: Record<string, ConflictResolution>; sheets: Record<string, ConflictResolution> }) => Promise<void> | void} onCancel={() => void} />`
  - `<AiJsonImportTab index={NodeIndex} />`

- [ ] **Step 1: Écrire les tests en échec dans `src/components/importExport/AiJsonImportTab.test.tsx`**

```tsx
// src/components/importExport/AiJsonImportTab.test.tsx
// 1. Bouton "Copier le prompt prêt à l'emploi" copie le prompt (mock navigator.clipboard.writeText) et affiche confirmation + aperçu dépliable
// 2. Collage d'un JSON IA (encadré ```json```) sans path avec chapitre cible sélectionné -> aperçu compte les cartes par format -> clic Importer crée les cartes en base avec markAsOfficial=false (jamais dans installedDecks)
// 3. Review Focus #3 : import d'un paquet .json avec carte existante modifiée localement ET fiche locale différente en stratégie 'ask' -> ouvre ConflictResolutionModal côte à côte ("Ma version" vs "Nouvelle version", "Ma fiche" vs "Nouvelle fiche") -> résolution individuelle appliquée sans toucher cardProgress
// 4. Collage d'un JSON invalide ou d'un reviso-backup affiche des erreurs claires et bloque l'import
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/components/importExport/AiJsonImportTab.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `ConflictResolutionModal.tsx` et `AiJsonImportTab.tsx`**

Dans `AiJsonImportTab.tsx`, toujours appeler `applyDeckMerge` avec `markAsOfficial: false` (frontière stricte `SPEC.md` §1.2).

- [ ] **Step 4: Lancer tests, lint et build**

Run: `npx vitest run src/components/importExport/AiJsonImportTab.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/importExport/ConflictResolutionModal.tsx src/components/importExport/AiJsonImportTab.tsx src/components/importExport/AiJsonImportTab.test.tsx
git commit -m "feat(phase5): add AI/JSON bulk importer and side-by-side conflict resolution modal"
```

---

### Task 6: Onglet 4 — Import CSV, Export sélectif, Bibliothèque & câblage `CreateSharePage.tsx`

**Files:**
- Create: `src/components/importExport/CsvImportTab.tsx`, `src/components/importExport/ExportDeckTab.tsx`, `src/components/importExport/LibraryTab.tsx`
- Modify: `src/pages/CreateSharePage.tsx`
- Test: `src/pages/CreateSharePagePhase5.test.tsx`

**Interfaces:**
- Consumes: `parseCsvText`, `suggestCsvMapping`, `buildCardsFromCsvRows`, `CSV_TEMPLATE_CONTENT`, `exportSelectiveDeck`, `planDeckMerge`, `applyDeckMerge`, `loadDeckManifest`, `fetchOfficialDeck`, `compareVersions`, `ConflictResolutionModal`, `ScopeSelect`, `downloadJsonFile`, `downloadTextFile`, `slugifyFilename`, `useNodeIndex`
- Produces: `CreateSharePage.tsx` avec les 5 sous-onglets actifs (`?tab=quick|ai|csv|export|library`, défaut `'quick'`, 100 % rétrocompatible avec `CreateSharePage.test.tsx`).

- [ ] **Step 1: Écrire les tests en échec dans `src/pages/CreateSharePagePhase5.test.tsx`**

```tsx
// src/pages/CreateSharePagePhase5.test.tsx
// 1. Onglet Import CSV (?tab=csv) : téléchargement modèle CSV, collage CSV séparateur ';' avec BOM et 1 ligne invalide -> affiche séparateur ';', aperçu des cartes valides + erreur sur la ligne invalide -> import crée uniquement les cartes valides dans le chapitre cible
// 2. Review Focus #1 : onglet Exporter (?tab=export) : sélection d'un chapitre + 3 cases cochées/décochées (Indices, Tags, Fiches) -> exportSelectiveDeck appelé avec les options exactes et télécharge un .json sans cardProgress ni Points faibles
// 3. Onglet Bibliothèque (?tab=library) : affiche badge "Officiel", version v1.0, clic "Installer" installe les cartes avec isOfficial=true + installedDecks ; lorsque le manifeste passe à v1.1, affiche badge "Mise à jour dispo" et met à jour via ConflictResolutionModal si une carte a locallyModified=true ; affiche bandeau cache hors-ligne si fromCache=true
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/CreateSharePagePhase5.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `CsvImportTab.tsx`, `ExportDeckTab.tsx`, `LibraryTab.tsx` et mettre à jour `CreateSharePage.tsx`**

Dans `CreateSharePage.tsx`, synchroniser `activeTab` avec `useSearchParams` (`?tab=quick|ai|csv|export|library`, défaut `'quick'`), et préserver exactement le rendu de l'onglet `quick` pour `CreateSharePage.test.tsx`.

- [ ] **Step 4: Lancer tests CreateSharePage + lint + build**

Run: `npx vitest run src/pages/CreateSharePage.test.tsx src/pages/CreateSharePagePhase5.test.tsx && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/importExport/CsvImportTab.tsx src/components/importExport/ExportDeckTab.tsx src/components/importExport/LibraryTab.tsx src/pages/CreateSharePage.tsx src/pages/CreateSharePagePhase5.test.tsx
git commit -m "feat(phase5): wire CSV import, selective JSON export, and official Library in CreateSharePage"
```

---

### Task 7: Rappels de sauvegarde, Sauvegarde complète & Stockage, Gestionnaire de tags (`DashboardPage`, `ToolsPage`) + vérification finale Phase 5

**Files:**
- Create: `src/components/backup/BackupReminderBanner.tsx`, `src/components/tools/BackupStorageCard.tsx`, `src/components/tools/TagManagerCard.tsx`
- Modify: `src/pages/ToolsPage.tsx`, `src/pages/DashboardPage.tsx`
- Test: `src/pages/BackupAndTagsPhase5.test.tsx`

**Interfaces:**
- Consumes: `getBackupReminderStatus`, `exportFullBackup`, `restoreFullBackup`, `revisoFullBackupSchema`, `downloadJsonFile`, `listAllTags`, `renameOrMergeTag`, `deleteTagGlobally`, `ConfirmDialog`, `toLocalDateKey`
- Produces:
  - `<BackupReminderBanner />` (monté dans `DashboardPage` quand programme non vide et dans `ToolsPage › Paramètres`)
  - `<BackupStorageCard />` & `<TagManagerCard />` (montés dans `ToolsPage › Paramètres`)

- [ ] **Step 1: Écrire les tests en échec dans `src/pages/BackupAndTagsPhase5.test.tsx`**

```tsx
// src/pages/BackupAndTagsPhase5.test.tsx
// 1. Review Focus #5 : BackupReminderBanner absent sur base vide ; visible sur Accueil dès cardsCreatedSinceBackup >= 100 ou >= 7 jours sans sauvegarde ; clic "Sauvegarder maintenant" déclenche l'export complet, remet cardsCreatedSinceBackup à 0 et fait disparaître la bannière
// 2. BackupStorageCard dans /outils?tab=settings : affiche estimation stockage (mock navigator.storage.estimate), exporte un .reviso-backup.json, restaure un backup valide après confirmation destructive en remplaçant les 10 tables, et rejette un fichier invalide sans toucher la base
// 3. TagManagerCard dans /outils?tab=settings : liste les tags avec compteurs, renomme un tag, fusionne deux tags sans doublon, bloque "Points faibles", et supprime un tag globalement après confirmation
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `npx vitest run src/pages/BackupAndTagsPhase5.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implémenter `BackupReminderBanner.tsx`, `BackupStorageCard.tsx`, `TagManagerCard.tsx` et les intégrer dans `ToolsPage.tsx` et `DashboardPage.tsx`**

Préserver 100 % des tests existants (`ToolsPage.test.tsx`, `ToolsPagePhase3.test.tsx`, `ToolsPagePhase4.test.tsx`, `DashboardPagePhase3.test.tsx`, `DashboardPagePhase4.test.tsx`).

- [ ] **Step 4: Lancer la suite complète de vérification Phase 5**

Run: `npx vitest run --maxWorkers=1 && npm run lint && npm run build`
Expected: 100 % des tests PASS (Phases 1–5), 0 warning/error `oxlint`, build PWA réussi avec `dist/decks/manifest.json` et `dist/sw.js`.

- [ ] **Step 5: Vérifier les gardes sécurité / terminologie / zéro nouvelle dépendance**

Vérifier que `package.json` et `src/db/database.ts` sont inchangés, zéro CDN externe, zéro `dangerouslySetInnerHTML` hors `MathText.tsx` et `ClozeView.tsx`, zéro occurrence UI de « sangsue ».

- [ ] **Step 6: Commit**

```bash
git add src/components/backup/ src/components/tools/BackupStorageCard.tsx src/components/tools/TagManagerCard.tsx src/pages/ToolsPage.tsx src/pages/DashboardPage.tsx src/pages/BackupAndTagsPhase5.test.tsx
git commit -m "feat(phase5): add backup reminders, full backup/restore, storage estimate, and global tag manager"
```
