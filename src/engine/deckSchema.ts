import { z } from 'zod';
import { newId, nowIso } from '../lib/ids';
import type {
  AppSettings,
  Card,
  CardProgress,
  DailyActivity,
  HierarchyNode,
  InstalledDeck,
  MediaItem,
  Question,
  StudySession,
  StudySheet,
} from '../types';
import {
  CardError,
  validateAndNormalizeCardPayload,
  type CardPayload,
} from './cardValidation';

export interface NodePathSpec {
  year: string;
  semester: string;
  subject: string;
  chapter: string;
  subchapter?: string | null;
}

export type ExportedHierarchyNode = Omit<
  HierarchyNode,
  'manualMastery' | 'offAnkiTasks'
>;

export type ExportedCard = Omit<
  Card,
  'locallyModified' | 'isOfficial' | 'sourceDeckId'
>;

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
  hierarchyNodes: ExportedHierarchyNode[];
  cards: ExportedCard[];
  studySheets?: StudySheet[];
  media?: MediaItem[];
}

export interface NormalizedImportCard {
  id: string;
  payload: CardPayload;
  path?: NodePathSpec;
  sourceChapterId?: string;
  sourceSubchapterId?: string | null;
}

export interface NormalizedImportBundle {
  sourceKind: 'deck' | 'ai';
  meta?: RevisoDeckPackage['meta'];
  hierarchyNodes: ExportedHierarchyNode[];
  cards: NormalizedImportCard[];
  studySheets: Array<StudySheet & { path?: NodePathSpec }>;
  media: MediaItem[];
  warnings: string[];
}

export interface RevisoFullBackup {
  kind: 'reviso-backup';
  schemaVersion: 1;
  exportedAt: string;
  data: {
    hierarchyNodes: HierarchyNode[];
    cards: Card[];
    media: MediaItem[];
    cardProgress: CardProgress[];
    studySheets: StudySheet[];
    questions: Question[];
    studySessions: StudySession[];
    dailyActivity: DailyActivity[];
    installedDecks: InstalledDeck[];
    appSettings: AppSettings[];
  };
}

export interface DeckManifestEntry {
  id: string;
  title: string;
  description: string;
  subject?: string;
  version: string;
  cardCount: number;
  file: string;
  updatedAt?: string;
  tags?: string[];
}

export interface DeckManifest {
  schemaVersion: 1;
  updatedAt: string;
  decks: DeckManifestEntry[];
}

const RESERVED_IMPORT_TAGS = new Set(['points faibles', 'sangsue']);
const PENDING_CHAPTER_PLACEHOLDER = '__pending_chapter__';

/**
 * Nettoie les tags importés : trim, suppression des vides, dédoublonnage
 * insensible à la casse et retrait silencieux des tags réservés internes.
 */
export function sanitizeImportedTags(tags: string[]): {
  tags: string[];
  strippedReservedCount: number;
} {
  const seen = new Set<string>();
  const result: string[] = [];
  let strippedReservedCount = 0;

  for (const raw of tags) {
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (RESERVED_IMPORT_TAGS.has(key)) {
      strippedReservedCount += 1;
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return { tags: result, strippedReservedCount };
}

/**
 * Retire une clôture Markdown éventuelle (```` ```json ... ``` ```` ou ```` ``` ... ``` ````).
 */
export function stripMarkdownJsonFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = /^```(?:[a-zA-Z0-9_-]+)?[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/;
  const match = fenceMatch.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

export const mediaItemSchema: z.ZodType<MediaItem> = z.object({
  id: z.string().min(1),
  dataUrl: z.string().refine((v) => v.startsWith('data:image/'), {
    message: 'Le média doit utiliser une URL data:image/*.',
  }),
  mimeType: z.string().refine((v) => v.startsWith('image/'), {
    message: 'Le type MIME doit commencer par image/.',
  }),
  size: z.number().nonnegative().finite(),
});

const qcmGradingScaleSchema = z.object({
  zeroErrors: z.number().finite(),
  oneError: z.number().finite(),
  twoErrors: z.number().finite(),
  threeOrMore: z.number().finite(),
});

const nodeTypeSchema = z.enum([
  'year',
  'semester',
  'subject',
  'chapter',
  'subchapter',
]);

const exportedHierarchyNodeSchema: z.ZodType<ExportedHierarchyNode> = z.object({
  id: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  type: nodeTypeSchema,
  name: z.string().min(1),
  order: z.number().finite(),
  color: z.string().optional(),
  archived: z.boolean().optional(),
  examDate: z.string().optional(),
  seenInClass: z.boolean(),
  customGradingScale: qcmGradingScaleSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const fullHierarchyNodeSchema: z.ZodType<HierarchyNode> = z.object({
  id: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  type: nodeTypeSchema,
  name: z.string().min(1),
  order: z.number().finite(),
  color: z.string().optional(),
  archived: z.boolean().optional(),
  examDate: z.string().optional(),
  seenInClass: z.boolean(),
  manualMastery: z
    .union([
      z.literal(0),
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
    ])
    .nullable()
    .optional(),
  offAnkiTasks: z
    .object({
      courseRead: z.boolean(),
      tdDone: z.boolean(),
      paperAnnalesDone: z.boolean(),
      lastUpdated: z.string().optional(),
    })
    .optional(),
  customGradingScale: qcmGradingScaleSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const qcmOptionSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  isCorrect: z.boolean(),
  explanation: z.string().optional(),
});

const occlusionRectSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite(),
  height: z.number().finite(),
  label: z.string().optional(),
});

const guidedStepSchema = z.object({
  id: z.string().min(1),
  order: z.number().finite(),
  prompt: z.string(),
  solution: z.string(),
});

const cardTypeSchema = z.enum([
  'flashcard',
  'cloze',
  'qcm',
  'qcs',
  'occlusion',
  'guided',
]);

const exportedCardSchema: z.ZodType<ExportedCard> = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  subchapterId: z.string().min(1).nullable().optional(),
  type: cardTypeSchema,
  seenInClass: z.boolean(),
  tags: z.array(z.string()),
  hint: z.string().optional(),
  explanation: z.string().optional(),
  front: z.string().optional(),
  back: z.string().optional(),
  frontMediaIds: z.array(z.string()).optional(),
  backMediaIds: z.array(z.string()).optional(),
  clozeText: z.string().optional(),
  options: z.array(qcmOptionSchema).optional(),
  occlusionImageId: z.string().optional(),
  occlusionRects: z.array(occlusionRectSchema).optional(),
  occlusionMode: z.enum(['one_by_one', 'all_at_once']).optional(),
  guidedSteps: z.array(guidedStepSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const fullCardSchema: z.ZodType<Card> = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  subchapterId: z.string().min(1).nullable().optional(),
  type: cardTypeSchema,
  seenInClass: z.boolean(),
  tags: z.array(z.string()),
  hint: z.string().optional(),
  explanation: z.string().optional(),
  front: z.string().optional(),
  back: z.string().optional(),
  frontMediaIds: z.array(z.string()).optional(),
  backMediaIds: z.array(z.string()).optional(),
  clozeText: z.string().optional(),
  options: z.array(qcmOptionSchema).optional(),
  occlusionImageId: z.string().optional(),
  occlusionRects: z.array(occlusionRectSchema).optional(),
  occlusionMode: z.enum(['one_by_one', 'all_at_once']).optional(),
  guidedSteps: z.array(guidedStepSchema).optional(),
  sourceDeckId: z.string().optional(),
  isOfficial: z.boolean().optional(),
  locallyModified: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const studySheetSchema: z.ZodType<StudySheet> = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  subchapterId: z.string().min(1).nullable().optional(),
  title: z.string().min(1),
  contentMarkdown: z.string(),
  mediaIds: z.array(z.string()),
  updatedAt: z.string(),
});

export const revisoDeckPackageSchema: z.ZodType<RevisoDeckPackage> = z.object({
  kind: z.literal('reviso-deck'),
  schemaVersion: z.literal(1),
  exportedAt: z.string().min(1),
  meta: z
    .object({
      deckId: z.string().optional(),
      title: z.string().optional(),
      description: z.string().optional(),
      version: z.string().optional(),
      isOfficial: z.boolean().optional(),
    })
    .optional(),
  hierarchyNodes: z.array(exportedHierarchyNodeSchema),
  cards: z.array(exportedCardSchema),
  studySheets: z.array(studySheetSchema).optional(),
  media: z.array(mediaItemSchema).optional(),
});

const cardProgressSchema: z.ZodType<CardProgress> = z.object({
  cardId: z.string().min(1),
  due: z.string().min(1),
  stability: z.number().finite(),
  difficulty: z.number().finite(),
  elapsed_days: z.number().finite(),
  scheduled_days: z.number().finite(),
  learning_steps: z.number().finite().optional(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  state: z.number().int().nonnegative(),
  last_review: z.string().optional(),
  firstReviewedAt: z.string().optional(),
  isWeakPoint: z.boolean(),
  totalAttempts: z.number().int().nonnegative(),
  correctAttempts: z.number().int().nonnegative(),
});

const questionSchema: z.ZodType<Question> = z.object({
  id: z.string().min(1),
  subjectId: z.string().min(1),
  chapterId: z.string().optional(),
  cardId: z.string().optional(),
  text: z.string().min(1),
  answer: z.string().optional(),
  resolved: z.boolean(),
  createdAt: z.string(),
  resolvedAt: z.string().optional(),
});

const studySessionSchema: z.ZodType<StudySession> = z.object({
  id: z.string().min(1),
  subjectId: z.string().optional(),
  mode: z.enum(['stopwatch', 'pomodoro', 'review']),
  durationSeconds: z.number().nonnegative().finite(),
  cardsReviewed: z.number().int().nonnegative().optional(),
  startedAt: z.string(),
  endedAt: z.string(),
});

const dailyActivitySchema: z.ZodType<DailyActivity> = z.object({
  date: z.string().min(1),
  cardsReviewed: z.number().int().nonnegative(),
  studySeconds: z.number().nonnegative().finite(),
});

const installedDeckSchema: z.ZodType<InstalledDeck> = z.object({
  deckId: z.string().min(1),
  version: z.string().min(1),
  installedAt: z.string(),
});

const appSettingsSchema: z.ZodType<AppSettings> = z.object({
  id: z.literal('settings'),
  theme: z.enum(['light', 'dark', 'system']),
  fsrsRetention: z.number().finite(),
  dailyNewCardLimit: z.number().int().nonnegative(),
  subjectNewCardLimits: z.record(z.string(), z.number().int().nonnegative()),
  overdueSmoothingThreshold: z.number().int().nonnegative().optional(),
  defaultQcmGradingScale: qcmGradingScaleSchema,
  lastBackupDate: z.string().nullable(),
  cardsCreatedSinceBackup: z.number().int().nonnegative(),
  demoRootIds: z.array(z.string()),
});

export const revisoFullBackupSchema: z.ZodType<RevisoFullBackup> = z.object({
  kind: z.literal('reviso-backup'),
  schemaVersion: z.literal(1),
  exportedAt: z.string().min(1),
  data: z.object({
    hierarchyNodes: z.array(fullHierarchyNodeSchema),
    cards: z.array(fullCardSchema),
    media: z.array(mediaItemSchema),
    cardProgress: z.array(cardProgressSchema),
    studySheets: z.array(studySheetSchema),
    questions: z.array(questionSchema),
    studySessions: z.array(studySessionSchema),
    dailyActivity: z.array(dailyActivitySchema),
    installedDecks: z.array(installedDeckSchema),
    appSettings: z.array(appSettingsSchema),
  }),
});

const deckManifestEntrySchema: z.ZodType<DeckManifestEntry> = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  subject: z.string().optional(),
  version: z.string().min(1),
  cardCount: z.number().int().nonnegative(),
  file: z.string().min(1),
  updatedAt: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const deckManifestSchema: z.ZodType<DeckManifest> = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string().min(1),
  decks: z.array(deckManifestEntrySchema),
});

const nodePathSpecSchema = z.object({
  year: z.string().trim().min(1),
  semester: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  chapter: z.string().trim().min(1),
  subchapter: z.string().trim().nullable().optional(),
});

const aiQcmOptionSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  isCorrect: z.boolean(),
  explanation: z.string().optional(),
});

const aiGuidedStepSchema = z.object({
  id: z.string().optional(),
  order: z.number().finite().optional(),
  prompt: z.string(),
  solution: z.string(),
});

const aiCardSchema = z.object({
  id: z.string().optional(),
  path: nodePathSpecSchema.optional(),
  type: cardTypeSchema,
  seenInClass: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  hint: z.string().optional(),
  explanation: z.string().optional(),
  front: z.string().optional(),
  back: z.string().optional(),
  frontMediaIds: z.array(z.string()).optional(),
  backMediaIds: z.array(z.string()).optional(),
  clozeText: z.string().optional(),
  options: z.array(aiQcmOptionSchema).optional(),
  occlusionImageId: z.string().optional(),
  occlusionRects: z.array(occlusionRectSchema).optional(),
  occlusionMode: z.enum(['one_by_one', 'all_at_once']).optional(),
  guidedSteps: z.array(aiGuidedStepSchema).optional(),
});

const aiStudySheetSchema = z.object({
  id: z.string().optional(),
  path: nodePathSpecSchema.optional(),
  title: z.string().trim().min(1),
  contentMarkdown: z.string(),
  mediaIds: z.array(z.string()).optional(),
  updatedAt: z.string().optional(),
});

const aiImportArraySchema = z.array(aiCardSchema);

const aiImportObjectSchema = z.object({
  path: nodePathSpecSchema.optional(),
  cards: z.array(aiCardSchema),
  studySheets: z.array(aiStudySheetSchema).optional(),
});

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 15).map((issue) => {
    const path =
      issue.path.length > 0 ? `${issue.path.map(String).join('.')} : ` : '';
    return `${path}${issue.message}`;
  });
}

function normalizePathSpec(
  spec: z.infer<typeof nodePathSpecSchema> | undefined,
): NodePathSpec | undefined {
  if (!spec) return undefined;
  const sub =
    typeof spec.subchapter === 'string' ? spec.subchapter.trim() : null;
  return {
    year: spec.year.trim(),
    semester: spec.semester.trim(),
    subject: spec.subject.trim(),
    chapter: spec.chapter.trim(),
    subchapter: sub && sub.length > 0 ? sub : null,
  };
}

function appendReservedTagWarning(
  warnings: string[],
  strippedCount: number,
): void {
  if (strippedCount > 0) {
    warnings.push(
      `${strippedCount} tag(s) réservé(s) (« Points faibles ») retiré(s) automatiquement à l'import.`,
    );
  }
}

function parseDeckPackage(parsed: unknown):
  | { ok: true; bundle: NormalizedImportBundle }
  | { ok: false; errors: string[] } {
  const result = revisoDeckPackageSchema.safeParse(parsed);
  if (!result.success) {
    return { ok: false, errors: formatZodIssues(result.error) };
  }

  const pkg = result.data;
  const warnings: string[] = [];
  let strippedReservedTotal = 0;
  const errors: string[] = [];
  const normalizedCards: NormalizedImportCard[] = [];

  for (let i = 0; i < pkg.cards.length; i += 1) {
    const card = pkg.cards[i];
    const { tags, strippedReservedCount } = sanitizeImportedTags(card.tags);
    strippedReservedTotal += strippedReservedCount;

    try {
      const payload = validateAndNormalizeCardPayload({
        chapterId: card.chapterId,
        subchapterId: card.subchapterId ?? null,
        type: card.type,
        seenInClass: card.seenInClass,
        tags,
        hint: card.hint,
        explanation: card.explanation,
        front: card.front,
        back: card.back,
        frontMediaIds: card.frontMediaIds,
        backMediaIds: card.backMediaIds,
        clozeText: card.clozeText,
        options: card.options,
        occlusionImageId: card.occlusionImageId,
        occlusionRects: card.occlusionRects,
        occlusionMode: card.occlusionMode,
        guidedSteps: card.guidedSteps,
      });

      normalizedCards.push({
        id: card.id,
        payload,
        sourceChapterId: card.chapterId,
        sourceSubchapterId: card.subchapterId ?? null,
      });
    } catch (err) {
      const reason =
        err instanceof CardError ? err.message : 'Carte invalide.';
      errors.push(`Carte #${i + 1} (${card.type}) : ${reason}`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  appendReservedTagWarning(warnings, strippedReservedTotal);

  return {
    ok: true,
    bundle: {
      sourceKind: 'deck',
      meta: pkg.meta,
      hierarchyNodes: pkg.hierarchyNodes,
      cards: normalizedCards,
      studySheets: pkg.studySheets ?? [],
      media: pkg.media ?? [],
      warnings,
    },
  };
}

/**
 * Valide et normalise directement un paquet `RevisoDeckPackage` déjà typé
 * en `NormalizedImportBundle`, sans sérialisation JSON intermédiaire.
 */
export function normalizeDeckPackage(
  pkg: RevisoDeckPackage,
): { ok: true; bundle: NormalizedImportBundle } | { ok: false; errors: string[] } {
  return parseDeckPackage(pkg);
}

function parseAiImport(parsed: unknown):
  | { ok: true; bundle: NormalizedImportBundle }
  | { ok: false; errors: string[] } {
  let rootPath: NodePathSpec | undefined;
  let rawCards: Array<z.infer<typeof aiCardSchema>>;
  let rawSheets: Array<z.infer<typeof aiStudySheetSchema>>;

  if (Array.isArray(parsed)) {
    const result = aiImportArraySchema.safeParse(parsed);
    if (!result.success) {
      return { ok: false, errors: formatZodIssues(result.error) };
    }
    rawCards = result.data;
    rawSheets = [];
  } else {
    const result = aiImportObjectSchema.safeParse(parsed);
    if (!result.success) {
      return { ok: false, errors: formatZodIssues(result.error) };
    }
    rootPath = normalizePathSpec(result.data.path);
    rawCards = result.data.cards;
    rawSheets = result.data.studySheets ?? [];
  }

  if (rawCards.length === 0 && rawSheets.length === 0) {
    return {
      ok: false,
      errors: ['Aucune carte ni fiche de synthèse trouvée dans ce JSON.'],
    };
  }

  const warnings: string[] = [];
  let strippedReservedTotal = 0;
  const errors: string[] = [];
  const normalizedCards: NormalizedImportCard[] = [];

  for (let i = 0; i < rawCards.length; i += 1) {
    const rawCard = rawCards[i];
    const { tags, strippedReservedCount } = sanitizeImportedTags(
      rawCard.tags ?? [],
    );
    strippedReservedTotal += strippedReservedCount;

    const normalizedOptions = rawCard.options?.map((opt, optIdx) => ({
      id:
        opt.id && opt.id.trim().length > 0
          ? opt.id.trim()
          : optIdx < 26
            ? String.fromCharCode(65 + optIdx)
            : String(optIdx + 1),
      text: opt.text,
      isCorrect: opt.isCorrect,
      ...(opt.explanation !== undefined
        ? { explanation: opt.explanation }
        : {}),
    }));

    const normalizedSteps = rawCard.guidedSteps?.map((step, stepIdx) => ({
      id: step.id && step.id.trim().length > 0 ? step.id.trim() : newId(),
      order: step.order ?? stepIdx + 1,
      prompt: step.prompt,
      solution: step.solution,
    }));

    try {
      // PF-1 : passer un chapterId temporaire puis le remettre à '' sur la carte IA normalisée
      const payload = validateAndNormalizeCardPayload({
        chapterId: PENDING_CHAPTER_PLACEHOLDER,
        subchapterId: null,
        type: rawCard.type,
        seenInClass: rawCard.seenInClass ?? true,
        tags,
        hint: rawCard.hint,
        explanation: rawCard.explanation,
        front: rawCard.front,
        back: rawCard.back,
        frontMediaIds: rawCard.frontMediaIds,
        backMediaIds: rawCard.backMediaIds,
        clozeText: rawCard.clozeText,
        options: normalizedOptions,
        occlusionImageId: rawCard.occlusionImageId,
        occlusionRects: rawCard.occlusionRects,
        occlusionMode: rawCard.occlusionMode,
        guidedSteps: normalizedSteps,
      });
      payload.chapterId = '';

      const effectivePath = normalizePathSpec(rawCard.path) ?? rootPath;
      normalizedCards.push({
        id:
          rawCard.id && rawCard.id.trim().length > 0
            ? rawCard.id.trim()
            : newId(),
        payload,
        ...(effectivePath ? { path: effectivePath } : {}),
        sourceChapterId: undefined,
      });
    } catch (err) {
      const reason =
        err instanceof CardError ? err.message : 'Carte invalide.';
      errors.push(`Carte #${i + 1} (${rawCard.type}) : ${reason}`);
    }
  }

  const normalizedSheets: Array<StudySheet & { path?: NodePathSpec }> = [];
  for (let i = 0; i < rawSheets.length; i += 1) {
    const rawSheet = rawSheets[i];
    const mediaIds = rawSheet.mediaIds ?? [];
    if (rawSheet.contentMarkdown.trim().length === 0 && mediaIds.length === 0) {
      errors.push(
        `Fiche #${i + 1} (${rawSheet.title}) : la fiche doit contenir du texte ou au moins une image.`,
      );
      continue;
    }
    const effectivePath = normalizePathSpec(rawSheet.path) ?? rootPath;
    normalizedSheets.push({
      id:
        rawSheet.id && rawSheet.id.trim().length > 0
          ? rawSheet.id.trim()
          : newId(),
      chapterId: '',
      subchapterId: null,
      title: rawSheet.title,
      contentMarkdown: rawSheet.contentMarkdown,
      mediaIds,
      updatedAt: rawSheet.updatedAt ?? nowIso(),
      ...(effectivePath ? { path: effectivePath } : {}),
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  appendReservedTagWarning(warnings, strippedReservedTotal);

  return {
    ok: true,
    bundle: {
      sourceKind: 'ai',
      hierarchyNodes: [],
      cards: normalizedCards,
      studySheets: normalizedSheets,
      media: [],
      warnings,
    },
  };
}

/**
 * Parse un JSON d'import Reviso (paquet `.json` complet ou sortie IA simplifiée)
 * après retrait éventuel des blocs Markdown ```json ... ```.
 */
export function parseDeckOrAiJson(
  rawText: string,
): { ok: true; bundle: NormalizedImportBundle } | { ok: false; errors: string[] } {
  const cleaned = stripMarkdownJsonFence(rawText);
  if (cleaned.length === 0) {
    return { ok: false, errors: ['Veuillez coller ou charger un fichier JSON.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'syntaxe incorrecte';
    return { ok: false, errors: [`JSON invalide : ${detail}`] };
  }

  if (isPlainObject(parsed)) {
    if (parsed.kind === 'reviso-backup') {
      return {
        ok: false,
        errors: [
          "Ce fichier est une sauvegarde complète Reviso (.reviso-backup.json). Importez-le depuis Outils › Paramètres › Restaurer une sauvegarde.",
        ],
      };
    }
    if (parsed.kind === 'reviso-deck') {
      return parseDeckPackage(parsed);
    }
  }

  return parseAiImport(parsed);
}

/**
 * Compare deux numéros de version sémantique (ex. `v1.0`, `v1.10`, `2.0.0`).
 * Retourne `-1` si `a < b`, `0` si `a === b`, `1` si `a > b`.
 */
export function compareVersions(a: string, b: string): number {
  const normalize = (v: string): string[] => {
    const stripped = v.trim().replace(/^[vV]/, '');
    return stripped.length > 0 ? stripped.split('.') : ['0'];
  };

  const partsA = normalize(a);
  const partsB = normalize(b);
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i += 1) {
    const segA = partsA[i] ?? '0';
    const segB = partsB[i] ?? '0';

    if (/^\d+$/.test(segA) && /^\d+$/.test(segB)) {
      const numA = Number.parseInt(segA, 10);
      const numB = Number.parseInt(segB, 10);
      if (numA !== numB) {
        return numA < numB ? -1 : 1;
      }
    } else if (segA !== segB) {
      return segA < segB ? -1 : 1;
    }
  }

  return 0;
}

/**
 * Génère le prompt IA Reviso prêt à copier pour créer des cartes au format JSON.
 */
export function generateAiPrompt(options?: {
  targetPathLabel?: string;
}): string {
  const targetLine = options?.targetPathLabel?.trim()
    ? `Arborescence cible sélectionnée dans Reviso : ${options.targetPathLabel.trim()}\n`
    : '';

  return `Tu es un assistant pédagogique expert en sciences et médecine. Génère un paquet de révision au format JSON strict pour l'application Reviso.
${targetLine}
Contraintes de sortie IMPÉRATIVES :
1. Réponds UNIQUEMENT avec un bloc JSON valide (sans commentaire ni texte hors du JSON).
2. Structure racine attendue :
{
  "path": {
    "year": "PASS",
    "semester": "S1",
    "subject": "Chimie organique",
    "chapter": "Nom du chapitre",
    "subchapter": null
  },
  "cards": [ ... ]
}
(Tu peux omettre "path" si l'utilisateur importe directement dans le chapitre choisi.)

3. Formats autorisés pour le champ "type" (5 formats textuels uniquement) :
- "flashcard" : { "type": "flashcard", "front": "...", "back": "...", "hint": "...", "explanation": "...", "tags": ["..."] }
- "cloze" (texte à trous) : { "type": "cloze", "clozeText": "Le pH est {{acide}} sous 7.", "hint": "...", "explanation": "...", "tags": ["..."] } — au moins un trou {{...}} non vide.
- "qcm" (choix multiple, au moins 1 proposition vraie) : { "type": "qcm", "front": "...", "options": [{ "id": "A", "text": "...", "isCorrect": true, "explanation": "..." }, { "id": "B", "text": "...", "isCorrect": false }], "hint": "...", "explanation": "...", "tags": ["..."] }
- "qcs" (choix unique, EXACTEMENT 1 proposition avec "isCorrect": true) : même structure que "qcm", avec au moins 2 propositions dont une seule vraie.
- "guided" (résolution guidée étape par étape) : { "type": "guided", "front": "Énoncé...", "back": "Réponse finale...", "guidedSteps": [{ "order": 1, "prompt": "Étape 1...", "solution": "Calcul..." }], "hint": "...", "explanation": "...", "tags": ["..."] }

4. Syntaxe scientifique & mathématique :
- Formules en ligne avec $...$ et formules centrées avec $$...$$.
- Équations et formules chimiques avec \\ce{} à l'intérieur des délimiteurs math (ex. $\\ce{H2O + H+ <=> H3O+}$).

5. Règles sur les champs optionnels et tags :
- "hint" (indice) et "explanation" (correction globale / mnémotechnique) sont recommandés dès qu'ils apportent de la valeur.
- Utilise des tags pertinents (ex. "Annale 2025", "Mécanisme", "Formule").
- INTERDICTION ABSOLUE de générer le tag "Points faibles" (réservé automatiquement par Reviso).`;
}
