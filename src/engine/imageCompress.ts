export class ImageCompressError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageCompressError';
  }
}

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export interface CompressedImage {
  dataUrl: string;
  mimeType: string;
  size: number;
}

const DEFAULT_MAX_WIDTH = 1600;
const DEFAULT_WEBP_QUALITY = 0.8;
const JPEG_FALLBACK_QUALITY = 0.85;

/**
 * Calcule les dimensions cibles en conservant le ratio et sans jamais agrandir.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxWidth: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0 || maxWidth <= 0 || width <= maxWidth) {
    return { width, height };
  }
  return {
    width: maxWidth,
    height: Math.max(1, Math.round((height * maxWidth) / width)),
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function decodedBase64Size(dataUrl: string): number {
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) return 0;
  const base64 = dataUrl.slice(commaIndex + 1).trim();
  if (base64.length === 0) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function loadImage(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new ImageCompressError("Impossible de charger l'image."));
    img.src = objectUrl;
  });
}

/**
 * Compresse localement une image (WebP avec repli JPEG, ou SVG encodé sans rasterisation).
 */
export async function compressImageFile(
  file: Blob,
  options?: { maxWidth?: number; quality?: number },
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new ImageCompressError("Format d'image non pris en charge.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageCompressError('Image trop volumineuse (max 20 Mo).');
  }

  if (file.type === 'image/svg+xml') {
    const svgText = await file.text();
    const bytes = new TextEncoder().encode(svgText);
    const dataUrl = `data:image/svg+xml;base64,${uint8ToBase64(bytes)}`;
    return {
      dataUrl,
      mimeType: 'image/svg+xml',
      size: decodedBase64Size(dataUrl),
    };
  }

  const maxWidth = options?.maxWidth ?? DEFAULT_MAX_WIDTH;
  const quality = options?.quality ?? DEFAULT_WEBP_QUALITY;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImage(objectUrl);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new ImageCompressError("Dimensions d'image invalides.");
    }

    const target = computeTargetDimensions(srcWidth, srcHeight, maxWidth);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new ImageCompressError(
        'Impossible de créer le contexte graphique.',
      );
    }
    ctx.drawImage(img, 0, 0, target.width, target.height);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    let mimeType = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', JPEG_FALLBACK_QUALITY);
      mimeType = 'image/jpeg';
    }

    return {
      dataUrl,
      mimeType,
      size: decodedBase64Size(dataUrl),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
