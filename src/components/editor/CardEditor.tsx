import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Eye, Pencil } from 'lucide-react';
import { db } from '../../db/database';
import { createCard, updateCard } from '../../db/cards';
import { CARD_TYPE_LABEL, CardError, getCardMediaIds } from '../../engine/cardValidation';
import {
  getAncestors,
  getChildren,
  getNodeEffectiveState,
} from '../../engine/hierarchy';
import {
  ImageCompressError,
  compressImageFile,
} from '../../engine/imageCompress';
import { insertSnippetAtCursor, type MathSnippet } from '../../engine/mathToolbar';
import { useMediaMap } from '../../hooks/useMediaMap';
import { useNodeIndex } from '../../hooks/useNodeIndex';
import { newId } from '../../lib/ids';
import type {
  Card,
  CardType,
  GuidedStep,
  HierarchyNode,
  MediaItem,
  OcclusionRect,
  QcmOption,
} from '../../types';
import { CardViewer } from '../cards/CardViewer';
import { Switch } from '../common/Switch';
import { GuidedStepsEditor } from './GuidedStepsEditor';
import { ImageAttachmentBar, type DraftImage } from './ImageAttachmentBar';
import { MathToolbar } from './MathToolbar';
import { OcclusionEditor } from './OcclusionEditor';
import { QcmOptionsEditor, type FocusFieldHandler } from './QcmOptionsEditor';
import { TagInput } from './TagInput';

const CARD_TYPES: CardType[] = [
  'flashcard',
  'cloze',
  'qcm',
  'qcs',
  'occlusion',
  'guided',
];

const EMPTY_MEDIA_IDS: string[] = [];

type DraftImageEntry =
  | { kind: 'existing'; id: string }
  | { kind: 'new'; media: MediaItem };

interface ChapterOption {
  node: HierarchyNode;
  archived: boolean;
}

interface ChapterGroup {
  key: string;
  label: string;
  sortKey: [number, number, string];
  chapters: ChapterOption[];
}

export interface CardEditorProps {
  mode: 'create' | 'edit';
  initialCard?: Card;
  defaultChapterId?: string;
  defaultSubchapterId?: string | null;
  showSaveAndContinue?: boolean;
  onSaved?: (card: Card) => void;
  onCancel?: () => void;
  inModal?: boolean;
  onSubmittingChange?: (submitting: boolean) => void;
}

function createEmptyOptions(): QcmOption[] {
  return ['A', 'B', 'C', 'D'].map((letter) => ({
    id: letter,
    text: '',
    isCorrect: false,
  }));
}

function createEmptySteps(): GuidedStep[] {
  return [{ id: newId(), order: 0, prompt: '', solution: '' }];
}

function getEntryId(entry: DraftImageEntry): string {
  return entry.kind === 'existing' ? entry.id : entry.media.id;
}

function toExistingEntries(ids?: string[]): DraftImageEntry[] {
  if (!ids || ids.length === 0) return [];
  return ids.map((id) => ({ kind: 'existing', id }));
}

function resolveDraftImages(
  entries: DraftImageEntry[],
  existingMediaMap: Map<string, MediaItem>,
): DraftImage[] {
  const result: DraftImage[] = [];
  for (const entry of entries) {
    if (entry.kind === 'new') {
      result.push({ media: entry.media, isNew: true });
    } else {
      const existing = existingMediaMap.get(entry.id);
      if (existing) {
        result.push({ media: existing, isNew: false });
      }
    }
  }
  return result;
}

function extractImagesFromClipboard(e: ClipboardEvent<HTMLElement>): File[] {
  const extracted: File[] = [];
  const items = e.clipboardData?.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          extracted.push(file);
        }
      }
    }
  }
  if (extracted.length > 0) {
    return extracted;
  }
  const files = e.clipboardData?.files;
  if (files) {
    for (const file of Array.from(files)) {
      if (file.type.startsWith('image/')) {
        extracted.push(file);
      }
    }
  }
  return extracted;
}

function buildInputClasses(extra = ''): string {
  return `w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700 ${extra}`;
}

export function CardEditor({
  mode,
  initialCard,
  defaultChapterId,
  defaultSubchapterId = null,
  showSaveAndContinue = false,
  onSaved,
  onCancel,
  inModal = false,
  onSubmittingChange,
}: CardEditorProps) {
  const index = useNodeIndex();

  const chapterSelectId = useId();
  const subchapterSelectId = useId();
  const frontId = useId();
  const backId = useId();
  const clozeId = useId();
  const hintId = useId();
  const explanationId = useId();

  const [chapterId, setChapterId] = useState<string>(
    initialCard?.chapterId ?? defaultChapterId ?? '',
  );
  const [subchapterId, setSubchapterId] = useState<string | null>(
    initialCard?.subchapterId ?? defaultSubchapterId ?? null,
  );
  const [type, setType] = useState<CardType>(initialCard?.type ?? 'flashcard');
  const [front, setFront] = useState(initialCard?.front ?? '');
  const [back, setBack] = useState(initialCard?.back ?? '');
  const [clozeText, setClozeText] = useState(initialCard?.clozeText ?? '');
  const [options, setOptions] = useState<QcmOption[]>(() =>
    initialCard?.options && initialCard.options.length > 0
      ? initialCard.options.map((opt) => ({ ...opt }))
      : createEmptyOptions(),
  );
  const [guidedSteps, setGuidedSteps] = useState<GuidedStep[]>(() =>
    initialCard?.guidedSteps && initialCard.guidedSteps.length > 0
      ? initialCard.guidedSteps.map((step) => ({ ...step }))
      : createEmptySteps(),
  );
  const [occlusionImage, setOcclusionImage] = useState<DraftImageEntry | null>(
    () =>
      initialCard?.occlusionImageId
        ? { kind: 'existing', id: initialCard.occlusionImageId }
        : null,
  );
  const [occlusionRects, setOcclusionRects] = useState<OcclusionRect[]>(() =>
    initialCard?.occlusionRects
      ? initialCard.occlusionRects.map((rect) => ({ ...rect }))
      : [],
  );
  const [occlusionMode, setOcclusionMode] = useState<'one_by_one' | 'all_at_once'>(
    initialCard?.occlusionMode ?? 'one_by_one',
  );
  const [frontImages, setFrontImages] = useState<DraftImageEntry[]>(() =>
    toExistingEntries(initialCard?.frontMediaIds),
  );
  const [backImages, setBackImages] = useState<DraftImageEntry[]>(() =>
    toExistingEntries(initialCard?.backMediaIds),
  );
  const [hint, setHint] = useState(initialCard?.hint ?? '');
  const [explanation, setExplanation] = useState(initialCard?.explanation ?? '');
  const [tags, setTags] = useState<string[]>(() =>
    initialCard?.tags ? [...initialCard.tags] : [],
  );
  const [seenInClass, setSeenInClass] = useState<boolean>(
    initialCard?.seenInClass ?? true,
  );

  const [draftSeq, setDraftSeq] = useState(0);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [frontImageError, setFrontImageError] = useState<string | null>(null);
  const [backImageError, setBackImageError] = useState<string | null>(null);
  const [occlusionImageError, setOcclusionImageError] = useState<string | null>(
    null,
  );

  const activeFieldRef = useRef<{
    el: HTMLInputElement | HTMLTextAreaElement;
    apply: (nextValue: string) => void;
  } | null>(null);
  const primaryFieldRef = useRef<{
    el: HTMLTextAreaElement | null;
    apply: (nextValue: string) => void;
  }>({ el: null, apply: () => {} });
  const draftSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isDraftActive = (startedSeq: number): boolean =>
    mountedRef.current && draftSeqRef.current === startedSeq;

  const existingMediaIds = useMemo(
    () => (initialCard ? getCardMediaIds(initialCard) : EMPTY_MEDIA_IDS),
    [initialCard],
  );
  const existingMediaMap = useMediaMap(existingMediaIds);

  const tagSuggestions = useLiveQuery(async () => {
    const cards = await db.cards.toArray();
    const seen = new Map<string, string>();
    for (const card of cards) {
      for (const rawTag of card.tags) {
        const trimmed = rawTag.trim();
        if (trimmed.length === 0) continue;
        const key = trimmed.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, trimmed);
        }
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'fr'));
  }, []);

  const initialChapterId = initialCard?.chapterId;
  const initialSubchapterId = initialCard?.subchapterId;

  const chapterGroups = useMemo<ChapterGroup[]>(() => {
    if (!index) return [];
    const groupsByKey = new Map<string, ChapterGroup>();
    const keptIds = new Set<string>();
    if (initialChapterId) keptIds.add(initialChapterId);
    if (defaultChapterId) keptIds.add(defaultChapterId);

    for (const node of index.byId.values()) {
      if (node.type !== 'chapter') continue;
      const eff = getNodeEffectiveState(index, node.id);
      const isArchived = eff.archived || eff.archivedInherited;
      if (isArchived && !keptIds.has(node.id)) continue;

      const ancestors = getAncestors(index, node.id);
      const semester = ancestors.find((a) => a.type === 'semester');
      const subject = ancestors.find((a) => a.type === 'subject');
      const key = subject?.id ?? semester?.id ?? '__other__';
      const label =
        semester && subject
          ? `${semester.name} › ${subject.name}`
          : subject
            ? subject.name
            : semester
              ? semester.name
              : 'Autres chapitres';

      let group = groupsByKey.get(key);
      if (!group) {
        group = {
          key,
          label,
          sortKey: [
            semester?.order ?? Number.MAX_SAFE_INTEGER,
            subject?.order ?? Number.MAX_SAFE_INTEGER,
            label,
          ],
          chapters: [],
        };
        groupsByKey.set(key, group);
      }
      group.chapters.push({ node, archived: isArchived });
    }

    const groups = [...groupsByKey.values()].sort((a, b) => {
      if (a.sortKey[0] !== b.sortKey[0]) return a.sortKey[0] - b.sortKey[0];
      if (a.sortKey[1] !== b.sortKey[1]) return a.sortKey[1] - b.sortKey[1];
      return a.sortKey[2].localeCompare(b.sortKey[2], 'fr');
    });

    for (const group of groups) {
      group.chapters.sort((a, b) => a.node.order - b.node.order);
    }

    return groups;
  }, [index, initialChapterId, defaultChapterId]);

  const firstChapterId = chapterGroups[0]?.chapters[0]?.node.id ?? '';
  const selectedChapterId = useMemo(() => {
    if (chapterId.length > 0) {
      for (const group of chapterGroups) {
        if (group.chapters.some((c) => c.node.id === chapterId)) {
          return chapterId;
        }
      }
    }
    return mode === 'create' ? firstChapterId : chapterId;
  }, [chapterGroups, chapterId, firstChapterId, mode]);

  const subchapterOptions = useMemo(() => {
    if (!index || !selectedChapterId) return [];
    const keptSubIds = new Set<string>();
    if (initialSubchapterId) keptSubIds.add(initialSubchapterId);
    if (defaultSubchapterId) keptSubIds.add(defaultSubchapterId);

    return getChildren(index, selectedChapterId)
      .filter((child) => child.type === 'subchapter')
      .map((child) => {
        const eff = getNodeEffectiveState(index, child.id);
        return { node: child, archived: eff.archived || eff.archivedInherited };
      })
      .filter((item) => !item.archived || keptSubIds.has(item.node.id));
  }, [index, selectedChapterId, initialSubchapterId, defaultSubchapterId]);

  const selectedSubchapterId = useMemo(() => {
    if (!subchapterId) return null;
    return subchapterOptions.some((opt) => opt.node.id === subchapterId)
      ? subchapterId
      : null;
  }, [subchapterId, subchapterOptions]);

  const resolvedFrontImages = useMemo(
    () => resolveDraftImages(frontImages, existingMediaMap),
    [frontImages, existingMediaMap],
  );
  const resolvedBackImages = useMemo(
    () => resolveDraftImages(backImages, existingMediaMap),
    [backImages, existingMediaMap],
  );
  const resolvedOcclusionImage = useMemo<MediaItem | null>(() => {
    if (!occlusionImage) return null;
    if (occlusionImage.kind === 'new') return occlusionImage.media;
    return existingMediaMap.get(occlusionImage.id) ?? null;
  }, [occlusionImage, existingMediaMap]);

  const previewMediaMap = useMemo(() => {
    const map = new Map<string, MediaItem>(existingMediaMap);
    for (const entry of frontImages) {
      if (entry.kind === 'new') map.set(entry.media.id, entry.media);
    }
    for (const entry of backImages) {
      if (entry.kind === 'new') map.set(entry.media.id, entry.media);
    }
    if (occlusionImage?.kind === 'new') {
      map.set(occlusionImage.media.id, occlusionImage.media);
    }
    return map;
  }, [existingMediaMap, frontImages, backImages, occlusionImage]);

  const previewCard = useMemo<Card>(() => {
    const trimmedHint = hint.trim();
    const trimmedExplanation = explanation.trim();
    return {
      id: initialCard?.id ?? `preview-${draftSeq}`,
      chapterId: selectedChapterId,
      subchapterId: selectedSubchapterId,
      type,
      seenInClass,
      tags,
      hint: trimmedHint.length > 0 ? trimmedHint : undefined,
      explanation:
        trimmedExplanation.length > 0 ? trimmedExplanation : undefined,
      front: front.length > 0 ? front : undefined,
      back: back.length > 0 ? back : undefined,
      frontMediaIds:
        frontImages.length > 0 ? frontImages.map(getEntryId) : undefined,
      backMediaIds:
        backImages.length > 0 ? backImages.map(getEntryId) : undefined,
      clozeText: clozeText.length > 0 ? clozeText : undefined,
      options,
      occlusionImageId: occlusionImage
        ? getEntryId(occlusionImage)
        : undefined,
      occlusionRects,
      occlusionMode,
      guidedSteps,
      createdAt: initialCard?.createdAt ?? '',
      updatedAt: initialCard?.updatedAt ?? '',
    };
  }, [
    initialCard,
    draftSeq,
    selectedChapterId,
    selectedSubchapterId,
    type,
    seenInClass,
    tags,
    hint,
    explanation,
    front,
    back,
    frontImages,
    backImages,
    clozeText,
    options,
    occlusionImage,
    occlusionRects,
    occlusionMode,
    guidedSteps,
  ]);

  const clearSavedNotice = () => {
    if (savedNotice) {
      setSavedNotice(null);
    }
  };

  const handleFocusField: FocusFieldHandler = (el, apply) => {
    activeFieldRef.current = { el, apply };
  };

  const handleInsertSnippet = (snippet: MathSnippet) => {
    clearSavedNotice();
    const active = activeFieldRef.current;
    const fallback = primaryFieldRef.current;
    const target =
      active && active.el.isConnected
        ? active
        : fallback.el && fallback.el.isConnected
          ? { el: fallback.el, apply: fallback.apply }
          : null;
    if (!target) return;

    const { el, apply } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = insertSnippetAtCursor(el.value, start, end, snippet);
    apply(next.value);

    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.focus();
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(next.cursorStart, next.cursorEnd);
      }
    });
  };

  const handleTypeChange = (nextType: CardType) => {
    clearSavedNotice();
    setSubmitError(null);
    if (type === 'qcm' && nextType === 'qcs') {
      setOptions((prev) => {
        let foundCorrect = false;
        return prev.map((opt) => {
          if (!opt.isCorrect) return opt;
          if (!foundCorrect) {
            foundCorrect = true;
            return opt;
          }
          return { ...opt, isCorrect: false };
        });
      });
    }
    setType(nextType);
  };

  const compressFilesToDraft = async (
    files: File[],
    setError: (msg: string | null) => void,
    startedSeq: number,
  ): Promise<DraftImageEntry[]> => {
    setError(null);
    const added: DraftImageEntry[] = [];
    for (const file of files) {
      try {
        const compressed = await compressImageFile(file);
        if (!isDraftActive(startedSeq)) return [];
        added.push({
          kind: 'new',
          media: { id: newId(), ...compressed },
        });
      } catch (err) {
        if (!isDraftActive(startedSeq)) return [];
        const message =
          err instanceof ImageCompressError
            ? err.message
            : "Impossible d'ajouter cette image.";
        setError(message);
      }
    }
    return added;
  };

  const handleAddFrontFiles = async (files: File[]) => {
    const startedSeq = draftSeqRef.current;
    clearSavedNotice();
    const added = await compressFilesToDraft(
      files,
      setFrontImageError,
      startedSeq,
    );
    if (!isDraftActive(startedSeq) || added.length === 0) return;
    setFrontImages((prev) => [...prev, ...added]);
  };

  const handleAddBackFiles = async (files: File[]) => {
    const startedSeq = draftSeqRef.current;
    clearSavedNotice();
    const added = await compressFilesToDraft(
      files,
      setBackImageError,
      startedSeq,
    );
    if (!isDraftActive(startedSeq) || added.length === 0) return;
    setBackImages((prev) => [...prev, ...added]);
  };

  const handleOcclusionImageFile = async (file: File) => {
    const startedSeq = draftSeqRef.current;
    clearSavedNotice();
    const added = await compressFilesToDraft(
      [file],
      setOcclusionImageError,
      startedSeq,
    );
    if (!isDraftActive(startedSeq) || added.length === 0) return;
    setOcclusionImage(added[0]);
  };

  const handlePasteFront = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = extractImagesFromClipboard(e);
    if (files.length === 0) return;
    e.preventDefault();
    void handleAddFrontFiles(files);
  };

  const handlePasteBack = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = extractImagesFromClipboard(e);
    if (files.length === 0) return;
    e.preventDefault();
    void handleAddBackFiles(files);
  };

  const removeFrontImage = (mediaId: string) => {
    clearSavedNotice();
    setFrontImages((prev) => prev.filter((item) => getEntryId(item) !== mediaId));
  };

  const removeBackImage = (mediaId: string) => {
    clearSavedNotice();
    setBackImages((prev) => prev.filter((item) => getEntryId(item) !== mediaId));
  };

  const collectNewMedia = (): MediaItem[] => {
    const items: MediaItem[] = [];
    for (const entry of frontImages) {
      if (entry.kind === 'new') items.push(entry.media);
    }
    for (const entry of backImages) {
      if (entry.kind === 'new') items.push(entry.media);
    }
    if (occlusionImage?.kind === 'new') {
      items.push(occlusionImage.media);
    }
    return items;
  };

  const resetDraftPreservingLocationAndType = () => {
    setChapterId(selectedChapterId);
    setSubchapterId(selectedSubchapterId);
    setFront('');
    setBack('');
    setClozeText('');
    setOptions(createEmptyOptions());
    setGuidedSteps(createEmptySteps());
    setOcclusionImage(null);
    setOcclusionRects([]);
    setOcclusionMode('one_by_one');
    setFrontImages([]);
    setBackImages([]);
    setHint('');
    setExplanation('');
    setTags([]);
    setSeenInClass(true);
    setFrontImageError(null);
    setBackImageError(null);
    setOcclusionImageError(null);
    setSubmitError(null);
    activeFieldRef.current = null;
    draftSeqRef.current += 1;
    setDraftSeq(draftSeqRef.current);
    setViewMode('edit');
  };

  const updateSubmitting = (next: boolean) => {
    setSubmitting(next);
    onSubmittingChange?.(next);
  };

  const submit = async (saveAndContinue: boolean) => {
    if (submitting) return;
    setSubmitError(null);
    setSavedNotice(null);
    updateSubmitting(true);

    try {
      const payload = {
        chapterId: selectedChapterId,
        subchapterId: selectedSubchapterId,
        type,
        seenInClass,
        tags,
        hint,
        explanation,
        front,
        back,
        frontMediaIds: frontImages.map(getEntryId),
        backMediaIds: backImages.map(getEntryId),
        clozeText,
        options,
        occlusionImageId: occlusionImage ? getEntryId(occlusionImage) : '',
        occlusionRects,
        occlusionMode,
        guidedSteps,
        newMedia: collectNewMedia(),
      };

      const saved =
        mode === 'create'
          ? await createCard(payload)
          : initialCard
            ? await updateCard(initialCard.id, payload)
            : await createCard(payload);

      updateSubmitting(false);

      if (saveAndContinue && mode === 'create') {
        resetDraftPreservingLocationAndType();
        setSavedNotice('Carte enregistrée');
        onSaved?.(saved);
        return;
      }

      if (mode === 'create' && !onSaved) {
        resetDraftPreservingLocationAndType();
        setSavedNotice('Carte enregistrée');
        return;
      }

      onSaved?.(saved);
    } catch (err) {
      updateSubmitting(false);
      if (err instanceof CardError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Impossible d'enregistrer la carte.");
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(false);
  };

  if (index === undefined) {
    return (
      <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </p>
    );
  }

  if (chapterGroups.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center dark:border-neutral-700 dark:bg-neutral-900/50">
        <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
          Aucun chapitre disponible pour le moment.
        </p>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Créez au moins un chapitre dans votre programme avant d&apos;ajouter
          des cartes.
        </p>
        <Link
          to="/programme"
          className="mt-4 inline-flex items-center justify-center rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
        >
          Aller au programme
        </Link>
      </div>
    );
  }

  const toggleWrapperClass = inModal ? 'flex' : 'flex lg:hidden';
  const gridClass = inModal ? 'space-y-5' : 'lg:grid lg:grid-cols-2 lg:gap-6';
  const editorVisibilityClass =
    viewMode === 'edit' ? 'block' : inModal ? 'hidden' : 'hidden lg:block';
  const previewVisibilityClass =
    viewMode === 'preview' ? 'block' : inModal ? 'hidden' : 'hidden lg:block';

  return (
    <div className="space-y-4">
      <div className={`${toggleWrapperClass} items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-neutral-900`}>
        <button
          type="button"
          aria-pressed={viewMode === 'edit'}
          onClick={() => setViewMode('edit')}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            viewMode === 'edit'
              ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
              : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          }`}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Éditer
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'preview'}
          onClick={() => setViewMode('preview')}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            viewMode === 'preview'
              ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
              : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          }`}
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          Aperçu
        </button>
      </div>

      <div className={gridClass}>
        <form
          onSubmit={handleSubmit}
          noValidate
          className={`${editorVisibilityClass} space-y-5`}
        >
          {savedNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {savedNotice}
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:border-red-900/80 dark:bg-red-950/40 dark:text-red-300"
            >
              {submitError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={chapterSelectId}
                className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
              >
                Chapitre
              </label>
              <select
                id={chapterSelectId}
                value={selectedChapterId}
                onChange={(e) => {
                  clearSavedNotice();
                  setSubmitError(null);
                  setChapterId(e.target.value);
                  setSubchapterId(null);
                }}
                className={buildInputClasses()}
              >
                {chapterGroups.map((group) => (
                  <optgroup key={group.key} label={group.label}>
                    {group.chapters.map(({ node, archived }) => (
                      <option key={node.id} value={node.id}>
                        {archived ? `${node.name} (archivé)` : node.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={subchapterSelectId}
                className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
              >
                Sous-chapitre
              </label>
              <select
                id={subchapterSelectId}
                value={selectedSubchapterId ?? ''}
                onChange={(e) => {
                  clearSavedNotice();
                  setSubchapterId(e.target.value ? e.target.value : null);
                }}
                disabled={subchapterOptions.length === 0}
                className={buildInputClasses('disabled:opacity-60')}
              >
                <option value="">Aucun sous-chapitre</option>
                {subchapterOptions.map(({ node, archived }) => (
                  <option key={node.id} value={node.id}>
                    {archived ? `${node.name} (archivé)` : node.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
              Format
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CARD_TYPES.map((cardType) => {
                const active = type === cardType;
                return (
                  <button
                    key={cardType}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleTypeChange(cardType)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                      active
                        ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {CARD_TYPE_LABEL[cardType]}
                  </button>
                );
              })}
            </div>
          </div>

          <MathToolbar
            onInsert={handleInsertSnippet}
            showClozeButton={type === 'cloze'}
          />

          {type === 'flashcard' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor={frontId}
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Recto
                </label>
                <textarea
                  ref={(el) => {
                    primaryFieldRef.current = {
                      el,
                      apply: (nextValue) => {
                        clearSavedNotice();
                        setFront(nextValue);
                      },
                    };
                  }}
                  id={frontId}
                  rows={3}
                  value={front}
                  onChange={(e) => {
                    clearSavedNotice();
                    setFront(e.target.value);
                  }}
                  onFocus={(e) =>
                    handleFocusField(e.currentTarget, (nextValue) => {
                      clearSavedNotice();
                      setFront(nextValue);
                    })
                  }
                  onPaste={handlePasteFront}
                  placeholder="Question, terme ou formule (Ctrl/Cmd+V pour coller une image)"
                  className={buildInputClasses('resize-y')}
                />
                <ImageAttachmentBar
                  images={resolvedFrontImages}
                  onAddFiles={handleAddFrontFiles}
                  onRemove={removeFrontImage}
                  error={frontImageError}
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={backId}
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Verso
                </label>
                <textarea
                  id={backId}
                  rows={3}
                  value={back}
                  onChange={(e) => {
                    clearSavedNotice();
                    setBack(e.target.value);
                  }}
                  onFocus={(e) =>
                    handleFocusField(e.currentTarget, (nextValue) => {
                      clearSavedNotice();
                      setBack(nextValue);
                    })
                  }
                  onPaste={handlePasteBack}
                  placeholder="Réponse attendue (Ctrl/Cmd+V pour coller une image)"
                  className={buildInputClasses('resize-y')}
                />
                <ImageAttachmentBar
                  images={resolvedBackImages}
                  onAddFiles={handleAddBackFiles}
                  onRemove={removeBackImage}
                  error={backImageError}
                />
              </div>
            </div>
          )}

          {type === 'cloze' && (
            <div className="space-y-1.5">
              <label
                htmlFor={clozeId}
                className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
              >
                Texte à trous
              </label>
              <textarea
                ref={(el) => {
                  primaryFieldRef.current = {
                    el,
                    apply: (nextValue) => {
                      clearSavedNotice();
                      setClozeText(nextValue);
                    },
                  };
                }}
                id={clozeId}
                rows={4}
                value={clozeText}
                onChange={(e) => {
                  clearSavedNotice();
                  setClozeText(e.target.value);
                }}
                onFocus={(e) =>
                  handleFocusField(e.currentTarget, (nextValue) => {
                    clearSavedNotice();
                    setClozeText(nextValue);
                  })
                }
                placeholder="Ex. Le pH est {{acide}} en dessous de 7."
                className={buildInputClasses('resize-y')}
              />
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Encadrez les mots à masquer avec{' '}
                <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono dark:bg-neutral-800">
                  {'{{...}}'}
                </code>{' '}
                ou utilisez le bouton « {'{{Trou}}'} ».
              </p>
            </div>
          )}

          {(type === 'qcm' || type === 'qcs') && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor={frontId}
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Énoncé
                </label>
                <textarea
                  ref={(el) => {
                    primaryFieldRef.current = {
                      el,
                      apply: (nextValue) => {
                        clearSavedNotice();
                        setFront(nextValue);
                      },
                    };
                  }}
                  id={frontId}
                  rows={3}
                  value={front}
                  onChange={(e) => {
                    clearSavedNotice();
                    setFront(e.target.value);
                  }}
                  onFocus={(e) =>
                    handleFocusField(e.currentTarget, (nextValue) => {
                      clearSavedNotice();
                      setFront(nextValue);
                    })
                  }
                  onPaste={handlePasteFront}
                  placeholder="Question ou contexte clinique / scientifique"
                  className={buildInputClasses('resize-y')}
                />
                <ImageAttachmentBar
                  images={resolvedFrontImages}
                  onAddFiles={handleAddFrontFiles}
                  onRemove={removeFrontImage}
                  error={frontImageError}
                />
              </div>

              <QcmOptionsEditor
                key={draftSeq}
                mode={type}
                options={options}
                onChange={(next) => {
                  clearSavedNotice();
                  setOptions(next);
                }}
                onFocusField={handleFocusField}
              />
            </div>
          )}

          {type === 'occlusion' && (
            <div className="space-y-2">
              <OcclusionEditor
                key={draftSeq}
                front={front}
                onFrontChange={(value) => {
                  clearSavedNotice();
                  setFront(value);
                }}
                image={resolvedOcclusionImage}
                onImageFile={handleOcclusionImageFile}
                onRemoveImage={() => {
                  clearSavedNotice();
                  setOcclusionImage(null);
                  setOcclusionImageError(null);
                }}
                rects={occlusionRects}
                onRectsChange={(next) => {
                  clearSavedNotice();
                  setOcclusionRects(next);
                }}
                mode={occlusionMode}
                onModeChange={(next) => {
                  clearSavedNotice();
                  setOcclusionMode(next);
                }}
                onFocusFront={handleFocusField}
              />
              {occlusionImageError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {occlusionImageError}
                </p>
              )}
            </div>
          )}

          {type === 'guided' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor={frontId}
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Énoncé
                </label>
                <textarea
                  ref={(el) => {
                    primaryFieldRef.current = {
                      el,
                      apply: (nextValue) => {
                        clearSavedNotice();
                        setFront(nextValue);
                      },
                    };
                  }}
                  id={frontId}
                  rows={3}
                  value={front}
                  onChange={(e) => {
                    clearSavedNotice();
                    setFront(e.target.value);
                  }}
                  onFocus={(e) =>
                    handleFocusField(e.currentTarget, (nextValue) => {
                      clearSavedNotice();
                      setFront(nextValue);
                    })
                  }
                  onPaste={handlePasteFront}
                  placeholder="Énoncé du problème ou mécanisme à résoudre"
                  className={buildInputClasses('resize-y')}
                />
                <ImageAttachmentBar
                  images={resolvedFrontImages}
                  onAddFiles={handleAddFrontFiles}
                  onRemove={removeFrontImage}
                  error={frontImageError}
                />
              </div>

              <GuidedStepsEditor
                key={draftSeq}
                steps={guidedSteps}
                onChange={(next) => {
                  clearSavedNotice();
                  setGuidedSteps(next);
                }}
                onFocusField={handleFocusField}
              />

              <div className="space-y-2">
                <label
                  htmlFor={backId}
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Solution finale (facultatif)
                </label>
                <textarea
                  id={backId}
                  rows={2}
                  value={back}
                  onChange={(e) => {
                    clearSavedNotice();
                    setBack(e.target.value);
                  }}
                  onFocus={(e) =>
                    handleFocusField(e.currentTarget, (nextValue) => {
                      clearSavedNotice();
                      setBack(nextValue);
                    })
                  }
                  onPaste={handlePasteBack}
                  placeholder="Conclusion ou résultat final"
                  className={buildInputClasses('resize-y')}
                />
                <ImageAttachmentBar
                  images={resolvedBackImages}
                  onAddFiles={handleAddBackFiles}
                  onRemove={removeBackImage}
                  error={backImageError}
                />
              </div>
            </div>
          )}

          <div className="space-y-4 rounded-2xl border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
            <div className="space-y-1.5">
              <label
                htmlFor={hintId}
                className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
              >
                Indice (facultatif)
              </label>
              <textarea
                id={hintId}
                rows={2}
                value={hint}
                onChange={(e) => {
                  clearSavedNotice();
                  setHint(e.target.value);
                }}
                onFocus={(e) =>
                  handleFocusField(e.currentTarget, (nextValue) => {
                    clearSavedNotice();
                    setHint(nextValue);
                  })
                }
                placeholder="Piste affichée à la demande pendant la révision"
                className={buildInputClasses('resize-y')}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={explanationId}
                className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
              >
                Explication / moyen mnémotechnique (facultatif)
              </label>
              <textarea
                id={explanationId}
                rows={2}
                value={explanation}
                onChange={(e) => {
                  clearSavedNotice();
                  setExplanation(e.target.value);
                }}
                onFocus={(e) =>
                  handleFocusField(e.currentTarget, (nextValue) => {
                    clearSavedNotice();
                    setExplanation(nextValue);
                  })
                }
                placeholder="Explication globale révélée après la réponse"
                className={buildInputClasses('resize-y')}
              />
            </div>

            <TagInput
              tags={tags}
              suggestions={tagSuggestions ?? []}
              onChange={(next) => {
                clearSavedNotice();
                setTags(next);
              }}
            />

            <div className="pt-1">
              <Switch
                checked={seenInClass}
                onChange={(next) => {
                  clearSavedNotice();
                  setSeenInClass(next);
                }}
                label="Vu en cours"
                showLabel
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {onCancel && (
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Annuler
              </button>
            )}

            {showSaveAndContinue && mode === 'create' && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submit(true)}
                className="rounded-xl border border-neutral-900 bg-white px-4 py-2 text-sm font-medium text-neutral-900 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-200 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                Enregistrer et ajouter une autre
              </button>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              {mode === 'create'
                ? 'Enregistrer'
                : 'Enregistrer les modifications'}
            </button>
          </div>
        </form>

        <aside
          data-testid="card-editor-preview"
          className={`${previewVisibilityClass} space-y-3 ${inModal ? '' : 'lg:sticky lg:top-4 lg:self-start'}`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Aperçu en direct
          </p>
          <CardViewer
            key={draftSeq}
            card={previewCard}
            mediaMap={previewMediaMap}
          />
        </aside>
      </div>
    </div>
  );
}
