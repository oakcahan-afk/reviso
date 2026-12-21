import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  ImageCompressError,
  MAX_IMAGE_BYTES,
  compressImageFile,
  computeTargetDimensions,
} from './imageCompress';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockRasterPipeline(options: {
  naturalWidth: number;
  naturalHeight: number;
  webpDataUrl: string;
  jpegDataUrl?: string;
  shouldFailLoad?: boolean;
}) {
  const createObjectURL = vi
    .spyOn(URL, 'createObjectURL')
    .mockReturnValue('blob:mock-image');
  const revokeObjectURL = vi
    .spyOn(URL, 'revokeObjectURL')
    .mockImplementation(() => {});

  const drawImage = vi.fn();
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);

  const toDataURL = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation((type?: string) => {
      if (type === 'image/webp') {
        return options.webpDataUrl;
      }
      if (type === 'image/jpeg') {
        return options.jpegDataUrl ?? 'data:image/jpeg;base64,/9j/4AAQ';
      }
      return 'data:image/png;base64,AAAA';
    });

  class MockImage {
    naturalWidth = options.naturalWidth;
    naturalHeight = options.naturalHeight;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;

    set src(_value: string) {
      queueMicrotask(() => {
        if (options.shouldFailLoad) {
          this.onerror?.();
        } else {
          this.onload?.();
        }
      });
    }
  }

  vi.stubGlobal('Image', MockImage);

  return { createObjectURL, revokeObjectURL, drawImage, getContext, toDataURL };
}

describe('computeTargetDimensions', () => {
  test('computeTargetDimensions réduit au ratio sans jamais agrandir', () => {
    expect(computeTargetDimensions(3200, 1600, 1600)).toEqual({
      width: 1600,
      height: 800,
    });
    expect(computeTargetDimensions(800, 600, 1600)).toEqual({
      width: 800,
      height: 600,
    });
    expect(computeTargetDimensions(1600, 1200, 1600)).toEqual({
      width: 1600,
      height: 1200,
    });
    expect(computeTargetDimensions(1000, 333, 500)).toEqual({
      width: 500,
      height: 167,
    });
  });
});

describe('compressImageFile', () => {
  test('rejette les fichiers non-image et les fichiers > 20 Mo', async () => {
    await expect(
      compressImageFile(new Blob(['txt'], { type: 'text/plain' })),
    ).rejects.toThrow(ImageCompressError);
    await expect(
      compressImageFile(new Blob(['txt'], { type: 'text/plain' })),
    ).rejects.toThrow("Format d'image non pris en charge.");

    await expect(
      compressImageFile(new Blob([''], { type: '' })),
    ).rejects.toThrow("Format d'image non pris en charge.");

    const big = { size: MAX_IMAGE_BYTES + 1, type: 'image/png' } as Blob;
    await expect(compressImageFile(big)).rejects.toThrow(ImageCompressError);
    await expect(compressImageFile(big)).rejects.toThrow(
      'Image trop volumineuse (max 20 Mo).',
    );
  });

  test('conserve image/svg+xml en data URL sans passer par canvas', async () => {
    const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const svgContent =
      '<svg xmlns="http://www.w3.org/2000/svg"><text>Éàü €</text></svg>';
    const svg = new Blob([svgContent], { type: 'image/svg+xml' });

    const res = await compressImageFile(svg);

    expect(res.mimeType).toBe('image/svg+xml');
    expect(res.dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(res.size).toBe(new TextEncoder().encode(svgContent).byteLength);
    expect(getContextSpy).not.toHaveBeenCalled();
  });

  test('compresse une image raster en image/webp et révoque l’object URL', async () => {
    const { revokeObjectURL, drawImage, toDataURL } = mockRasterPipeline({
      naturalWidth: 3200,
      naturalHeight: 1600,
      webpDataUrl: 'data:image/webp;base64,UklGRg==', // 4 octets décodés
    });

    const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const res = await compressImageFile(png);

    expect(res).toEqual({
      dataUrl: 'data:image/webp;base64,UklGRg==',
      mimeType: 'image/webp',
      size: 4,
    });
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 800);
    expect(toDataURL).toHaveBeenCalledWith('image/webp', 0.8);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
  });

  test('bascule en image/jpeg si canvas ne produit pas image/webp', async () => {
    const { revokeObjectURL, toDataURL } = mockRasterPipeline({
      naturalWidth: 800,
      naturalHeight: 600,
      webpDataUrl: 'data:image/png;base64,AAAA',
      jpegDataUrl: 'data:image/jpeg;base64,/9j/4AAQ', // 6 octets décodés
    });

    const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const res = await compressImageFile(png);

    expect(res.mimeType).toBe('image/jpeg');
    expect(res.dataUrl).toBe('data:image/jpeg;base64,/9j/4AAQ');
    expect(res.size).toBe(6);
    expect(toDataURL).toHaveBeenNthCalledWith(1, 'image/webp', 0.8);
    expect(toDataURL).toHaveBeenNthCalledWith(2, 'image/jpeg', 0.85);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
  });

  test("révoque l'object URL même si le chargement de l'image échoue", async () => {
    const { revokeObjectURL } = mockRasterPipeline({
      naturalWidth: 0,
      naturalHeight: 0,
      webpDataUrl: '',
      shouldFailLoad: true,
    });

    const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    await expect(compressImageFile(png)).rejects.toThrow(ImageCompressError);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
  });
});
