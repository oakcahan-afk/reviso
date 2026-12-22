# Reviso — Phase 5 : Import/Export, Bibliothèque & Sauvegardes

> Document de conception. Référence produit complète : [`SPEC.md`](../../../SPEC.md) (sections 1.2, 2.2, 3.4, 4.1, 4.4, 4.5, 6).
> Ce document ne couvre **que la Phase 5** et s'appuie sur les Phases 1 à 4 livrées sur `main`.

## 1. Intention

Les Phases 1 à 4 ont livré une application de révision complète en local. La Phase 5 ouvre Reviso au **partage local de paquets entre étudiants**, à la **création massive via IA ou tableur**, aux **paquets officiels en lecture seule via la Bibliothèque**, et à la **sécurisation des données locales par sauvegarde complète** :
- un étudiant peut générer 50 cartes avec une IA à l'aide d'un prompt Reviso strict, les prévisualiser puis les importer sans erreur ;
- il peut importer un fichier CSV issu d'Excel ou Apple Numbers ;
- il peut partager un semestre, une matière ou un chapitre en `.json` tout en choisissant d'inclure ou non ses indices, ses tags et ses fiches — **sans jamais exposer sa progression FSRS ni ses `Points faibles`** ;
- il peut installer et mettre à jour des paquets officiels depuis l'onglet **Bibliothèque** (y compris consulter le catalogue en cache hors-ligne) avec fusion intelligente par UUID et comparateur de conflits si une carte a été modifiée localement ;
- il dispose d'une sauvegarde intégrale `.reviso-backup.json` (10 tables), de rappels discrets (100 cartes créées ou 7 jours), d'un gestionnaire global de tags et de l'estimation d'espace de stockage.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (Phase 5)**
1. **Format JSON unifié & schémas `zod` (`src/engine/deckSchema.ts`)** : validation stricte des paquets partagés (`RevisoDeckPackage`), des imports IA simplifiés (avec ou sans UUIDs / arborescence, retrait des blocs ```json), du manifeste Bibliothèque (`DeckManifest`) et des sauvegardes complètes (`RevisoFullBackup`), plus générateur du prompt IA prêt à l'emploi et comparateur de versions (`v1.0` < `v1.1` < `v1.10`).
2. **Planificateur pur de fusion intelligente par UUID (`src/engine/deckMerge.ts`)** : 3 stratégies (*Mettre à jour en conservant FSRS*, *Ignorer*, *Me demander en cas de conflit* si `locallyModified === true`), appariement de l'arborescence (par UUID puis par chemin normalisé pour éviter les doublons), et préparation des paires de conflit pour le comparateur côte à côte.
3. **Import tableur CSV (`src/engine/csvImport.ts`)** : basé sur `papaparse@5.7.2`, détection automatique `,`/`;`/`\t` et BOM UTF-8 (Excel / Apple Numbers), modèle CSV téléchargeable, mappage des colonnes et validation carte par carte avec rapport d'erreurs par ligne.
4. **Rappels de sauvegarde (`src/engine/backupReminder.ts`)** : calcul pur des seuils (`cardsCreatedSinceBackup >= 100` ou `>= 7 jours` depuis la dernière sauvegarde) sans alerter sur une base vide.
5. **Dépôts transactionnels (`src/db/backup.ts`, `src/db/tags.ts`)** :
   - `exportSelectiveDeck` : sélection granulaire, cases *Indices 💡*, *Tags* (exclusion forcée de `Points faibles`), *Fiches de synthèse*, embarquement des seuls médias référencés, exclusion totale de `cardProgress` et des données personnelles.
   - `applyDeckMerge` : écriture transactionnelle préservant 100 % de `cardProgress` et `seenInClass`, nettoyage des médias orphelins (`deleteOrphanMediaInTx`), mise à jour de `installedDecks` pour les paquets officiels.
   - `exportFullBackup` & `restoreFullBackup` : 10 tables Dexie, remplacement atomique confirmé (Option A validée), remise à zéro de `cardsCreatedSinceBackup` et mise à jour de `lastBackupDate`.
   - `src/db/tags.ts` : liste globale des tags avec compteurs, renommage/fusion insensible à la casse (rejet des tags réservés), suppression globale.
6. **Bibliothèque officielle (`/public/decks/manifest.json` + paquet officiel exemple + `src/lib/deckLibrary.ts`)** : chargement depuis `${BASE_URL}decks/manifest.json`, cache hors-ligne (`localStorage` + règle Workbox `NetworkFirst` sur `/decks/`), badge **« Officiel »**, installation en 1 clic et badge **« Mise à jour dispo »**.
7. **Onglet 4 — `CreateSharePage.tsx` (5 sous-onglets actifs)** : *Éditeur rapide*, *Import IA* (et fichiers `.json` + `ConflictResolutionModal`), *Import CSV*, *Exporter*, *Bibliothèque* (pilotés par `?tab=quick|ai|csv|export|library`).
8. **Intégrations Outils & Accueil** :
   - `BackupReminderBanner` discret sur **Accueil** (`DashboardPage`) et dans **Outils › Paramètres**, avec bouton **« Sauvegarder maintenant »** en 1 clic.
   - `BackupStorageCard` (espace de stockage `navigator.storage.estimate()`, export & restauration `.reviso-backup.json`) et `TagManagerCard` (renommer/fusionner/supprimer un tag globalement) dans **Outils › Paramètres**.
9. `npx vitest run --maxWorkers=1`, `npm run lint` (0 warning, 0 error) et `npm run build` passent sans erreur.

**Non-objectifs (phases ultérieures)**
- Audit 100 % hors-ligne navigateur/PWA complet, découpage du bundle (`codeSplitting`), QA responsive mobile iOS/Android et workflow GitHub Actions pour GitHub Pages : **Phase 6**.
- Aucune interface d'administration ni publication de paquets depuis l'UI (l'admin publie directement dans `/public/decks/` via GitHub, cf. `SPEC.md` §1.2).

**Anti-objectifs**
- Aucune nouvelle dépendance npm (`zod@4.6.7` et `papaparse@5.7.2` sont déjà installés).
- Aucun backend, aucun compte utilisateur, aucun CDN externe.
- Ne **jamais** exporter `cardProgress`, `questions`, `studySessions`, `dailyActivity`, `installedDecks`, `appSettings`, `manualMastery`, `offAnkiTasks`, ni le tag `Points faibles` dans un paquet partagé `.json`.
- Zéro occurrence du terme « sangsue » dans l'UI ou les prompts (uniquement dans la liste d'exclusion défensive interne et les tests négatifs).
- Aucune migration de schéma Dexie v1 ; zéro `dangerouslySetInnerHTML` hors `MathText.tsx` et `ClozeView.tsx`.

## 3. Contraintes

- `zod@4.6.7` et `papaparse@5.7.2` (avec `@types/papaparse`) déjà présents dans `package.json`.
- Schéma Dexie v1 strictement inchangé (`src/db/database.ts`, 10 tables). Ne jamais requêter de champs booléens via `.where()`.
- `APP_BASE = '/reviso/'` dans `vite.config.ts` : tous les chemins vers les paquets officiels doivent utiliser `import.meta.env.BASE_URL` (`${import.meta.env.BASE_URL}decks/manifest.json`).
- Protection contre les médias volumineux ou corrompus à l'import : valider que `dataUrl` commence strictement par `data:image/` (bloque `javascript:` ou `data:text/html`) et que `size` est un entier positif fini.
- Sur `CreateSharePage.tsx`, préserver la compatibilité du test existant (`CreateSharePage.test.tsx`, onglet par défaut `'quick'`).

## 4. Approches considérées

### Architecture d'import JSON (IA, paquets partagés, Bibliothèque)

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Format JSON unifié versionné (`schemaVersion: 1`) + schéma `zod` tolérant pour l'IA + moteur de fusion unique (`deckMerge.ts` & `db/backup.ts`)** | Un seul pipeline d'aperçu, de résolution de conflits et de persistance pour les sorties IA, les paquets partagés entre amis et la Bibliothèque ; l'utilisateur n'a jamais à deviner où déposer un `.json` | Le parseur `deckSchema.ts` normalise deux formes d'entrée (paquet complet ou liste IA simplifiée) avant de passer au même moteur |
| B. Deux pipelines distincts (Import IA simple sans fusion + Import paquet séparé) | Schémas légèrement plus courts individuellement | Duplication des écrans d'aperçu/validation/transactions et confusion utilisateur entre deux zones d'import `.json` |

**Choix du propriétaire : Approche A.**

### Restauration d'une sauvegarde complète (`.reviso-backup.json`)

| Option | Comportement |
|---|---|
| **Option A (retenue par le propriétaire)** | Remplacement atomique complet des 10 tables après aperçu et confirmation explicite (instantané exact à 100 %, zéro résidu) ; la fusion par UUID reste dédiée aux paquets partagés, à l'IA et à la Bibliothèque |
| Option B | Choix entre remplacement intégral et fusion par UUID sur backup |

## 5. Conception détaillée

### 5.1 Schémas `zod`, Prompt IA & Comparateur de versions (`src/engine/deckSchema.ts`)

- **Nettoyage défensif des tags (`sanitizeImportedTags`) :** trim, suppression vides, dédoublonnage insensible à la casse, retrait silencieux des tags réservés (`points faibles`, `sangsue`) en retournant `{ tags, strippedReservedCount }` (afin qu'un import IA contenant un tag maladroit ne bloque pas tout le lot mais signale un avertissement clair).
- **Sécurité média (`mediaItemSchema`) :** `{ id: z.string().min(1), dataUrl: z.string().refine(v => v.startsWith('data:image/')), mimeType: z.string().startsWith('image/'), size: z.number().nonnegative().finite() }`.
- **`RevisoDeckPackage` (`revisoDeckPackageSchema`) :**
  ```ts
  export interface RevisoDeckPackage {
    kind: 'reviso-deck';
    schemaVersion: 1;
    exportedAt: string;
    meta?: {
      deckId?: string;
      title?: string;
      description?: string;
      version?: string;
      isOfficial?: boolean;
    };
    hierarchyNodes: ExportedHierarchyNode[]; // sans manualMastery ni offAnkiTasks
    cards: ExportedCard[];                   // sans locallyModified, ni isOfficial, ni sourceDeckId (les cartes exportées par un utilisateur ne portent jamais de statut officiel)
    studySheets?: StudySheet[];
    media?: MediaItem[];
  }
  ```
- **Parseur unifié d'import JSON (`parseDeckOrAiJson(rawText: string)`) :**
  1. Retire les clôtures Markdown éventuelles (```` ```json ... ``` ```` ou ```` ``` ... ``` ````) avant `JSON.parse`.
  2. Si `parsed.kind === 'reviso-backup'`, renvoie une erreur explicite orientant vers *Outils › Paramètres › Restaurer une sauvegarde*.
  3. Si `parsed.kind === 'reviso-deck'`, valide via `revisoDeckPackageSchema` puis valide chaque carte via `validateAndNormalizeCardPayload` (après `sanitizeImportedTags`).
  4. Sinon (sortie IA simplifiée : objet `{ path?, cards[], studySheets? }` ou tableau nu `cards[]`), valide via `aiImportSchema`, génère les UUID manquants (`newId()`), associe les `path` (`{ year, semester, subject, chapter, subchapter? }`) par carte ou par paquet, valide chaque carte via `validateAndNormalizeCardPayload`, et retourne un `NormalizedImportBundle` uniforme + liste d'erreurs détaillées (avec index de carte et champ) en cas d'échec.
- **`RevisoFullBackup` (`revisoFullBackupSchema`) :**
  - `{ kind: 'reviso-backup', schemaVersion: 1, exportedAt: string, data: { hierarchyNodes, cards, media, cardProgress, studySheets, questions, studySessions, dailyActivity, installedDecks, appSettings } }`.
- **`DeckManifest` (`deckManifestSchema`) :**
  - `{ schemaVersion: 1, updatedAt: string, decks: DeckManifestEntry[] }` où `DeckManifestEntry = { id, title, description, subject?, version, cardCount, file, updatedAt?, tags? }`.
- **`compareVersions(a: string, b: string): number` :** retire un préfixe `v`/`V` éventuel, découpe sur `.` en entiers non négatifs (repli lexical si segment non numérique), retourne `-1`, `0` ou `1`.
- **`generateAiPrompt(options?: { targetPathLabel?: string }): string` :** prompt prêt à copier en français décrivant strictement le format JSON IA Reviso (formats `flashcard`, `cloze`, `qcm`, `qcs`, `guided`, syntaxe `$...$`, `$$...$$`, `\ce{}`, `{{trou}}`, QCS = exactement 1 réponse vraie, tags `Annale YYYY`, champs `hint` & `explanation`, interdiction de générer `Points faibles`).

### 5.2 Planificateur pur de fusion par UUID (`src/engine/deckMerge.ts`)

- `export type ConflictStrategy = 'update' | 'skip' | 'ask'`
- `export type ConflictResolution = 'keep_local' | 'use_incoming'`
- **`planDeckMerge(params)` :**
  - **Résolution de l'arborescence :**
    - Construit une table `nodeIdMap: Map<string, string>` (ID entrant → ID final en base).
    - Pour un paquet complet (`hierarchyNodes[]`), traite les nœuds en ordre topologique (racines `year` → `subchapter`) :
      1. Si un nœud local a le même `id` UUID et le même `type` → réutilise cet `id` (ne modifie pas `seenInClass`, `archived`, `manualMastery`, `offAnkiTasks`, `examDate`, `customGradingScale`).
      2. Sinon, si un nœud local a le même `(parentIdRésolu, type, name.trim().toLowerCase())` → réutilise cet `id` local (évite les doublons d'arborescence).
      3. Sinon → planifie la création du nœud (`nodesToCreate`, `seenInClass: true`, `order` à la suite des frères).
    - Pour un import IA avec `path` (`{ year, semester, subject, chapter, subchapter? }`) : résout ou crée les niveaux par `(parentId, type, name)` insensible à la casse.
    - Pour un import IA sans `path` : utilise `fallbackChapterId` (et `fallbackSubchapterId ?? null`) ; si absent, marque une erreur claire *« Veuillez sélectionner un chapitre de destination »*.
  - **Résolution des cartes :**
    - Indexe `existingCardsById`.
    - Pour chaque carte entrante (avec `chapterId` et `subchapterId` remappés via `nodeIdMap`) :
      - Absente en local → `cardsToCreate`.
      - Présente en local (`existing`) :
        - Si le contenu effectif est identique (`areCardsContentEqual(existing, incoming)` — type, champs de contenu, options, étapes, rectangles, médias, indice, explication, tags) → `cardsSkipped` (évite tout faux conflit ou écriture inutile).
        - Sinon :
          - `strategy === 'skip'` → `cardsSkipped`.
          - `strategy === 'update'` → `cardsToUpdate` (préserve `existing.seenInClass` et `cardProgress` intact ; remet `locallyModified: false` sur carte officielle).
          - `strategy === 'ask'` :
            - si la carte existante est officielle (`existing.isOfficial || existing.sourceDeckId`) et `!existing.locallyModified` → `cardsToUpdate` automatique (mise à jour fluide d'un paquet officiel non retouché localement) ;
            - sinon (carte officielle avec `locallyModified === true`, **ou** carte personnelle / partagée par un ami dont le contenu diffère) → `conflicts.push({ cardId, existing, incoming })` (comparateur côte à côte *Ma version* vs *Nouvelle version* — garantit qu'un import d'ami n'écrase jamais silencieusement des modifications locales).
  - **Résolution des fiches (`studySheets`) :**
    - Apparie par `id` UUID ou par `(chapterIdRésolu, subchapterIdRésolu ?? null)`.
    - Crée si absente ; si présente avec contenu identique (`title`, `contentMarkdown`, `mediaIds`) → `sheetsSkipped`.
    - Si présente avec contenu différent :
      - `strategy === 'skip'` → `sheetsSkipped`.
      - `strategy === 'update'` → `sheetsToUpdate`.
      - `strategy === 'ask'` → `sheetConflicts.push({ key, existing, incoming })` présenté dans `ConflictResolutionModal` (comparateur *Ma fiche* vs *Nouvelle fiche*, choix *Garder ma fiche* / *Remplacer par la nouvelle*) afin de ne jamais écraser silencieusement les notes de l'étudiant.
  - Retourne `DeckMergePlan` avec compteurs par format (`countsByType`), `nodesToCreate`, `cardsToCreate`, `cardsToUpdate`, `cardsSkipped`, `conflicts`, `sheetsToCreate`, `sheetsToUpdate`, `sheetsSkipped`, `sheetConflicts`, `mediaToUpsert`, `warnings`.

### 5.3 Import Tableur CSV (`src/engine/csvImport.ts`)

- `export type CsvTargetField = 'ignore' | 'type' | 'front' | 'back' | 'clozeText' | 'hint' | 'explanation' | 'tags' | 'optionA' | 'optionB' | 'optionC' | 'optionD' | 'optionE' | 'correctOptions'`
- `parseCsvText(rawText: string)` : retire un BOM UTF-8 (`\uFEFF`) éventuel, appelle `Papa.parse(clean, { header: true, skipEmptyLines: 'greedy', delimitersToGuess: [',', ';', '\t'] })`, retourne `{ headers, rows, delimiter, parseErrors }`.
- `suggestCsvMapping(headers: string[]): Record<string, CsvTargetField>` : auto-mappe les noms usuels FR/EN (insensible à la casse et aux accents : `type`/`format`, `recto`/`front`/`question`, `verso`/`back`/`reponse`, `cloze`/`texte a trous`, `indice`/`hint`, `explication`/`explanation`, `tags`/`etiquettes`, `option_a`..`option_e` / `a`..`e`, `bonnes_reponses`/`reponses_correctes`/`correct`).
- `buildCardsFromCsvRows(rows, mapping, chapterId, subchapterId?)` :
  - `type` par défaut `'flashcard'` si colonne non mappée ou vide ; accepte `flashcard`, `cloze`, `qcm`, `qcs` (et alias courants FR comme `texte à trous`).
  - `tags` séparés par `|` ou `,` (si séparateur CSV est `;`) ; nettoie via `sanitizeImportedTags`.
  - Pour `qcm`/`qcs` : assemble les colonnes `optionA`..`optionE` non vides avec `isCorrect` déterminé par `correctOptions` (ex. `A,C` ou `A;C` ou `AC`).
  - Valide chaque ligne via `validateAndNormalizeCardPayload` et retourne `{ validCards, rowErrors, warnings }`.
- `CSV_TEMPLATE_CONTENT` : fichier CSV prêt à ouvrir sous Excel/Numbers FR (séparateur `;`, exemples Flashcard, Cloze, QCM, QCS avec formules LaTeX/`\ce{}`).

### 5.4 Rappels de sauvegarde (`src/engine/backupReminder.ts`)

- `export const BACKUP_REMINDER_CARD_THRESHOLD = 100`
- `export const BACKUP_REMINDER_DAYS_THRESHOLD = 7`
- `getBackupReminderStatus({ settings, totalCardsCount, oldestCardCreatedAt, now })` :
  - Si `totalCardsCount === 0` → `{ shouldRemind: false, reason: null, cardsSinceBackup: 0, daysSinceBackup: null }`.
  - `cardsSinceBackup = settings.cardsCreatedSinceBackup`.
  - `referenceDateIso = settings.lastBackupDate ?? oldestCardCreatedAt`.
  - `daysSinceBackup` = nombre entier de jours calendaires écoulés entre `referenceDateIso` et `now` (ou `null` si aucune référence).
  - `cardsExceeded = cardsSinceBackup >= 100`, `daysExceeded = daysSinceBackup !== null && daysSinceBackup >= 7`.
  - `shouldRemind = cardsExceeded || daysExceeded`, `reason = cardsExceeded && daysExceeded ? 'both' : cardsExceeded ? 'cards' : daysExceeded ? 'days' : null`.

### 5.5 Dépôts transactionnels (`src/db/backup.ts` & `src/db/tags.ts`)

- **`src/db/backup.ts` :**
  - `exportSelectiveDeck({ scopeNodeId, includeHints, includeTags, includeSheets, meta? }): Promise<RevisoDeckPackage>` :
    - Collecte les nœuds du périmètre (si `scopeNodeId !== null` : ancêtres du nœud + nœud + descendants non archivés ; si `null` : tous les nœuds non archivés) et en retire `manualMastery`, `offAnkiTasks`.
    - Collecte les cartes appartenant aux chapitres/sous-chapitres du périmètre : retire `locallyModified`, `isOfficial` et `sourceDeckId` (un export utilisateur n'est jamais officiel), retire `hint` si `!includeHints`, met `tags: []` si `!includeTags` (sinon applique `sanitizeImportedTags`), ne touche jamais `cardProgress`.
    - Si `includeSheets`, collecte les `studySheets` du périmètre.
    - Collecte uniquement les `media` dont l'ID est référencé par les cartes ou fiches retenues.
  - `applyDeckMerge({ plan, conflictResolutions, sheetConflictResolutions, markAsOfficial, sourceDeckId, deckVersion }): Promise<ApplyDeckMergeResult>` :
    - **Séparation Officiel / Utilisateur (`SPEC.md` §1.2) :** `AiJsonImportTab` appelle toujours `applyDeckMerge` avec `markAsOfficial: false` (ne modifie jamais `installedDecks` et n'octroie jamais `isOfficial: true` sur un fichier importé manuellement). Seul `LibraryTab` (qui charge `/decks/manifest.json`) passe `markAsOfficial: true`, `sourceDeckId` et `deckVersion`.
    - Transaction `rw` sur `[db.hierarchyNodes, db.cards, db.studySheets, db.media, db.installedDecks, db.appSettings]` :
      - Insère `nodesToCreate` ;
      - Insère uniquement les `mediaToUpsert` réellement référencés par les cartes/fiches retenues après résolution des conflits ;
      - Crée `cardsToCreate` (avec `isOfficial: true, sourceDeckId, locallyModified: false` uniquement si `markAsOfficial === true`, sinon sans ces champs ; `seenInClass: true`) et met à jour les cartes retenues (`cardsToUpdate` + conflits résolus en `'use_incoming'`) en **préservant `existing.seenInClass`, `existing.createdAt` et sans jamais modifier `db.cardProgress`** (et en remettant `locallyModified: false` lorsque la carte est mise à jour avec `'use_incoming'` ou `strategy: 'update'`) ;
      - Met à jour `studySheets` (`sheetsToCreate`, `sheetsToUpdate` + `sheetConflicts` résolus en `'use_incoming'`) ;
      - Appelle `deleteOrphanMediaInTx(replacedMediaIds)` ;
      - Incrémente `appSettings.cardsCreatedSinceBackup` de `createdCardsCount` ;
      - Si `markAsOfficial && sourceDeckId && deckVersion` : `db.installedDecks.put({ deckId: sourceDeckId, version: deckVersion, installedAt: nowIso() })`.
  - `exportFullBackup(): Promise<RevisoFullBackup>` :
    - Lit les 10 tables Dexie, met à jour `appSettings` (`lastBackupDate: nowIso()`, `cardsCreatedSinceBackup: 0`) dans une transaction `rw`, retourne le backup complet (contenant ces valeurs à jour).
  - `restoreFullBackup(rawText: string): Promise<RestoreBackupSummary>` :
    - Parse et valide strictement via `revisoFullBackupSchema` (lève `BackupError` avec message FR si invalide ou si c'est un paquet partagé `reviso-deck`).
    - Transaction `rw` sur les **10 tables Dexie** : `clear()` sur chaque table puis `bulkPut()` des données validées ; garantit l'existence de la ligne `appSettings` (`id: 'settings'`) fusionnée avec `DEFAULT_SETTINGS` et `cardsCreatedSinceBackup: 0`.
- **`src/db/tags.ts` :**
  - `listAllTags(): Promise<TagSummary[]>` (`{ tag: string; count: number }[]`).
  - `renameOrMergeTag(fromTag: string, toTag: string): Promise<{ updatedCards: number; merged: boolean }>` : rejette les tags vides ou réservés (`Points faibles`/`sangsue`) avec `CardError` ; transaction `rw` sur `db.cards`.
  - `deleteTagGlobally(tag: string): Promise<number>` : transaction `rw` sur `db.cards`.

### 5.6 Bibliothèque officielle (`public/decks/*`, `src/lib/deckLibrary.ts`, `vite.config.ts`)

- **`public/decks/manifest.json`** + **`public/decks/chimie-organique-bases.json`** :
  - 1 paquet officiel `v1.0` (`id: "chimie-organique-bases"`, 8 cartes scientifiques en français couvrant Flashcard, Cloze, QCM, QCS, Résolution guidée + 1 fiche de synthèse, UUIDs v4 fixes, zéro donnée personnelle).
- **`src/lib/deckLibrary.ts`** :
  - `LIBRARY_CACHE_KEY = 'reviso-library-manifest-cache-v1'`
  - `loadDeckManifest(): Promise<{ manifest: DeckManifest; fromCache: boolean; cachedAt?: string }>` : fetch `${import.meta.env.BASE_URL}decks/manifest.json` (`cache: 'no-cache'`), valide via `deckManifestSchema`, met en cache dans `localStorage` ; en cas d'échec réseau/offline, sert le cache `localStorage` avec `fromCache: true`, sinon lève une erreur FR claire.
  - `fetchOfficialDeck(file: string): Promise<RevisoDeckPackage>` : vérifie que `file` est un nom de fichier relatif sûr (pas de `..` ni `http://`), fetch `${import.meta.env.BASE_URL}decks/${file}`, valide via `revisoDeckPackageSchema`.
- **`vite.config.ts`** : ajoute `workbox.runtimeCaching` avec stratégie `NetworkFirst` sur `/\/decks\/.*\.json$/` (cache name `'reviso-decks-cache'`) pour assurer aussi la mise en cache Service Worker hors-ligne des paquets consultés.

### 5.7 Onglet 4 — `CreateSharePage.tsx` & ses 4 nouveaux sous-onglets

- `CreateSharePage.tsx` synchronise `activeTab` avec `?tab=quick|ai|csv|export|library` (défaut `quick`, rétrocompatible avec `CreateSharePage.test.tsx`).
- **`AiJsonImportTab.tsx`** + **`ConflictResolutionModal.tsx`** :
  - Bouton **« Copier le prompt prêt à l'emploi »** (+ aperçu dépliable).
  - Zone textarea JSON + import fichier `.json`, sélecteur chapitre/sous-chapitre de destination optionnel, radio stratégie UUID (*Me demander en cas de conflit* par défaut / *Mettre à jour* / *Ignorer*), bouton *« Analyser »*.
  - Aperçu structuré : cartes par format, arborescence détectée, fiches, mises à jour, conflits, avertissements, erreurs détaillées.
  - Si des conflits existent en mode *Me demander*, ouvre `ConflictResolutionModal` (comparateur côte à côte *Ma version* vs *Nouvelle version* champ par champ : recto/verso/cloze/options/étapes/indice/explication/tags, choix individuel + actions de lot) puis applique `applyDeckMerge`.
- **`CsvImportTab.tsx`** :
  - Bouton **« Télécharger le modèle CSV »** (BOM UTF-8 + `;`).
  - Upload fichier `.csv` ou zone de collage, affichage du séparateur détecté (`,` / `;` / `\t`), sélecteur chapitre/sous-chapitre cible, tableau de mappage des colonnes auto-rempli, aperçu des cartes valides + liste d'erreurs par numéro de ligne, bouton *« Importer »*.
- **`ExportDeckTab.tsx`** :
  - Sélecteur granulaire de périmètre (`ScopeSelect` existant !), **3 cases à cocher** (*Inclure les Indices 💡*, *Inclure les Tags — sans `Points faibles`*, *Inclure les Fiches de synthèse*), compteur temps réel (cartes, fiches, médias), mention explicite d'exclusion FSRS/données perso, bouton *« Exporter le paquet (.json) »*.
- **`LibraryTab.tsx`** :
  - Charge `loadDeckManifest()`, affiche un bandeau discret si servi depuis le cache hors-ligne, liste les paquets avec badge **« Officiel »**, version, compteur de cartes, description.
  - Compare `entry.version` à `installedDecks.get(entry.id)?.version` via `compareVersions` :
    - Non installé → bouton **« Installer »**
    - Installé à jour → badge **« Installé »** + bouton discret *« Réinstaller »*
    - `compareVersions(entry.version, installed.version) > 0` → badge **« Mise à jour dispo »** + bouton **« Mettre à jour »**
  - L'installation/mise à jour passe par `planDeckMerge` (stratégie `'ask'` par défaut pour protéger les cartes modifiées localement via `ConflictResolutionModal`) et `applyDeckMerge({ markAsOfficial: true, sourceDeckId: entry.id, deckVersion: entry.version })`.

### 5.8 Rappels de sauvegarde, Stockage & Gestion des tags (`DashboardPage` & `ToolsPage`)

- **`src/components/backup/BackupReminderBanner.tsx`** :
  - Lit `db.appSettings` et `db.cards`, évalue `getBackupReminderStatus`.
  - Si `shouldRemind`, affiche une bannière discrète (ambre/neutre sobre) avec raison explicite (ex. *« 104 cartes créées depuis votre dernière sauvegarde »* ou *« Dernière sauvegarde il y a 9 jours »*) et bouton **« Sauvegarder maintenant »** (exécute `exportFullBackup()` + téléchargement `.reviso-backup.json` en 1 clic).
  - Monté dans `DashboardPage` (en haut, quand programme non vide) et dans `ToolsPage › Paramètres`.
- **`src/components/tools/BackupStorageCard.tsx`** (dans `ToolsPage › Paramètres`) :
  - Affiche l'estimation de stockage (`navigator.storage?.estimate?.()`, formaté en Ko/Mo, repli discret si non supporté par le navigateur), la date de dernière sauvegarde et le compteur de cartes créées depuis.
  - Bouton **« Exporter une sauvegarde complète »** (télécharge `reviso-backup-YYYY-MM-DD.reviso-backup.json`).
  - Input fichier **« Restaurer une sauvegarde »** (`.json` / `.reviso-backup.json`) → valide via `revisoFullBackupSchema`, affiche le résumé dans `ConfirmDialog` destructif (*« Remplacer toutes vos données locales par cette sauvegarde ? »*), puis appelle `restoreFullBackup`.
- **`src/components/tools/TagManagerCard.tsx`** (dans `ToolsPage › Paramètres`) :
  - Liste les tags utilisés (triés par fréquence) avec nombre de cartes ; actions *Renommer / Fusionner* (formulaire inline ou `Modal`, indiquant clairement si le nom cible fusionnera deux tags existants) et *Supprimer* (via `ConfirmDialog`).

## 6. Ce qui est laissé au constructeur

- Choix visuels fins (espacements, classes Tailwind cohérentes avec les Phases 1–4, icônes `lucide-react`).
- Formatage exact des noms de fichiers exportés (`reviso-paquet-<slug>-YYYY-MM-DD.json`, `reviso-backup-YYYY-MM-DD.reviso-backup.json`, `reviso-modele.csv`).
- Découpage interne des sous-composants dans `src/components/importExport/` et `src/components/tools/`.
- Couverture complète de tests unitaires et d'intégration (schémas `zod`, fusion UUID + conflits, CSV Excel/Numbers, rappels 100 cartes / 7 jours, export sélectif sans fuite FSRS/`Points faibles`, backup/restauration 10 tables, Bibliothèque online & offline cache, gestionnaire de tags).
