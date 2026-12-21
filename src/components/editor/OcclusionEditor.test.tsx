import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import type { MediaItem, OcclusionRect } from '../../types';
import { OcclusionEditor } from './OcclusionEditor';

const SAMPLE_IMAGE: MediaItem = {
  id: 'img-1',
  dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  mimeType: 'image/png',
  size: 2048,
};

function mockCanvasBounds(el: HTMLElement) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 400,
    height: 200,
    right: 400,
    bottom: 200,
    toJSON: () => ({}),
  });
}

function Harness({
  initialImage = SAMPLE_IMAGE,
  initialRects = [],
  onImageFile = vi.fn(async () => {}),
  onRectsSpy,
}: {
  initialImage?: MediaItem | null;
  initialRects?: OcclusionRect[];
  onImageFile?: (file: File) => Promise<void>;
  onRectsSpy?: (rects: OcclusionRect[]) => void;
}) {
  const [front, setFront] = useState('');
  const [image, setImage] = useState<MediaItem | null>(initialImage);
  const [rects, setRects] = useState<OcclusionRect[]>(initialRects);
  const [mode, setMode] = useState<'one_by_one' | 'all_at_once'>('one_by_one');

  return (
    <OcclusionEditor
      front={front}
      onFrontChange={setFront}
      image={image}
      onImageFile={onImageFile}
      onRemoveImage={() => setImage(null)}
      rects={rects}
      onRectsChange={(next) => {
        setRects(next);
        onRectsSpy?.(next);
      }}
      mode={mode}
      onModeChange={setMode}
    />
  );
}

describe('OcclusionEditor', () => {
  test("dessiner un rectangle par pointeur crée une zone normalisée 0..100 % et permet d'éditer sa légende et de la supprimer", async () => {
    const user = userEvent.setup();
    const onRectsSpy = vi.fn();
    render(<Harness onRectsSpy={onRectsSpy} />);

    const canvas = screen.getByTestId('occlusion-canvas');
    mockCanvasBounds(canvas);

    fireEvent.pointerDown(canvas, {
      pointerId: 1,
      button: 0,
      clientX: 40,
      clientY: 20,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 1,
      clientX: 160,
      clientY: 80,
    });
    fireEvent.pointerUp(canvas, {
      pointerId: 1,
      clientX: 160,
      clientY: 80,
    });

    expect(onRectsSpy).toHaveBeenCalledTimes(1);
    const created = onRectsSpy.mock.calls[0][0] as OcclusionRect[];
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      x: 10,
      y: 10,
      width: 30,
      height: 30,
    });

    const labelInput = screen.getByLabelText(/légende du cache 1/i);
    await user.type(labelInput, 'Aorte');
    expect(labelInput).toHaveValue('Aorte');

    const allAtOnceRadio = screen.getByRole('radio', {
      name: /tous d'un coup/i,
    });
    await user.click(allAtOnceRadio);
    expect(allAtOnceRadio).toBeChecked();

    await user.click(
      screen.getByRole('button', { name: /supprimer le cache 1/i }),
    );
    expect(
      screen.queryByLabelText(/légende du cache 1/i),
    ).not.toBeInTheDocument();
  });

  test('un clic accidentel (< 2 % x 2 %) ne crée pas de rectangle', () => {
    const onRectsSpy = vi.fn();
    render(<Harness onRectsSpy={onRectsSpy} />);

    const canvas = screen.getByTestId('occlusion-canvas');
    mockCanvasBounds(canvas);

    fireEvent.pointerDown(canvas, {
      pointerId: 1,
      button: 0,
      clientX: 40,
      clientY: 20,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 1,
      clientX: 44,
      clientY: 22,
    });
    fireEvent.pointerUp(canvas, {
      pointerId: 1,
      clientX: 44,
      clientY: 22,
    });

    expect(onRectsSpy).not.toHaveBeenCalled();
  });

  test('déplacer et redimensionner un rectangle respecte le clamping 0..100 %', () => {
    const onRectsSpy = vi.fn();
    render(
      <Harness
        initialRects={[
          { id: 'r1', x: 70, y: 60, width: 20, height: 25, label: 'Zone' },
        ]}
        onRectsSpy={onRectsSpy}
      />,
    );

    const canvas = screen.getByTestId('occlusion-canvas');
    mockCanvasBounds(canvas);

    const rectEl = screen.getByTestId('occlusion-rect-r1');
    fireEvent.pointerDown(rectEl, {
      pointerId: 1,
      button: 0,
      clientX: 300,
      clientY: 140,
    });
    // Tenter de sortir largement à droite et en bas
    fireEvent.pointerMove(canvas, {
      pointerId: 1,
      clientX: 600,
      clientY: 400,
    });
    fireEvent.pointerUp(canvas, {
      pointerId: 1,
      clientX: 600,
      clientY: 400,
    });

    const moved = onRectsSpy.mock.calls.at(-1)?.[0] as OcclusionRect[];
    expect(moved[0]).toMatchObject({ x: 80, y: 75, width: 20, height: 25 });

    const resizeHandle = screen.getByTestId('occlusion-resize-r1');
    fireEvent.pointerDown(resizeHandle, {
      pointerId: 2,
      button: 0,
      clientX: 400,
      clientY: 200,
    });
    fireEvent.pointerMove(canvas, {
      pointerId: 2,
      clientX: 100,
      clientY: 40,
    });
    fireEvent.pointerUp(canvas, {
      pointerId: 2,
      clientX: 100,
      clientY: 40,
    });

    const resized = onRectsSpy.mock.calls.at(-1)?.[0] as OcclusionRect[];
    expect(resized[0]).toMatchObject({ x: 80, y: 75, width: 2, height: 2 });
  });

  test("supporte le collage d'image via Ctrl/Cmd+V", () => {
    const onImageFile = vi.fn(async () => {});
    render(<Harness initialImage={null} onImageFile={onImageFile} />);

    const dropzone = screen.getByTestId('occlusion-dropzone');
    expect(dropzone).toHaveAttribute('tabindex', '0');
    dropzone.focus();
    expect(dropzone).toHaveFocus();

    const file = new File(['abc'], 'schema.png', { type: 'image/png' });
    fireEvent.paste(dropzone, {
      clipboardData: {
        items: [
          {
            kind: 'file',
            type: 'image/png',
            getAsFile: () => file,
          },
        ],
        files: [file],
      },
    });

    expect(onImageFile).toHaveBeenCalledWith(file);
  });

  test('les libellés Choisir une image et Remplacer encapsulent le champ fichier avec anneau de focus clavier', () => {
    const { rerender } = render(
      <OcclusionEditor
        front=""
        onFrontChange={() => {}}
        image={null}
        onImageFile={async () => {}}
        onRemoveImage={() => {}}
        rects={[]}
        onRectsChange={() => {}}
        mode="one_by_one"
        onModeChange={() => {}}
      />,
    );

    const emptyInput = screen.getByLabelText(/choisir une image/i);
    const emptyLabel = emptyInput.closest('label');
    expect(emptyLabel).not.toBeNull();
    expect(emptyLabel).toHaveClass(
      'has-[:focus-visible]:ring-2',
      'has-[:focus-visible]:ring-neutral-400',
    );

    rerender(
      <OcclusionEditor
        front=""
        onFrontChange={() => {}}
        image={SAMPLE_IMAGE}
        onImageFile={async () => {}}
        onRemoveImage={() => {}}
        rects={[]}
        onRectsChange={() => {}}
        mode="one_by_one"
        onModeChange={() => {}}
      />,
    );

    const loadedInput = screen.getByLabelText(/remplacer/i);
    const loadedLabel = loadedInput.closest('label');
    expect(loadedLabel).not.toBeNull();
    expect(loadedLabel).toHaveClass(
      'has-[:focus-visible]:ring-2',
      'has-[:focus-visible]:ring-neutral-400',
    );
  });
});
