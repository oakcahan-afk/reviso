# Reviso Phase 2 — Formats de cartes, Éditeur & Rendu Scientifique — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Livrer le rendu scientifique hors-ligne (`MathText` KaTeX + `mhchem`), la compression et le collage local d'images, le dépôt transactionnel des cartes, les rendus interactifs des 6 formats (`CardViewer`), l'éditeur rapide + éditeur visuel d'occlusion (`CardEditor`), et la gestion des cartes dans **Programme** et **Créer & Partager**.

**Architecture:** Aucun changement de schéma Dexie (les 10 tables v1 de la Phase 1 couvrent déjà `cards`, `media`, `cardProgress`, `studySheets`, `questions`, `appSettings`). La logique pure (parsing math/cloze, insertion curseur, compression canvas, validation/normalisation des cartes) est isolée dans `src/engine/` ; les écritures transactionnelles vivent dans `src/db/cards.ts` et `src/db/media.ts`. `CardViewer` et `CardEditor` sont construits dès maintenant pour être réutilisés tels quels en Phase 3 (`StudySession`, raccourci `E`).

**Tech Stack:** Stack Phase 1 inchangée (Vite 8, React 19, TypeScript, Tailwind CSS v4, Dexie 4 + `dexie-react-hooks`, `katex` 0.19 + `katex/contrib/mhchem`, `lucide-react`, `react-router`, Vitest + jsdom + Testing Library + `fake-indexeddb`). Aucune nouvelle dépendance npm requise.

**Spec:** `docs/superpowers/specs/2026-12-21-reviso-phase2-design.md` (design approuvé) et `SPEC.md` (§3.2, §4.2, §4.4, §6).

## Global Constraints

- Aucun backend, aucun compte / connexion, aucun bouton d'administration dans l'UI, aucun CDN externe (KaTeX CSS et polices 100 % bundlés et précachés hors-ligne).
- Terme unique **`Points faibles`** dans le code et l'UI ; le mot « sangsue » ne doit jamais apparaître dans l'interface, les identifiants ni les commentaires (toléré uniquement dans la liste de rejet des tags manuels et les tests négatifs). Le tag `Points faibles` est réservé à `CardProgress.isWeakPoint` et interdit dans `Card.tags`.
- Schéma Dexie v1 et interfaces `Card` / `MediaItem` strictement inchangés (`SPEC.md` §3.2).
- `dangerouslySetInnerHTML` réservé exclusivement au HTML renvoyé par `katex.renderToString` ; jamais de HTML utilisateur brut.
- Identifiants UUID v4 via `newId()` (`crypto.randomUUID()`).
- Occlusion d'image : 1 seule `Card` en base (`occlusionMode: 'one_by_one' | 'all_at_once'`, coordonnées `0..100 %`, champ `front` facultatif).
- Design sobre type Notion / Apple Notes, thème Clair / Sombre, responsive desktop (`>= 1024px`) et mobile.
- `npx vitest run`, `npm run build` et `npm run lint` passent sans erreur à la fin de chaque tâche.

## Review Focus

1. **Trou Cloze `{{...}}` à l'intérieur d'une formule `$...$`** (présent dans la carte de démo `c2` : `$\text{pH} = {{pKa}}$`) → ne casse pas KaTeX, masque la réponse tant qu'elle n'est pas révélée, et révèle proprement au clic ou via « Tout révéler ». Testé en Task 1 et Task 4.
2. **Annulation ou fermeture de l'éditeur après collage/import d'images** → zéro média orphelin écrit dans `db.media` (images compressées gardées en mémoire jusqu'au submit transactionnel). Testé en Task 6.
3. **Modification de carte avec déplacement de chapitre/matière et/ou changement de format** → resynchronise `questions.{chapterId,subjectId}`, retire les champs inutilisés de l'ancien format, et nettoie uniquement les médias devenus orphelins (en vérifiant `cards` et `studySheets`). Testé en Task 3.
4. **Entrée HTML malveillante dans `MathText`** (`<img src=x onerror=alert(1)>`, `<script>`) → affichée comme texte échappé, jamais injectée en DOM. Testé en Task 1.
5. **Sélection de texte dans `Modal` relâchée sur le fond sombre** → ne ferme pas la modale (`pointerdown` + `click` doivent tous deux cibler le fond) et `Tab` boucle dans la modale. Testé en Task 4.

---

## File Structure

```
src/lib/katex.ts                           # import katex CSS + mhchem, renderMath()
src/engine/mathText.ts                     # parseur pur $$, $, \ce{}, gras/italique, \n
src/engine/cloze.ts                        # parseur pur {{...}} hors et dans maths
src/engine/imageCompress.ts                # compression canvas WebP/JPEG max 1600px, SVG passthrough
src/engine/cardValidation.ts               # validation par format, tags, normalisation, libellés
src/engine/mathToolbar.ts                  # insertion curseur auto-wrap $...$ et {{...}}
src/db/media.ts                            # saveCompressedImage, deleteOrphanMediaInTx
src/db/cards.ts                            # CardError, createCard, updateCard, setCardSeenInClass, deleteCard
src/hooks/useMediaMap.ts                   # useLiveQuery -> Map<string, MediaItem>
src/components/common/MathText.tsx         # rendu scientifique sécurisé
src/components/common/Modal.tsx            # (modifié) Tab trap, size, closeDisabled, pointerdown backdrop
src/components/cards/{CardMediaGallery,FlashcardView,ClozeView,QcmView,OcclusionView,GuidedView,CardViewer}.tsx
src/components/editor/{MathToolbar,ImageAttachmentBar,TagInput,QcmOptionsEditor,GuidedStepsEditor,OcclusionEditor,CardEditor,CardEditorModal}.tsx
src/components/program/{CardListSection,CardPreviewModal}.tsx
src/components/program/NodeScreen.tsx      # (modifié) intègre CardListSection sur chapter/subchapter
src/pages/CreateSharePage.tsx              # (modifié) 5 sous-onglets + Éditeur rapide actif
```

---

### Task 1: Rendu scientifique `MathText` + parseurs `mathText` & `cloze` + KaTeX/`mhchem` hors-ligne

**Files:**
- Create: `src/lib/katex.ts`, `src/engine/mathText.ts`, `src/engine/cloze.ts`, `src/components/common/MathText.tsx`
- Test: `src/engine/mathText.test.ts`, `src/engine/cloze.test.ts`, `src/components/common/MathText.test.tsx`

**Interfaces:**
- Produces:
  - `renderMath(expr: string, displayMode: boolean): string` (`src/lib/katex.ts`, importe `'katex/dist/katex.min.css'` et `'katex/contrib/mhchem'`, appelle `katex.renderToString(expr, { displayMode, throwOnError: false, strict: 'ignore' })`)
  - `type MathTextToken = { type: 'text'; value: string } | { type: 'bold'; children: MathTextToken[] } | { type: 'italic'; children: MathTextToken[] } | { type: 'math'; expr: string; display: boolean } | { type: 'newline' }`
  - `parseMathText(input: string): MathTextToken[]` (`src/engine/mathText.ts`)
  - `type ClozeUnit = { type: 'text'; value: string } | { type: 'cloze'; index: number; answer: string } | { type: 'math-with-cloze'; display: boolean; parts: Array<{ type: 'raw'; value: string } | { type: 'cloze'; index: number; answer: string }> }`
  - `parseClozeSegments(input: string): ClozeUnit[]` (`src/engine/cloze.ts`)
  - `countClozeBlanks(input: string): number`
  - `<MathText text={string} className?: string />` (`src/components/common/MathText.tsx`)

- [ ] **Step 1: Écrire les tests en échec**

```ts
// src/engine/mathText.test.ts
test('parse $$display$$, $inline$, \\$ échappé, \\ce{} nu et **gras**/*italique* englobant des maths', () => {
  expect(parseMathText('Eau $$\\ce{2 H2O <=> H3O+ + OH-}$$ et $pK_e = 14$'))
    .toEqual([
      { type: 'text', value: 'Eau ' },
      { type: 'math', expr: '\\ce{2 H2O <=> H3O+ + OH-}', display: true },
      { type: 'text', value: ' et ' },
      { type: 'math', expr: 'pK_e = 14', display: false },
    ]);
  expect(parseMathText('Formule \\ce{Fe^{2+} + H2O} nue')).toContainEqual({
    type: 'math', expr: '\\ce{Fe^{2+} + H2O}', display: false,
  });
  expect(parseMathText('Prix \\$10')).toEqual([{ type: 'text', value: 'Prix $10' }]);
  expect(parseMathText('**$\\text{S}_\\text{N}2$** en *anti*')).toEqual([
    { type: 'bold', children: [{ type: 'math', expr: '\\text{S}_\\text{N}2', display: false }] },
    { type: 'text', value: ' en ' },
    { type: 'italic', children: [{ type: 'text', value: 'anti' }] },
  ]);
});

// src/engine/cloze.test.ts
test('parse {{...}} hors maths et dans $...$ (cas démo c2)', () => {
  expect(countClozeBlanks('Le pH est {{acide}} sous {{7}}')).toBe(2);
  expect(countClozeBlanks('Vide {{   }} ignoré')).toBe(0);
  const units = parseClozeSegments('donc $\\text{pH} = {{pKa}}$.');
  expect(units).toContainEqual({
    type: 'math-with-cloze',
    display: false,
    parts: [
      { type: 'raw', value: '\\text{pH} = ' },
      { type: 'cloze', index: 0, answer: 'pKa' },
    ],
  });
});

// src/components/common/MathText.test.tsx
test('rend KaTeX + mhchem et échappe le HTML utilisateur', () => {
  const { container } = render(
    <MathText text={'$\\ce{H2O}$ et <img src=x onerror=alert(1)> **gras**'} />,
  );
  expect(container.querySelector('.katex')).not.toBeNull();
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
  expect(container.querySelector('strong')?.textContent).toBe('gras');
});
```

- [ ] **Step 2: Run** `npx vitest run src/engine/mathText.test.ts src/engine/cloze.test.ts src/components/common/MathText.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implémenter `src/lib/katex.ts`, `src/engine/mathText.ts`, `src/engine/cloze.ts`, `src/components/common/MathText.tsx`.**
  - Dans `src/lib/katex.ts` : importer `katex` puis `'katex/contrib/mhchem'` (effets de bord qui enregistrent `\ce` et `\pu`) et `'katex/dist/katex.min.css'`.
  - Dans `mathText.ts` : parser les `$$...$$`, `$...$` (sans traverser `\n\n`), `\ce{...}` nu par comptage d'accolades équilibrées, `\$` → `$`, puis `**...**` et `*...*` (récursif sur le contenu pour supporter `**$\text{S}_\text{N}2$**`) et `\n`.
  - Dans `cloze.ts` : ignorer les trous vides `{{   }}`, numéroter `index` séquentiellement `0..k-1`, détecter les blocs `$...$` / `$$...$$` contenant au moins un `{{...}}` non vide pour produire `math-with-cloze`.

- [ ] **Step 4: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS ; vérifier que `dist/assets/` contient les polices KaTeX `.woff2` et que `dist/sw.js` les précache.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(math): offline KaTeX + mhchem MathText renderer and cloze parser"`

---

### Task 2: Compression locale d'images + stockage `media` + hook `useMediaMap`

**Files:**
- Create: `src/engine/imageCompress.ts`, `src/db/media.ts`, `src/hooks/useMediaMap.ts`
- Test: `src/engine/imageCompress.test.ts`, `src/db/media.test.ts`

**Interfaces:**
- Consumes: `db`, `newId` (Phase 1), `MediaItem` (`src/types`).
- Produces:
  - `class ImageCompressError extends Error`
  - `const MAX_IMAGE_BYTES = 20 * 1024 * 1024`
  - `interface CompressedImage { dataUrl: string; mimeType: string; size: number }`
  - `computeTargetDimensions(width: number, height: number, maxWidth: number): { width: number; height: number }` (pur : ne grossit jamais si `width <= maxWidth`)
  - `compressImageFile(file: Blob, options?: { maxWidth?: number; quality?: number }): Promise<CompressedImage>` — défauts `maxWidth = 1600`, `quality = 0.8` ; SVG (`image/svg+xml`) encodé sans rasterisation ; WebP avec repli `image/jpeg` (qualité `0.85`) si `toDataURL('image/webp', quality)` ne commence pas par `'data:image/webp'` ; rejette non-image (`"Format d'image non pris en charge."`) et `> 20 Mo` (`"Image trop volumineuse (max 20 Mo)."`).
  - `saveCompressedImage(file: Blob): Promise<MediaItem>` (`src/db/media.ts`)
  - `deleteOrphanMediaInTx(candidateIds: Iterable<string>): Promise<void>` (`src/db/media.ts` — à appeler dans une transaction incluant `cards, studySheets, media` : collecte tous les `mediaId` encore référencés dans `db.cards` et `db.studySheets` puis `bulkDelete` les candidats non référencés).
  - `useMediaMap(ids: readonly string[]): Map<string, MediaItem>` (`src/hooks/useMediaMap.ts` — stable si `ids` est vide, lit `db.media.bulkGet(uniqueIds)` via `useLiveQuery`).

- [ ] **Step 1: Écrire les tests en échec**

```ts
// src/engine/imageCompress.test.ts
test('computeTargetDimensions réduit au ratio sans jamais agrandir', () => {
  expect(computeTargetDimensions(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
  expect(computeTargetDimensions(800, 600, 1600)).toEqual({ width: 800, height: 600 });
});
test('rejette les fichiers non-image et les fichiers > 20 Mo', async () => {
  await expect(compressImageFile(new Blob(['txt'], { type: 'text/plain' })))
    .rejects.toThrow("Format d'image non pris en charge.");
  const big = { size: MAX_IMAGE_BYTES + 1, type: 'image/png' } as Blob;
  await expect(compressImageFile(big)).rejects.toThrow('Image trop volumineuse (max 20 Mo).');
});
test('conserve image/svg+xml en data URL sans passer par canvas', async () => {
  const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], { type: 'image/svg+xml' });
  const res = await compressImageFile(svg);
  expect(res.mimeType).toBe('image/svg+xml');
  expect(res.dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
});
test('bascule en image/jpeg si canvas ne produit pas image/webp', async () => {
  // mock HTMLCanvasElement.prototype.getContext + toDataURL + Image onload -> renvoie data:image/png pour webp, data:image/jpeg pour jpeg
  // assert mimeType === 'image/jpeg'
});

// src/db/media.test.ts
test('saveCompressedImage stocke un MediaItem UUID dans db.media', async () => { /* SVG blob -> db.media.get(item.id) */ });
test('deleteOrphanMediaInTx supprime uniquement les médias non référencés par cards ou studySheets', async () => {
  // m1 orphelin, m2 sur card, m3 sur studySheet -> seul m1 supprimé
});
```

- [ ] **Step 2: Run** `npx vitest run src/engine/imageCompress.test.ts src/db/media.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/imageCompress.ts`, `src/db/media.ts`, `src/hooks/useMediaMap.ts`.**
  - Calcul de `size` exact à partir de la partie base64 du `dataUrl` (octets décodés), et `URL.revokeObjectURL` dans `finally` après chargement `Image`.

- [ ] **Step 4: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(media): local WebP/JPEG image compression, media helpers and useMediaMap"`

---

### Task 3: Validation des cartes + dépôt Dexie transactionnel (`src/db/cards.ts`)

**Files:**
- Create: `src/engine/cardValidation.ts`, `src/db/cards.ts`
- Test: `src/engine/cardValidation.test.ts`, `src/db/cards.test.ts`

**Interfaces:**
- Consumes: `db`, `newId`, `nowIso`, `DEFAULT_SETTINGS`, `deleteOrphanMediaInTx` (Task 2), `buildNodeIndex`, `getAncestors`, `countClozeBlanks` (Task 1).
- Produces:
  - `CARD_TYPE_LABEL: Record<CardType, string>` (`Flashcard`, `Texte à trous`, `QCM`, `QCS`, `Occlusion d'image`, `Résolution guidée`)
  - `class CardError extends Error`
  - `normalizeCardTags(tags: string[]): string[]` — `trim()`, rejette `Points faibles` ou `sangsue` (insensible à la casse) avec `CardError('Le tag « Points faibles » est géré automatiquement par Reviso.')`, dédoublonne insensiblement à la casse.
  - `getCardMediaIds(card: Partial<Card>): string[]`
  - `type CardPayload = Omit<Card, 'id' | 'createdAt' | 'updatedAt' | 'sourceDeckId' | 'isOfficial' | 'locallyModified'>`
  - `validateAndNormalizeCardPayload(draft: CardPayload): CardPayload` — applique le tableau de validation de design §5.4 et retire les champs spécifiques aux autres `CardType` (conserve `front` facultatif sur `occlusion`, `frontMediaIds` sur `flashcard`/`qcm`/`qcs`/`guided`, `backMediaIds` sur `flashcard`/`guided`).
  - `type CreateCardInput = Omit<Card, 'id' | 'createdAt' | 'updatedAt' | 'seenInClass'> & { seenInClass?: boolean; newMedia?: MediaItem[] }`
  - `type UpdateCardInput = Partial<Omit<Card, 'id' | 'createdAt' | 'updatedAt'>> & { newMedia?: MediaItem[] }`
  - `createCard(input: CreateCardInput): Promise<Card>` — transaction `rw` sur `hierarchyNodes, cards, media, appSettings` ; valide `chapterId` (`type === 'chapter'`) et `subchapterId` éventuel (`type === 'subchapter' && parentId === chapterId`) ; insère `newMedia` éventuels ; incrémente `appSettings.cardsCreatedSinceBackup`.
  - `updateCard(id: string, patch: UpdateCardInput): Promise<Card>` — transaction `rw` sur `hierarchyNodes, cards, studySheets, questions, media` ; si `chapterId` change, résout l'ancêtre `subjectId` et met à jour les `questions` où `cardId === id` (`{ chapterId, subjectId }`) ; met `locallyModified: true` si `existing.isOfficial || existing.sourceDeckId` ; supprime les médias devenus orphelins (des anciens médias de la carte non référencés ailleurs).
  - `setCardSeenInClass(id: string, seenInClass: boolean): Promise<void>` — ne modifie pas `locallyModified`.
  - `deleteCard(id: string): Promise<void>` — transaction `rw` sur `cards, cardProgress, studySheets, questions, media` ; supprime carte + `cardProgress` + `questions` liées par `cardId` + médias devenus orphelins.

- [ ] **Step 1: Écrire les tests en échec**

```ts
// src/engine/cardValidation.test.ts
test('valide les 6 formats et rejette les cas invalides', () => {
  // flashcard vide -> erreur ; flashcard image-only -> OK
  // cloze sans {{...}} -> erreur ; cloze avec {{acide}} -> OK
  // qcm 1 seule option ou 0 correcte -> erreur
  // qcs 2 correctes -> erreur ; qcs 1 correcte -> OK
  // occlusion sans image ou 0 rect -> erreur ; occlusion avec front optionnel -> OK
  // guided 0 étape -> erreur ; guided 1 étape sans back -> OK
});
test('normalizeCardTags dédoublonne et refuse Points faibles et sangsue', () => {
  expect(normalizeCardTags([' Annale 2025 ', 'annale 2025', 'Mécanisme', ''])).toEqual(['Annale 2025', 'Mécanisme']);
  expect(() => normalizeCardTags(['Points faibles'])).toThrow(CardError);
  expect(() => normalizeCardTags(['sangsue'])).toThrow(CardError);
});
test('stripUnusedCardFields retire les champs d\'un ancien format', () => {
  // passer d'occlusion à flashcard supprime occlusionImageId, occlusionRects, occlusionMode
});

// src/db/cards.test.ts
test('createCard vérifie la hiérarchie, stocke newMedia et incrémente cardsCreatedSinceBackup', async () => { /* ... */ });
test('createCard refuse un subchapterId appartenant à un autre chapitre', async () => { /* CardError */ });
test('updateCard déplace une carte et resynchronise questions.chapterId et subjectId', async () => {
  // question liée à cardId sous subj1/ch1 -> déplacer carte vers subj2/ch2 -> question a { subjectId: subj2.id, chapterId: ch2.id }
});
test('updateCard changeant de format nettoie les médias orphelins mais garde les médias partagés (autre carte / studySheet)', async () => { /* ... */ });
test('updateCard pose locallyModified=true sur une carte officielle, pas setCardSeenInClass', async () => { /* ... */ });
test('deleteCard supprime cardProgress, questions(cardId) et médias orphelins', async () => { /* ... */ });
```

- [ ] **Step 2: Run** `npx vitest run src/engine/cardValidation.test.ts src/db/cards.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter `src/engine/cardValidation.ts` et `src/db/cards.ts`.**
  - Dans `createCard`/`updateCard` : ne jamais écrire de `newMedia` qui ne seraient pas référencés par la carte normalisée (filtre sur `getCardMediaIds(normalized)`).

- [ ] **Step 4: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(db): card validation and transactional card repository"`

---

### Task 4: Durcissement de `Modal` + rendus interactifs des 6 formats (`CardViewer`)

**Files:**
- Modify: `src/components/common/Modal.tsx`
- Create: `src/components/cards/CardMediaGallery.tsx`, `FlashcardView.tsx`, `ClozeView.tsx`, `QcmView.tsx`, `OcclusionView.tsx`, `GuidedView.tsx`, `CardViewer.tsx`
- Test: `src/components/common/Modal.test.tsx`, `src/components/cards/CardViewer.test.tsx`

**Interfaces:**
- Consumes: `Card`, `MediaItem` (`src/types`), `MathText` (Task 1), `parseClozeSegments` (Task 1), `CARD_TYPE_LABEL` (Task 3).
- Produces:
  - `ModalProps` étendu avec `size?: 'md' | 'lg' | 'xl'` (défaut `'md'` → `max-w-md` ; `'lg'` → `max-w-2xl` ; `'xl'` → `max-w-5xl`) et `closeDisabled?: boolean` (défaut `false` ; bloque `Escape`, clic fond et désactive le bouton `Fermer`).
  - `<CardViewer card={Card} mediaMap={Map<string, MediaItem>} revealed?: boolean onRevealChange?: (next: boolean) => void hintVisible?: boolean onHintVisibleChange?: (next: boolean) => void hideHint?: boolean onQcmSubmit?: (selectedOptionIds: string[]) => void />`
  - Chaque vue (`FlashcardView`, `ClozeView`, `QcmView`, `OcclusionView`, `GuidedView`) est exportée individuellement et utilise `MathText` + `CardMediaGallery`.

- [ ] **Step 1: Écrire les tests en échec**

```tsx
// src/components/common/Modal.test.tsx
test('ne ferme pas au clic fond si pointerdown a commencé à l\'intérieur du dialogue', () => {
  // fireEvent.pointerDown sur l'intérieur puis fireEvent.click sur le backdrop -> onClose non appelé
  // fireEvent.pointerDown sur le backdrop puis fireEvent.click sur le backdrop -> onClose appelé
});
test('piège le focus clavier Tab / Shift+Tab à l\'intérieur du dialogue', async () => { /* ... */ });
test('closeDisabled bloque Échap, le bouton Fermer et le clic fond', async () => { /* ... */ });

// src/components/cards/CardViewer.test.tsx
// Utiliser buildDemoDataset(new Date('2026-12-21T12:00:00Z')) pour tester directement sur les vraies cartes c1..c6 + guided !
test('Flashcard : affiche recto, révèle verso et explication, bascule l\'Indice 💡', async () => { /* ... */ });
test('Cloze : masque {{pKa}} dans une formule mathématique (carte démo c2), révèle au clic ou Tout révéler', async () => {
  // avant clic : texte 'pKa' non révélé dans la zone réponse ; clic bouton trou ou « Tout révéler » -> KaTeX contient pKa + explication visible
});
test('QCM multi-sélection : coche plusieurs options, Valider affiche les corrections par proposition', async () => { /* ... */ });
test('QCS choix unique : cocher B décoche A, Valider affiche la correction', async () => { /* ... */ });
test('Occlusion one_by_one : affiche la consigne front (c5), révèle les caches un à un avec leur légende', async () => { /* ... */ });
test('Occlusion all_at_once : révèle tous les caches d\'un coup', async () => { /* ... */ });
test('Résolution guidée : débloque les étapes dans l\'ordre via « Révéler l\'étape suivante » puis la solution finale', async () => { /* ... */ });
test('hideHint masque le bouton Indice 💡 même si card.hint est présent', () => { /* ... */ });
```

- [ ] **Step 2: Run** `npx vitest run src/components/common/Modal.test.tsx src/components/cards/CardViewer.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Durcir `Modal.tsx`** (sans casser les tests existants de Phase 1 : `size = 'md'` par défaut, `backdropPointerDownRef` pour vérifier `event.target === event.currentTarget` sur `onPointerDown` ET `onClick`, gestion `Tab`/`Shift+Tab` sur les éléments focusables visibles du dialogue, `closeDisabled` bloquant fermeture).

- [ ] **Step 4: Implémenter `CardMediaGallery`, les 5 vues spécialisées et `CardViewer`.**
  - Pour `ClozeView` : dans un bloc `math-with-cloze`, remplacer chaque trou masqué par `\\boxed{\\text{?}}` (rendu avec `renderMath`) + bouton accessible (`aria-label="Révéler le trou N"`) permettant de cliquer pour révéler ; une fois révélé, remplacer par `\\color{#059669}{${answer}}` (ou rendu normal dans la formule).
  - Pour `OcclusionView` : image `w-full h-auto select-none block` dans un conteneur `relative inline-block w-full`, rectangles positionnés en `left: ${r.x}%`, `top: ${r.y}%`, `width: ${r.width}%`, `height: ${r.height}%`. En `one_by_one`, le premier cache non révélé est mis en avant ; clic sur un cache ou « Révéler le cache suivant » le dévoile ; « Tout révéler » dévoile tous les caches et appelle `onRevealChange(true)`.

- [ ] **Step 5: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(cards): interactive 6-format CardViewer and hardened Modal"`

---

### Task 5: Barre d'insertion scientifique + pièces jointes images + éditeur visuel d'Occlusion

**Files:**
- Create: `src/engine/mathToolbar.ts`, `src/components/editor/MathToolbar.tsx`, `ImageAttachmentBar.tsx`, `TagInput.tsx`, `QcmOptionsEditor.tsx`, `GuidedStepsEditor.tsx`, `OcclusionEditor.tsx`
- Test: `src/engine/mathToolbar.test.ts`, `src/components/editor/OcclusionEditor.test.tsx`

**Interfaces:**
- Consumes: `QcmOption`, `OcclusionRect`, `GuidedStep`, `MediaItem` (`src/types`), `compressImageFile` (Task 2), `newId` (Phase 1).
- Produces:
  - `type MathSnippet = { kind: 'macro'; template: string } | { kind: 'wrap'; before: string; after: string } | { kind: 'cloze' }` (`$0` dans `template` marque la position du curseur ou la sélection)
  - `interface MathToolbarItem { id: string; label: string; title: string; snippet: MathSnippet }`
  - `isCursorInsideMath(text: string, pos: number): boolean`
  - `insertSnippetAtCursor(text: string, selStart: number, selEnd: number, snippet: MathSnippet): { value: string; cursorStart: number; cursorEnd: number }` — auto-entoure les `macro` scientifiques (`\ce{}`, `\to`, `<=>`, `\frac{}{}`, `^{}`, `_{}`, `\alpha`, `\beta`, `\Delta`, `\mu`) de `$...$` si hors maths ; `wrap` entoure la sélection avec `before`/`after` (`$...$`, `$$...$$`) ; `cloze` entoure la sélection `{{selection}}` (ou `{{}}` curseur au centre).
  - `MATH_TOOLBAR_ITEMS: MathToolbarItem[]` (liste des boutons de la barre).
  - `interface DraftImage { media: MediaItem; isNew: boolean }`
  - `<MathToolbar onInsert={(snippet: MathSnippet) => void} showClozeButton?: boolean />`
  - `<ImageAttachmentBar images={DraftImage[]} onAddFiles={(files: File[]) => Promise<void>} onRemove={(mediaId: string) => void} error?: string | null />`
  - `<TagInput tags={string[]} suggestions={string[]} onChange={(next: string[]) => void} />` (refuse `Points faibles` et `sangsue` avec message d'erreur clair sous le champ)
  - `<QcmOptionsEditor mode={'qcm' | 'qcs'} options={QcmOption[]} onChange={(next: QcmOption[]) => void} onFocusField={(el, apply) => void} />`
  - `<GuidedStepsEditor steps={GuidedStep[]} onChange={(next: GuidedStep[]) => void} onFocusField={(el, apply) => void} />`
  - `<OcclusionEditor front={string} onFrontChange={(v: string) => void} image={MediaItem | null} onImageFile={(file: File) => Promise<void>} onRemoveImage={() => void} rects={OcclusionRect[]} onRectsChange={(next: OcclusionRect[]) => void} mode={'one_by_one' | 'all_at_once'} onModeChange={(m) => void} onFocusFront?: ... />`

- [ ] **Step 1: Écrire les tests en échec**

```ts
// src/engine/mathToolbar.test.ts
test('auto-entoure \\ce{} de $...$ hors maths et insère nu dans $...$', () => {
  const outside = insertSnippetAtCursor('Eau ', 4, 4, { kind: 'macro', template: '\\ce{$0}' });
  expect(outside.value).toBe('Eau $\\ce{}$');
  const inside = insertSnippetAtCursor('$\\text{pH} + $', 13, 13, { kind: 'macro', template: '\\ce{$0}' });
  expect(inside.value).toBe('$\\text{pH} + \\ce{}$');
});
test('cloze entoure la sélection avec {{...}}', () => {
  const res = insertSnippetAtCursor('Le pH est acide', 10, 15, { kind: 'cloze' });
  expect(res.value).toBe('Le pH est {{acide}}');
});

// src/components/editor/OcclusionEditor.test.tsx
test('dessiner un rectangle par pointeur crée une zone normalisée 0..100 % et permet d\'éditer sa légende et de la supprimer', async () => {
  // mock getBoundingClientRect() -> { left: 0, top: 0, width: 400, height: 200 }
  // pointerDown(40, 20) -> pointerMove(160, 80) -> pointerUp(160, 80) -> rect { x: 10, y: 10, width: 30, height: 30 }
  // éditer la légende + changer le mode one_by_one -> all_at_once + supprimer le rectangle
});
test('un clic accidentel (< 2 % x 2 %) ne crée pas de rectangle', () => { /* ... */ });
```

- [ ] **Step 2: Run** `npx vitest run src/engine/mathToolbar.test.ts src/components/editor/OcclusionEditor.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implémenter `mathToolbar.ts` et les 6 sous-composants d'éditeur.**
  - `OcclusionEditor` : supporte aussi `onPaste` d'image directement sur le conteneur ; poignée de redimensionnement bas-droite + glisser pour déplacer avec clamping `0..100 %` (`x >= 0`, `y >= 0`, `x + width <= 100`, `y + height <= 100`) ; `touch-none` sur la zone de dessin pour que le doigt ne scrolle pas pendant le tracé.

- [ ] **Step 4: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(editor): math toolbar, image attachments, QCM/guided and visual occlusion editors"`

---

### Task 6: Éditeur rapide `CardEditor` + `CardEditorModal` + onglet *Créer & Partager*

**Files:**
- Create: `src/components/editor/CardEditor.tsx`, `src/components/editor/CardEditorModal.tsx`
- Modify: `src/pages/CreateSharePage.tsx`
- Test: `src/components/editor/CardEditor.test.tsx`, `src/pages/CreateSharePage.test.tsx`

**Interfaces:**
- Consumes: `createCard`, `updateCard`, `CardError` (Task 3), `compressImageFile` (Task 2), `useMediaMap` (Task 2), `useNodeIndex` (Phase 1), `CardViewer` (Task 4), sous-composants Task 5, `Modal` (Task 4).
- Produces:
  - `<CardEditor mode={'create' | 'edit'} initialCard?: Card defaultChapterId?: string defaultSubchapterId?: string | null showSaveAndContinue?: boolean onSaved?: (card: Card) => void onCancel?: () => void />`
  - `<CardEditorModal open={boolean} mode={'create' | 'edit'} initialCard?: Card defaultChapterId?: string defaultSubchapterId?: string | null onSaved?: (card: Card) => void onClose={() => void} />`
  - `CreateSharePage` : 5 sous-onglets (`Éditeur rapide` actif par défaut ; `Import IA`, `Import CSV`, `Exporter`, `Bibliothèque` en placeholder sobre « Disponible en Phase 5 »).

- [ ] **Step 1: Écrire les tests en échec**

```tsx
// src/components/editor/CardEditor.test.tsx
test('crée une flashcard et Enregistrer + ajouter une autre conserve le chapitre et le format', async () => {
  // saisir recto + verso -> clic « Enregistrer et ajouter une autre » -> 1 carte en DB, champs vidés, chapitre & format inchangés, toast « Carte enregistrée »
});
test('changer de format conserve le brouillon en mémoire avant enregistrement', async () => {
  // saisir front en flashcard -> basculer vers qcm -> front conservé -> basculer vers flashcard -> back conservé
});
test('coller une image puis annuler n\'écrit rien dans db.media', async () => {
  // simuler collage SVG sur recto -> miniature affichée -> clic Annuler -> db.media.count() === 0
});
test('affiche un aperçu en direct via CardViewer', async () => {
  // saisir $\ce{H2O}$ -> .katex rendu dans la zone aperçu
});
test('affiche un message et un lien vers Programme si aucun chapitre n\'existe', async () => { /* ... */ });

// src/pages/CreateSharePage.test.tsx
test('affiche les 5 sous-onglets avec Éditeur rapide actif par défaut et placeholders Phase 5', async () => {
  renderApp('/creer');
  // vérifier onglets Éditeur rapide, Import IA, Import CSV, Exporter, Bibliothèque ; cliquer Import IA -> « Disponible en Phase 5 »
});
```

- [ ] **Step 2: Run** `npx vitest run src/components/editor/CardEditor.test.tsx src/pages/CreateSharePage.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implémenter `CardEditor`, `CardEditorModal` et `CreateSharePage`.**
  - Garder les nouvelles images collées/importées en mémoire (`DraftImage { media, isNew: true }`) ; construire un `previewMediaMap` fusionnant `useMediaMap(existingIds)` et les `DraftImage` pour que l'aperçu `CardViewer` les affiche instantanément, et les transmettre via `newMedia` uniquement lors de `createCard`/`updateCard`.
  - Dans `CardEditor` : lier `onPaste` sur les textareas recto/verso pour intercepter `clipboardData.items` image et les compresser via `compressImageFile`.
  - Dans `CardEditorModal` : `Modal` `size="xl"`, `closeDisabled={submitting}`, clé de montage propre par `initialCard?.id ?? 'new'`.

- [ ] **Step 4: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(editor): CardEditor, CardEditorModal and CreateSharePage quick editor"`

---

### Task 7: Cartes dans *Programme* (`CardListSection`, `CardPreviewModal`, `NodeScreen`)

**Files:**
- Create: `src/components/program/CardListSection.tsx`, `src/components/program/CardPreviewModal.tsx`
- Modify: `src/components/program/NodeScreen.tsx`, `src/components/program/NodeScreen.test.tsx`
- Test: `src/components/program/CardListSection.test.tsx`

**Interfaces:**
- Consumes: `db`, `setCardSeenInClass`, `deleteCard` (Task 3), `useMediaMap` (Task 2), `CardViewer` (Task 4), `CardEditorModal` (Task 6), `MathText` (Task 1), `Switch`, `ConfirmDialog`, `Modal`, `CARD_TYPE_LABEL`, `getNodeEffectiveState` (Phase 1).
- Produces:
  - `<CardPreviewModal card={Card | null} onClose={() => void} onEdit={(card: Card) => void} />`
  - `<CardListSection node={HierarchyNode} index={NodeIndex} />` — monté dans `NodeScreen` pour `node.type === 'chapter'` (cartes directes `chapterId === node.id && !subchapterId`, plus note discrète si des sous-chapitres contiennent des cartes) et `node.type === 'subchapter'` (`subchapterId === node.id`). Bouton `+ Carte` ouvrant `CardEditorModal` pré-rempli avec le chapitre/sous-chapitre courant.

- [ ] **Step 1: Écrire les tests en échec**

```tsx
// src/components/program/CardListSection.test.tsx
test('affiche les cartes de démo d\'un sous-chapitre et ouvre l\'aperçu interactif au clic', async () => {
  // loadDemoData() -> ouvrir SN1 / SN2 -> cartes c3, c4, c5 visibles -> clic sur c4 -> dialogue aperçu avec QCM interactif
});
test('interrupteur Vu en cours niveau 3 met en pause une carte sans toucher le chapitre ; parent en pause grise toutes les cartes', async () => {
  // basculer switch d'une carte -> card.seenInClass === false + badge « En pause »
  // couper le chapitre -> carte active affichée « En pause » tout en gardant card.seenInClass === true en DB
});
test('créer, modifier et supprimer une carte depuis un chapitre', async () => {
  // clic « + Carte » -> créer flashcard -> visible dans la liste -> Modifier -> changer verso -> Supprimer + Confirmer -> absente de la DB
});
test('un chapitre ayant des cartes dans ses sous-chapitres affiche leur décompte discret', async () => {
  // sur Mécanismes réactionnels (démo) : affiche « + N cartes dans les sous-chapitres »
});
```

- [ ] **Step 2: Mettre à jour le test existant dans `src/components/program/NodeScreen.test.tsx:277-288`** pour vérifier qu'un sous-chapitre n'affiche aucun bouton d'ajout d'enfant hiérarchique (`/^\+ (Année|Semestre|Matière|Chapitre|Sous-chapitre)$/`) tout en affichant `+ Carte`.

- [ ] **Step 3: Run** `npx vitest run src/components/program/CardListSection.test.tsx src/components/program/NodeScreen.test.tsx` — Expected: FAIL.

- [ ] **Step 4: Implémenter `CardPreviewModal`, `CardListSection` et intégrer dans `NodeScreen.tsx`.**
  - Extrait de carte dans la liste : `card.front` (Flashcard/QCM/QCS/Guided/Occlusion si présent), `card.clozeText` (Cloze, avec `{{...}}` remplacé par `[…]`), sinon `"Occlusion d'image (N caches)"`. Rendu avec `MathText` tronqué (`line-clamp-2`).
  - L'interrupteur « Vu en cours » sur chaque carte est désactivé visuellement/grisé « En pause » si le parent est en pause (`parentState.paused || parentState.pausedInherited`) ou archivé, tout en permettant de basculer `card.seenInClass` via `setCardSeenInClass` sans déclencher l'ouverture de l'aperçu (`stopPropagation()`).

- [ ] **Step 5: Run** `npx vitest run` puis `npm run build` et `npm run lint` — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat(program): card list, preview modal and level-3 seen-in-class in NodeScreen"`

---

### Task 8: Vérification finale de la Phase 2

**Files:**
- Aucun nouveau fichier (corrections éventuelles seulement).

- [ ] **Step 1: Tests, build et lint** — Run: `npx vitest run && npm run build && npm run lint` — Expected: tous les tests PASS (0 warning / 0 `act(...)` warning), build et lint propres.

- [ ] **Step 2: Garde-fous sécurité, terminologie et hors-ligne**
  - `grep -rni "sangsue" src index.html` → aucune occurrence dans le texte UI, les identifiants ni les commentaires (uniquement la liste de rejet des tags manuels et les tests négatifs).
  - `grep -rn "dangerouslySetInnerHTML" src` → uniquement sur le HTML issu de `renderMath` (`KaTeX`).
  - `grep -rnE "https?://" src index.html` → aucun CDN externe (uniquement `http://www.w3.org/2000/svg` dans le SVG de démo).
  - Vérifier dans `dist/sw.js` que les polices `KaTeX_*.woff2` sont bien listées dans le précache Workbox.

- [ ] **Step 3: Commit éventuel des corrections** — uniquement si des ajustements sont faits.

- [ ] **Step 4: Résumé** — Rédiger un court résumé de ce qui est prêt en Phase 2 avant de passer à la Phase 3.
