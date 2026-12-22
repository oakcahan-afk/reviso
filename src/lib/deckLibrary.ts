import {
  deckManifestSchema,
  revisoDeckPackageSchema,
  type DeckManifest,
  type RevisoDeckPackage,
} from '../engine/deckSchema';
import { nowIso } from './ids';

export const LIBRARY_CACHE_KEY = 'reviso-library-manifest-cache-v1';

const SAFE_DECK_FILE_REGEX = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.json$/;

export class LibraryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LibraryError';
  }
}

export interface LoadedManifest {
  manifest: DeckManifest;
  fromCache: boolean;
  cachedAt?: string;
}

function readCachedManifest(): { manifest: DeckManifest; cachedAt?: string } | null {
  try {
    const raw = localStorage.getItem(LIBRARY_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;

    const record = parsed as Record<string, unknown>;
    const validation = deckManifestSchema.safeParse(record.manifest);
    if (!validation.success) return null;

    return {
      manifest: validation.data,
      cachedAt: typeof record.cachedAt === 'string' ? record.cachedAt : undefined,
    };
  } catch {
    return null;
  }
}

function writeCachedManifest(manifest: DeckManifest): void {
  try {
    localStorage.setItem(
      LIBRARY_CACHE_KEY,
      JSON.stringify({
        manifest,
        cachedAt: nowIso(),
      }),
    );
  } catch {
    // Ignore les erreurs de quota ou d'accès au stockage local.
  }
}

/**
 * Charge le catalogue officiel de paquets depuis `${BASE_URL}decks/manifest.json`
 * avec repli sur le cache `localStorage` lorsqu'aucun réseau n'est disponible.
 */
export async function loadDeckManifest(): Promise<LoadedManifest> {
  const url = `${import.meta.env.BASE_URL}decks/manifest.json`;

  try {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
      throw new LibraryError(
        `Impossible de récupérer le catalogue (HTTP ${response.status}).`,
      );
    }

    const rawJson: unknown = await response.json();
    const validation = deckManifestSchema.safeParse(rawJson);
    if (!validation.success) {
      throw new LibraryError(
        'Le catalogue de la bibliothèque contient un format invalide.',
      );
    }

    writeCachedManifest(validation.data);
    return {
      manifest: validation.data,
      fromCache: false,
    };
  } catch (err) {
    const cached = readCachedManifest();
    if (cached) {
      return {
        manifest: cached.manifest,
        fromCache: true,
        cachedAt: cached.cachedAt,
      };
    }

    if (err instanceof LibraryError) {
      throw err;
    }

    throw new LibraryError(
      'Impossible de charger la bibliothèque officielle hors-ligne. Vérifiez votre connexion Internet.',
    );
  }
}

/**
 * Télécharge et valide un paquet officiel depuis `${BASE_URL}decks/<file>`
 * après contrôle strict du chemin relatif.
 */
export async function fetchOfficialDeck(
  file: string,
): Promise<RevisoDeckPackage> {
  if (typeof file !== 'string' || !SAFE_DECK_FILE_REGEX.test(file)) {
    throw new LibraryError('Nom de fichier de paquet officiel invalide.');
  }

  const url = `${import.meta.env.BASE_URL}decks/${file}`;

  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-cache' });
  } catch {
    throw new LibraryError(
      'Impossible de télécharger ce paquet officiel. Vérifiez votre connexion Internet.',
    );
  }

  if (!response.ok) {
    throw new LibraryError(
      `Le paquet officiel est introuvable ou indisponible (HTTP ${response.status}).`,
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    throw new LibraryError(
      'Le paquet officiel téléchargé ne contient pas un JSON valide.',
    );
  }

  const validation = revisoDeckPackageSchema.safeParse(rawJson);
  if (!validation.success) {
    throw new LibraryError(
      'Le paquet officiel téléchargé ne respecte pas le schéma Reviso.',
    );
  }

  return validation.data;
}
