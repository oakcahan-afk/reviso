import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type PointerEvent,
} from 'react';
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { newId } from '../../lib/ids';
import type { MediaItem, OcclusionRect } from '../../types';
import type { FocusFieldHandler } from './QcmOptionsEditor';

export interface OcclusionEditorProps {
  front: string;
  onFrontChange: (v: string) => void;
  image: MediaItem | null;
  onImageFile: (file: File) => Promise<void>;
  onRemoveImage: () => void;
  rects: OcclusionRect[];
  onRectsChange: (next: OcclusionRect[]) => void;
  mode: 'one_by_one' | 'all_at_once';
  onModeChange: (m: 'one_by_one' | 'all_at_once') => void;
  onFocusFront?: FocusFieldHandler;
}

const MIN_RECT_PERCENT = 2;

type DragState =
  | {
      kind: 'draw';
      pointerId: number;
      originX: number;
      originY: number;
    }
  | {
      kind: 'move' | 'resize';
      pointerId: number;
      rectId: string;
      startX: number;
      startY: number;
      orig: OcclusionRect;
    };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

function safeSetPointerCapture(el: HTMLElement, pointerId: number): void {
  if (typeof el.setPointerCapture !== 'function') return;
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Certains environnements (ex. jsdom) ne supportent pas la capture.
  }
}

function safeReleasePointerCapture(el: HTMLElement, pointerId: number): void {
  if (typeof el.releasePointerCapture !== 'function') return;
  try {
    el.releasePointerCapture(pointerId);
  } catch {
    // Ignore si le pointeur n'est plus capturé.
  }
}

function extractImageFromClipboard(
  e: ClipboardEvent<HTMLElement>,
): File | null {
  const items = e.clipboardData?.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  const files = e.clipboardData?.files;
  if (files) {
    for (const file of Array.from(files)) {
      if (file.type.startsWith('image/')) {
        return file;
      }
    }
  }
  return null;
}

export function OcclusionEditor({
  front,
  onFrontChange,
  image,
  onImageFile,
  onRemoveImage,
  rects,
  onRectsChange,
  mode,
  onModeChange,
  onFocusFront,
}: OcclusionEditorProps) {
  const frontInputId = useId();
  const fileInputId = useId();
  const modeGroupName = useId();
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawPreview, setDrawPreview] = useState<Omit<
    OcclusionRect,
    'id'
  > | null>(null);
  const [activeOverride, setActiveOverride] = useState<OcclusionRect | null>(
    null,
  );
  const [isDragOver, setIsDragOver] = useState(false);

  const toPercent = (clientX: number, clientY: number) => {
    const surface = surfaceRef.current;
    if (!surface) return null;
    const bounds = surface.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    return {
      x: clamp(((clientX - bounds.left) / bounds.width) * 100, 0, 100),
      y: clamp(((clientY - bounds.top) / bounds.height) * 100, 0, 100),
    };
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const file = extractImageFromClipboard(e);
    if (!file) return;
    e.preventDefault();
    void onImageFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    void onImageFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = Array.from(e.dataTransfer.files).find((f) =>
      f.type.startsWith('image/'),
    );
    if (file) {
      void onImageFile(file);
    }
  };

  const computeDragResult = (
    drag: DragState,
    pt: { x: number; y: number },
  ) => {
    if (drag.kind === 'draw') {
      const x = roundPercent(Math.min(drag.originX, pt.x));
      const y = roundPercent(Math.min(drag.originY, pt.y));
      const width = roundPercent(Math.abs(pt.x - drag.originX));
      const height = roundPercent(Math.abs(pt.y - drag.originY));
      return { x, y, width, height };
    }

    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;
    if (drag.kind === 'move') {
      const maxX = Math.max(0, 100 - drag.orig.width);
      const maxY = Math.max(0, 100 - drag.orig.height);
      return {
        ...drag.orig,
        x: roundPercent(clamp(drag.orig.x + dx, 0, maxX)),
        y: roundPercent(clamp(drag.orig.y + dy, 0, maxY)),
      };
    }

    const maxW = Math.max(0, 100 - drag.orig.x);
    const maxH = Math.max(0, 100 - drag.orig.y);
    return {
      ...drag.orig,
      width: roundPercent(
        clamp(drag.orig.width + dx, Math.min(MIN_RECT_PERCENT, maxW), maxW),
      ),
      height: roundPercent(
        clamp(drag.orig.height + dy, Math.min(MIN_RECT_PERCENT, maxH), maxH),
      ),
    };
  };

  const handleSurfacePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = toPercent(e.clientX, e.clientY);
    if (!pt || !surfaceRef.current) return;

    dragRef.current = {
      kind: 'draw',
      pointerId: e.pointerId,
      originX: pt.x,
      originY: pt.y,
    };
    setSelectedId(null);
    setDrawPreview({ x: pt.x, y: pt.y, width: 0, height: 0 });
    safeSetPointerCapture(surfaceRef.current, e.pointerId);
  };

  const handleRectPointerDown = (
    e: PointerEvent<HTMLDivElement>,
    rect: OcclusionRect,
    kind: 'move' | 'resize',
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    const pt = toPercent(e.clientX, e.clientY);
    if (!pt || !surfaceRef.current) return;

    setSelectedId(rect.id);
    dragRef.current = {
      kind,
      pointerId: e.pointerId,
      rectId: rect.id,
      startX: pt.x,
      startY: pt.y,
      orig: { ...rect },
    };
    setActiveOverride({ ...rect });
    safeSetPointerCapture(surfaceRef.current, e.pointerId);
  };

  const handleSurfacePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const pt = toPercent(e.clientX, e.clientY);
    if (!pt) return;

    if (drag.kind === 'draw') {
      setDrawPreview(computeDragResult(drag, pt));
    } else {
      setActiveOverride(computeDragResult(drag, pt) as OcclusionRect);
    }
  };

  const finishGesture = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (surfaceRef.current) {
      safeReleasePointerCapture(surfaceRef.current, e.pointerId);
    }

    if (cancelled) {
      setDrawPreview(null);
      setActiveOverride(null);
      return;
    }

    const pt = toPercent(e.clientX, e.clientY);
    if (!pt) {
      setDrawPreview(null);
      setActiveOverride(null);
      return;
    }

    if (drag.kind === 'draw') {
      const box = computeDragResult(drag, pt);
      setDrawPreview(null);
      if (box.width >= MIN_RECT_PERCENT && box.height >= MIN_RECT_PERCENT) {
        const nextRect: OcclusionRect = {
          id: newId(),
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
        };
        onRectsChange([...rects, nextRect]);
        setSelectedId(nextRect.id);
      }
      return;
    }

    const updated = computeDragResult(drag, pt) as OcclusionRect;
    setActiveOverride(null);
    onRectsChange(
      rects.map((rect) => (rect.id === drag.rectId ? updated : rect)),
    );
  };

  const updateRectLabel = (rectId: string, label: string) => {
    onRectsChange(
      rects.map((rect) => (rect.id === rectId ? { ...rect, label } : rect)),
    );
  };

  const deleteRect = (rectId: string) => {
    onRectsChange(rects.filter((rect) => rect.id !== rectId));
    if (selectedId === rectId) {
      setSelectedId(null);
    }
  };

  const fileInput = (
    <input
      id={fileInputId}
      type="file"
      accept="image/*"
      onChange={handleFileChange}
      className="sr-only"
    />
  );

  return (
    <div onPaste={handlePaste} className="space-y-4">
      <div className="space-y-1.5">
        <label
          htmlFor={frontInputId}
          className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
        >
          Consigne / Titre (facultatif)
        </label>
        <input
          id={frontInputId}
          type="text"
          value={front}
          onChange={(e) => onFrontChange(e.target.value)}
          onFocus={(e) => onFocusFront?.(e.currentTarget, onFrontChange)}
          placeholder="Ex. Identifier les structures du schéma"
          className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
        />
      </div>

      {!image ? (
        <div
          tabIndex={0}
          data-testid="occlusion-dropzone"
          aria-label="Zone de dépôt et de collage d'image"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors focus-visible:border-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
            isDragOver
              ? 'border-sky-500 bg-sky-50 dark:border-sky-400 dark:bg-sky-950/30'
              : 'border-neutral-300 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900/50'
          }`}
        >
          <ImagePlus
            className="h-8 w-8 text-neutral-400 dark:text-neutral-500"
            aria-hidden="true"
          />
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Coller une image (Ctrl/Cmd+V) ou choisir un fichier
          </p>
          <label
            htmlFor={fileInputId}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-neutral-400 has-[:focus-visible]:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:has-[:focus-visible]:ring-offset-neutral-950"
          >
            {fileInput}
            Choisir une image
          </label>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor={fileInputId}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-neutral-400 has-[:focus-visible]:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:has-[:focus-visible]:ring-offset-neutral-950"
              >
                {fileInput}
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Remplacer
              </label>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  onRemoveImage();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Supprimer l&apos;image
              </button>
            </div>

            <fieldset className="flex items-center gap-3 text-xs">
              <legend className="sr-only">Mode d&apos;occlusion</legend>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                <input
                  type="radio"
                  name={modeGroupName}
                  checked={mode === 'one_by_one'}
                  onChange={() => onModeChange('one_by_one')}
                  className="accent-neutral-900 dark:accent-neutral-100"
                />
                Un cache à la fois
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                <input
                  type="radio"
                  name={modeGroupName}
                  checked={mode === 'all_at_once'}
                  onChange={() => onModeChange('all_at_once')}
                  className="accent-neutral-900 dark:accent-neutral-100"
                />
                Tous d&apos;un coup
              </label>
            </fieldset>
          </div>

          <div
            ref={surfaceRef}
            data-testid="occlusion-canvas"
            onPointerDown={handleSurfacePointerDown}
            onPointerMove={handleSurfacePointerMove}
            onPointerUp={(e) => finishGesture(e, false)}
            onPointerCancel={(e) => finishGesture(e, true)}
            className="relative inline-block w-full cursor-crosshair touch-none select-none overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950"
          >
            <img
              src={image.dataUrl}
              alt="Schéma d'occlusion"
              draggable={false}
              className="pointer-events-none block h-auto w-full select-none"
            />

            {rects.map((rect, idx) => {
              const displayed =
                activeOverride && activeOverride.id === rect.id
                  ? activeOverride
                  : rect;
              const isSelected = selectedId === rect.id;

              return (
                <div
                  key={rect.id}
                  data-testid={`occlusion-rect-${rect.id}`}
                  onPointerDown={(e) => handleRectPointerDown(e, rect, 'move')}
                  style={{
                    left: `${displayed.x}%`,
                    top: `${displayed.y}%`,
                    width: `${displayed.width}%`,
                    height: `${displayed.height}%`,
                  }}
                  className={`absolute flex cursor-move items-center justify-center rounded-md border-2 text-xs font-bold shadow-sm ${
                    isSelected
                      ? 'border-sky-500 bg-sky-500/45 text-white ring-2 ring-sky-300'
                      : 'border-neutral-700 bg-neutral-900/65 text-white hover:border-sky-400'
                  }`}
                >
                  <span className="pointer-events-none select-none">
                    {idx + 1}
                  </span>
                  <div
                    data-testid={`occlusion-resize-${rect.id}`}
                    title={`Redimensionner le cache ${idx + 1}`}
                    onPointerDown={(e) =>
                      handleRectPointerDown(e, rect, 'resize')
                    }
                    className="absolute -bottom-1 -right-1 h-4 w-4 cursor-nwse-resize rounded-sm border border-white bg-sky-500 shadow"
                  />
                </div>
              );
            })}

            {drawPreview && (
              <div
                aria-hidden="true"
                style={{
                  left: `${drawPreview.x}%`,
                  top: `${drawPreview.y}%`,
                  width: `${drawPreview.width}%`,
                  height: `${drawPreview.height}%`,
                }}
                className="pointer-events-none absolute rounded-md border-2 border-dashed border-sky-500 bg-sky-500/25"
              />
            )}
          </div>

          {rects.length === 0 ? (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Glissez sur l&apos;image pour tracer une zone à masquer.
            </p>
          ) : (
            <ul className="space-y-2">
              {rects.map((rect, idx) => {
                const isSelected = selectedId === rect.id;
                return (
                  <li
                    key={rect.id}
                    onClick={() => setSelectedId(rect.id)}
                    className={`flex items-center gap-2 rounded-xl border p-2.5 transition-colors ${
                      isSelected
                        ? 'border-sky-400 bg-sky-50/60 dark:border-sky-700 dark:bg-sky-950/30'
                        : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'
                    }`}
                  >
                    <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-neutral-100 px-1.5 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={rect.label ?? ''}
                      onChange={(e) => updateRectLabel(rect.id, e.target.value)}
                      aria-label={`Légende du cache ${idx + 1}`}
                      placeholder="Légende (facultatif)"
                      className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteRect(rect.id);
                      }}
                      aria-label={`Supprimer le cache ${idx + 1}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
