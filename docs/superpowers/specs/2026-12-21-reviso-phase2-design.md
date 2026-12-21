# Reviso — Phase 2 : Formats de cartes, Éditeur & Rendu Scientifique

> Document de conception. Référence produit complète : [`SPEC.md`](../../../SPEC.md) (sections 3.2, 4.2, 4.4, 6).
> Ce document ne couvre **que la Phase 2** et s'appuie sur le socle livré en Phase 1.

## 1. Intention

La Phase 1 a posé la PWA hors-ligne, les 10 tables Dexie et l'arborescence à 5 niveaux. La Phase 2 rend le contenu vivant : un étudiant en chimie ou médecine peut **lire, tester, créer, modifier et supprimer** des cartes dans les 6 formats scientifiques prévus, avec rendu LaTeX/chimie hors-ligne (`KaTeX` + `mhchem`), collage d'images compressées en local et éditeur visuel d'occlusion d'image.

Tout ce qui est construit en Phase 2 (`MathText`, `CardViewer`, `CardEditorModal`, `src/db/cards.ts`, `src/engine/imageCompress.ts`) est directement réutilisé en Phase 3 (`StudySession`, raccourci `E`), Phase 4 (Fiches de synthèse avec `MathText` et images) et Phase 5 (Import/Export JSON/CSV).

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (Phase 2)**
1. Rendu scientifique hors-ligne `MathText` (`katex` + `katex/contrib/mhchem`, CSS et polices KaTeX précachées par Workbox) gérant `$...$`, `$$...$$`, `\ce{}`, mise en forme légère (`**gras**`, `*italique*`, retours à la ligne) et trous `{{...}}` y compris à l'intérieur d'une formule mathématique.
2. Compression locale d'images (`src/engine/imageCompress.ts`) : redimensionnement proportionnel max `1600 px`, encodage WebP qualité `0.8` (repli JPEG si WebP non supporté par `<canvas>`), stockage dans `db.media`, collage `Ctrl/Cmd+V` et import par fichier.
3. Dépôt transactionnel des cartes (`src/db/cards.ts`) : CRUD, validation par format, interrupteur « Vu en cours » niveau 3 (`card.seenInClass`), mise à jour de `locallyModified` et `appSettings.cardsCreatedSinceBackup`, nettoyage des médias orphelins, `cardProgress` et questions liées à la carte.
4. Composants de rendu interactifs pour les **6 formats** (`flashcard`, `cloze`, `qcm`, `qcs`, `occlusion`, `guided`) regroupés dans `CardViewer` (avec Indice 💡 et explication globale), réutilisables en aperçu (Phase 2) et en session de révision (Phase 3).
5. Éditeur rapide `CardEditor` avec barre d'insertion LaTeX/Chimie, aperçu en direct, collage d'images et éditeur visuel d'**Occlusion d'image** (`0–100 %`, souris et tactile) :
   - en pleine page dans l'onglet **Créer & Partager** (sous-onglet *Éditeur rapide* actif ; les autres sous-onglets en placeholder Phase 5) ;
   - en modale (`CardEditorModal`) depuis **Programme** (`+ Carte` et édition d'une carte).
6. Liste des cartes dans l'onglet **Programme** (`NodeScreen`) pour tout chapitre ou sous-chapitre : aperçu interactif au clic, édition, suppression confirmée, interrupteur « Vu en cours » niveau 3.
7. Durcissement de `Modal` (piège de focus `Tab`, fermeture sur fond uniquement si `pointerdown` et `click` ont lieu sur le fond, garde pendant la soumission).
8. `npx vitest run`, `npm run build` et `npm run lint` passent sans erreur.

**Non-objectifs (phases ultérieures)**
- Algorithme FSRS, notation 1–4, file de révision, barèmes chiffrés QCM/QCS (`/20`), modes Examen/Ciblé, raccourcis clavier de session (`Espace`, `1–4`, `H`, `E`, `F`, `Q`) : Phase 3.
- Tableau de maîtrise, fiches de synthèse, carnet de questions, chronomètre, dashboard : Phase 4.
- Import IA JSON (`zod`), Import CSV (`papaparse`), Export sélectif, Bibliothèque, Backup : Phase 5.

**Anti-objectifs**
- Aucun backend, aucun appel réseau pour les formules ou images (KaTeX CSS/polices 100 % bundlées localement, zéro CDN).
- Zéro injection HTML non sécurisée (`dangerouslySetInnerHTML` réservé exclusivement au HTML généré par `katex.renderToString`, jamais sur du texte utilisateur brut).
- Zéro occurrence du terme « sangsue » (uniquement **`Points faibles`**).
- Aucune perte silencieuse d'image ou de média partagé lors d'une modification ou suppression de carte.

## 3. Contraintes

- Modèle `Card` et `MediaItem` : **strictement** ceux de `SPEC.md` §3.2 et `src/types/cards.ts` (aucune migration de schéma Dexie requise en Phase 2).
- `katex` est déjà installé (`^0.19.1`). Importer `katex/dist/katex.min.css` et `katex/contrib/mhchem` ; vérifier que Workbox précache bien les polices KaTeX (`.woff2` / `.woff` / `.ttf` déjà dans `workbox.globPatterns`).
- Responsive desktop (`>= 1024px`) et mobile (`< 1024px`), thème clair et sombre, esthétique sobre type Notion / Apple Notes.
- Tous les IDs (`Card.id`, `MediaItem.id`, `OcclusionRect.id`, `GuidedStep.id`) générés via `newId()` (`crypto.randomUUID()`).

## 4. Approches considérées

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Rendus de cartes interactifs réutilisables (`CardViewer` + 5 vues) dès la Phase 2** | On peut tester réellement chaque format (retourner, cocher QCM/QCS avec correction, révéler caches et étapes, afficher l'Indice 💡) dans l'aperçu et dans *Programme* ; `StudySession` (Phase 3) réutilise `CardViewer` directement sans réécriture | Un peu plus de code en Phase 2 (récompensé en Phase 3) |
| B. Rendus statiques en Phase 2, interactivité reportée en Phase 3 | Plus court à court terme | Réécriture en Phase 3 ; impossible de tester QCM, Occlusion ou Résolution guidée avant la Phase 3 |

**Choix du propriétaire : Approche A.**

Pour l'Occlusion d'image en mode `one_by_one` :
- **Option A retenue par le propriétaire :** 1 seule `Card` en base avec `occlusionRects[]` et `occlusionMode: 'one_by_one' | 'all_at_once'`, strictement conforme à `SPEC.md` §3.2 et aux données de démo de Phase 1. En mode `one_by_one`, les caches se révèlent un par un (au clic sur un cache ou via « Révéler le cache suivant ») ; en mode `all_at_once`, tout se révèle d'un coup.

## 5. Conception détaillée

### 5.1 Rendu scientifique `MathText` (`src/components/common/MathText.tsx`)

- Initialise `katex/contrib/mhchem` une seule fois dans un module dédié (`src/lib/katex.ts`) qui exporte `renderMath(expr: string, displayMode: boolean): string` utilisant `katex.renderToString(expr, { displayMode, throwOnError: false, strict: 'ignore' })`.
- `src/main.tsx` (ou `src/lib/katex.ts`) importe `katex/dist/katex.min.css` afin que Vite bundle la feuille de style et les polices dans `dist/` et que le Service Worker les précache hors-ligne.
- **Parseur pur (`src/engine/mathText.ts`)** découpant une chaîne en jetons typés :
  1. Blocs display `$$...$$` (multi-lignes autorisé) ;
  2. Maths inline `$...$` (sans traverser de ligne vide, `$` échappé `\$` rendu comme `$` littéral) ;
  3. Formules chimiques `\ce{...}` isolées hors `$...$` (scanner à accolades équilibrées, rendues en maths inline pour tolérer la saisie rapide et les imports IA de la Phase 5) ;
  4. Dans le texte hors maths : `**gras**` et `*italique*` (y compris lorsqu'ils englobent une formule inline comme `**$\text{S}_\text{N}2$**` dans les cartes de démo), retours à la ligne (`\n` → `<br />`), et texte brut échappé par React (jamais `innerHTML`).
- **Trous Cloze (`{{...}}`) :** un parseur pur (`src/engine/cloze.ts`) découpe `clozeText` en segments texte / trou `{ index, answer, inMath }` en détectant si un `{{...}}` est situé à l'intérieur d'un bloc `$...$` / `$$...$$` (cas réel présent dans la carte de démo `c2` : `$\text{pH} = {{pKa}}$`).
  - Hors maths : rendu comme bouton/badge cliquable (`[…]` masqué, réponse rendue avec `MathText` une fois révélée).
  - Dans une formule `$...$` / `$$...$$` : tant que le trou est masqué, remplacé dans la formule par `\boxed{\text{?}}` (ou `\text{[…]}`) et cliquable pour révéler ; une fois révélé, rendu dans la formule avec mise en évidence (`\color{#059669}{...}` ou badge inline adjacent).

### 5.2 Compression et stockage local d'images (`src/engine/imageCompress.ts`, `src/db/media.ts`)

- `compressImageFile(file: Blob, options?: { maxWidth?: number; quality?: number }): Promise<{ dataUrl: string; mimeType: string; size: number }>`
  - Défauts : `maxWidth = 1600`, `quality = 0.8`.
  - Redimensionne uniquement si `width > maxWidth` (conserve le ratio). Ne grossit jamais une petite image.
  - Tente `canvas.toDataURL('image/webp', quality)` (ou `toBlob`) ; si le résultat ne commence pas par `data:image/webp` (vieux navigateurs / certains canvas), bascule automatiquement sur `image/jpeg` qualité `0.85`.
  - Si le fichier source est déjà `image/svg+xml`, conserve tel quel (encodé en data URL) sans rasteriser.
  - Refuse les fichiers non-image avec une erreur FR explicite (`Format d'image non pris en charge.`). Limite de sécurité avant décodage : 20 Mo (`Image trop volumineuse (max 20 Mo).`).
- `saveCompressedImage(file: Blob): Promise<MediaItem>` dans `src/db/media.ts` : compresse et enregistre dans `db.media` avec `newId()`.
- `useMediaMap(ids: string[])` hook léger via `useLiveQuery` retournant `Map<string, MediaItem>` pour afficher les images dans `CardViewer` et `CardEditor`.

### 5.3 Dépôt transactionnel des cartes (`src/db/cards.ts`)

- `class CardError extends Error`
- `createCard(input: CreateCardInput): Promise<Card>`
  - Valide l'emplacement : `chapterId` doit exister avec `type === 'chapter'` ; si `subchapterId` est fourni (non `null`), doit exister avec `type === 'subchapter'` et `parentId === chapterId`.
  - Valide le contenu selon `type` (cf. règles §5.4).
  - Nettoie les `tags` (`trim()`, dédoublonnage insensible à la casse, suppression des tags vides ; interdit le tag réservé `Points faibles` ou `sangsue` dans `Card.tags` — `Points faibles` vit uniquement sur `CardProgress.isWeakPoint`).
  - Transaction `rw` sur `hierarchyNodes, cards, appSettings` : insère la carte (`id: newId()`, `createdAt = updatedAt = nowIso()`, `seenInClass: input.seenInClass ?? true`) et incrémente `appSettings.cardsCreatedSinceBackup` de `+1` (prépare le rappel de sauvegarde 100 cartes de la Phase 5).
- `updateCard(id: string, patch: UpdateCardInput): Promise<Card>`
  - Transaction `rw` sur `hierarchyNodes, cards, studySheets, questions, media` : vérifie existence, emplacement et contenu ; normalise la carte persistée pour ne conserver que les champs correspondant à son `type` final (les champs inutilisés d'un ancien format sont retirés à l'enregistrement afin de garder les cartes propres et libérer les médias devenus orphelins).
  - Si `chapterId` change (déplacement vers un autre chapitre ou une autre matière), résout le nouvel ancêtre `subjectId` et resynchronise `{ chapterId, subjectId }` sur les `questions` liées par `cardId === id`.
  - Si la carte existante a `isOfficial || sourceDeckId`, force `locallyModified: true` (détection de conflits en Phase 5) ; met à jour `updatedAt` ; supprime les médias anciennement référencés par cette carte qui ne sont plus référencés par aucune carte ou fiche (`studySheets`) restante.
- `setCardSeenInClass(id: string, seenInClass: boolean): Promise<void>` : met à jour `seenInClass` et `updatedAt` (ne modifie pas `locallyModified`, car c'est un réglage de progression locale).
- `deleteCard(id: string): Promise<void>`
  - Transaction `rw` sur `cards, cardProgress, studySheets, questions, media` : supprime la carte, sa ligne `cardProgress` éventuelle, les `questions` liées à `cardId === id`, et les médias devenus orphelins (en vérifiant toutes les cartes et `studySheets` restantes, même règle qu'en Phase 1 `db/hierarchy.ts`).

### 5.4 Règles de validation par format (partagées éditeur + dépôt)

| Format (`CardType`) | Champs requis |
|---|---|
| `flashcard` | `front` non vide (ou au moins 1 image recto) ET `back` non vide (ou au moins 1 image verso) |
| `cloze` | `clozeText` non vide contenant au moins un trou `{{...}}` non vide |
| `qcm` | `front` non vide (ou image), au moins 2 `options` avec texte non vide, au moins 1 option `isCorrect: true` |
| `qcs` | `front` non vide (ou image), au moins 2 `options` avec texte non vide, **exactement 1** option `isCorrect: true` |
| `occlusion` | `occlusionImageId` présent (existant ou fourni) ET au moins 1 `occlusionRect` valide (`width > 0 && height > 0`) ; `occlusionMode` par défaut `'one_by_one'` ; `front` facultatif (consigne/titre au-dessus du schéma, utilisé par la carte de démo `c5`) |
| `guided` | `front` non vide (ou image), au moins 1 `guidedStep` (avec `prompt` ou `solution` non vide), `back` (solution finale) optionnel mais encouragé |

### 5.5 Rendus interactifs des 6 formats (`src/components/cards/*`)

- **`CardViewer`** (`card`, `mediaMap`, `revealed?`, `onRevealChange?`, `hintVisible?`, `onHintVisibleChange?`, `hideHint?`, `onQcmSubmit?`, `interactive?`):
  - Gère le mode contrôlé (pour Phase 3 `StudySession`) **et** non-contrôlé (pour l'aperçu Phase 2) afin qu'un seul composant serve partout.
  - Affiche en tête : badge discret du format, tags, et bouton **Indice 💡** (si `card.hint` existe et `!hideHint`).
  - Délègue le corps au composant spécialisé :
    - `FlashcardView` : recto (`MathText` + images) → bouton « Révéler la réponse » → verso (`MathText` + images).
    - `ClozeView` : chaque trou `{{...}}` cliquable individuellement + bouton « Tout révéler » (qui passe `revealed = true`).
    - `QcmView` : affiche l'énoncé (`front` avec `MathText` + `frontMediaIds` éventuels), gère `qcm` (cases à cocher, sélection multiple) et `qcs` (boutons radio, choix unique). Bouton « Valider » → révèle pour chaque proposition si elle était attendue / cochée à tort / oubliée (code couleur sobre vert / rouge / ambre) + `option.explanation` rendue avec `MathText`.
    - `OcclusionView` : affiche la consigne optionnelle `front` (`MathText`), puis l'image + calques positionnés en `%`.
      - En `one_by_one` : le cache actif est mis en évidence (contour accentué) ; cliquer un cache ou le bouton « Révéler le cache suivant » le dévoile et affiche sa légende (`label`) ; quand tous sont révélés (ou clic « Tout révéler »), `revealed = true`.
      - En `all_at_once` : tous masqués, puis tous révélés d'un coup (clic « Tout révéler »).
    - `GuidedView` : énoncé (`front` + images) ; étapes triées par `order`, dévoilées une par une via « Révéler l'étape suivante » (`prompt` + `solution` avec `MathText`) ; dernière étape + solution finale (`back` + images) passent `revealed = true`.
  - Une fois `revealed === true` : affiche le bloc **Explication** (`card.explanation` avec `MathText`) s'il est renseigné.

### 5.6 Éditeur rapide & Occlusion visuelle (`src/components/editor/*`)

- **`CardEditor`** (`mode: 'create' | 'edit'`, `initialCard?`, `defaultChapterId?`, `defaultSubchapterId?`, `onSaved`, `onCancel?`, `showSaveAndContinue?`):
  - **Emplacement :** sélecteur hiérarchique lisible (`Matière › Chapitre`, groupé par semestre/matière, excluant par défaut les nœuds archivés sauf si la carte éditée appartient à un nœud archivé) + sélecteur facultatif de sous-chapitre. Si aucun chapitre n'existe encore, affiche un message sobre avec un lien vers `#/programme`.
  - **Sélecteur de format :** 6 boutons/onglets sobres (Flashcard, Texte à trous, QCM, QCS, Occlusion, Résolution guidée). Changer de format en cours de saisie conserve le brouillon en mémoire (évite toute perte sur clic accidentel) ; seuls les champs propres au format final sont enregistrés à la sauvegarde.
  - **Barre d'insertion scientifique (`MathToolbar`) :** boutons rapides insérant au curseur du champ texte actif (sans perdre la sélection) : `\ce{}`, `→` (`\to`), `⇌` (`<=>`), Fraction (`\frac{}{}`), Exposant (`^{}`), Indice (`_{}`), `α`, `β`, `Δ`, `μ`, `$...$`, `$$...$$`, et pour le format Texte à trous un bouton **`{{Trou}}`** qui entoure le texte sélectionné (ou insère `{{}}`). Lorsque le curseur est hors délimiteurs `$...$` / `$$...$$`, les macros scientifiques (`\ce{}`, `\to`, `\frac{}{}`, `^{}`, `_{}`, lettres grecques) sont automatiquement entourées de `$...$` ; à l'intérieur d'un bloc math, elles sont insérées telles quelles.
  - **Images (`ImageAttachmentBar`) :** bouton « Ajouter une image » + gestion de `onPaste` sur les champs recto/verso (colle automatiquement les images du presse-papiers via `saveCompressedImage`, affiche miniatures avec bouton supprimer).
  - **Éditeur QCM/QCS :** liste dynamique d'options `A`, `B`, `C`, `D`, `E`… (ajout, suppression min 2, bascule correcte — en QCS cocher une option décoche les autres automatiquement, champ explication dépliable par option).
  - **Éditeur Résolution guidée :** liste d'étapes ordonnées (prompt + solution, ajouter, monter/descendre, supprimer) + solution finale (`back`).
  - **Éditeur visuel d'Occlusion (`OcclusionEditor`) :**
    - Champ facultatif **Consigne / Titre** (`front`, compatible `MathToolbar` + `MathText`) au-dessus de l'image.
    - Zone de collage (`Ctrl/Cmd+V`) ou import fichier d'image (compressée via `saveCompressedImage`).
    - Sur l'image : cliquer-glisser (Pointer Events, souris + tactile) pour dessiner un nouveau rectangle normalisé (`0..100 %`, taille min `2 % × 2 %` pour éviter les clics accidentels) ; cliquer un rectangle pour le sélectionner ; glisser pour déplacer ; poignée bas-droite pour redimensionner ; barre latérale/dessous listant les caches avec édition de la légende (`label`) et suppression ; sélecteur de mode (`Un cache à la fois` / `Tous d'un coup`).
  - **Métadonnées :** champ Indice 💡, Explication globale, Tags (puces ajoutées par `Entrée` ou `,`, autocomplétion légère sur les tags existants en base), interrupteur « Vu en cours ».
  - **Aperçu en direct :** côte à côte sur grand écran (`>= 1024px` en page pleine), ou onglet *Éditer / Aperçu* en modale et sur mobile, utilisant `CardViewer`.
  - **Enchaînement rapide** (en page *Créer & Partager*) : bouton **« Enregistrer et ajouter une autre »** qui sauvegarde, affiche une confirmation discrète (« Carte enregistrée »), vide le contenu mais **conserve** le chapitre, le sous-chapitre et le format sélectionnés.

### 5.7 Intégration dans *Programme* et *Créer & Partager*

- **Onglet *Programme* (`NodeScreen` → `CardListSection`) :**
  - Affiché uniquement quand `node.type === 'chapter'` ou `node.type === 'subchapter'`.
  - Sur un **Chapitre** : affiche les sous-chapitres (s'il y en a) puis la section **Cartes** listant les cartes rattachées directement au chapitre (`chapterId === node.id && !subchapterId`), avec un bouton **`+ Carte`**. Si des sous-chapitres contiennent des cartes, un indicateur discret mentionne leur nombre (ex. « + 6 cartes dans les sous-chapitres »).
  - Sur un **Sous-chapitre** : affiche directement la section **Cartes** (`subchapterId === node.id`) avec **`+ Carte`**.
  - Chaque carte de la liste affiche : badge format, extrait rendu en `MathText`, tags (max 3 + `+N`), interrupteur **« Vu en cours »** niveau 3 (`card.seenInClass`, grisé « En pause » si le chapitre, le sous-chapitre ou la carte est en pause), bouton **Aperçu** (ou clic sur la carte → `CardPreviewModal` interactif), menu/boutons **Modifier** (`CardEditorModal`) et **Supprimer** (`ConfirmDialog` puis `deleteCard`).
- **Onglet *Créer & Partager* (`CreateSharePage`) :**
  - Barre de sous-onglets interne : **Éditeur rapide** (actif par défaut), puis *Import IA*, *Import CSV*, *Exporter*, *Bibliothèque* (affichant chacun un état sobre « Disponible en Phase 5 »).

### 5.8 Durcissement de `Modal` (`src/components/common/Modal.tsx`)

- Ajoute le piège de focus clavier (`Tab` / `Shift+Tab` bouclent dans le dialogue).
- Ajoute une prop optionnelle `size?: 'md' | 'lg' | 'xl'` (pour `CardEditorModal` et `CardPreviewModal`) et `closeDisabled?: boolean` (bloque `Échap`, le bouton fermer et le clic fond pendant une sauvegarde).
- Ferme sur clic fond uniquement si `pointerdown` **et** `click` ont eu lieu sur le fond (évite de fermer la modale en sélectionnant du texte jusqu'au bord).

## 6. Laissé au builder

- Découpage interne des sous-composants de l'éditeur (ex. `QcmOptionsEditor`, `GuidedStepsEditor`, `TagInput`, `MathToolbar`).
- Style visuel exact des badges de format et de la palette claire/sombre (dans la continuité sobre de la Phase 1).
- Détail du stockage temporaire des images collées avant enregistrement (ex. médias créés pendant une édition annulée nettoyés à l'annulation, ou compressés en mémoire puis sauvés dans `db.media` au moment de `createCard`/`updateCard` — sauvegarder les nouveaux médias uniquement au submit dans la transaction évite tout média orphelin si l'utilisateur ferme l'onglet sans enregistrer !).
- Raccourci `Ctrl/Cmd+Entrée` pour soumettre dans l'éditeur (apprécié mais optionnel).
