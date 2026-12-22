import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deckManifestSchema,
  parseDeckOrAiJson,
  revisoDeckPackageSchema,
} from '../engine/deckSchema';
import {
  fetchOfficialDeck,
  LIBRARY_CACHE_KEY,
  LibraryError,
  loadDeckManifest,
} from './deckLibrary';

const WORKTREE_ROOT = path.resolve(import.meta.dirname, '../..');
const MANIFEST_PATH = path.join(WORKTREE_ROOT, 'public/decks/manifest.json');
const DECK_PATH = path.join(
  WORKTREE_ROOT,
  'public/decks/chimie-organique-bases.json',
);

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Paquet officiel & manifeste (public/decks/*)', () => {
  it('valide public/decks/manifest.json via deckManifestSchema', () => {
    const raw = readFileSync(MANIFEST_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    const result = deckManifestSchema.safeParse(parsed);

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.schemaVersion).toBe(1);
    expect(result.data.decks.length).toBeGreaterThanOrEqual(1);

    const entry = result.data.decks.find(
      (d) => d.id === 'chimie-organique-bases',
    );
    expect(entry).toBeDefined();
    expect(entry?.file).toBe('chimie-organique-bases.json');
    expect(entry?.cardCount).toBe(8);
  });

  it('valide public/decks/chimie-organique-bases.json sans erreur ni donnée personnelle', () => {
    const manifestRaw = readFileSync(MANIFEST_PATH, 'utf-8');
    const manifest = deckManifestSchema.parse(JSON.parse(manifestRaw));
    const entry = manifest.decks.find(
      (d) => d.id === 'chimie-organique-bases',
    );
    expect(entry).toBeDefined();

    const deckRaw = readFileSync(DECK_PATH, 'utf-8');
    expect(deckRaw.toLowerCase()).not.toContain('sangsue');
    expect(deckRaw.toLowerCase()).not.toContain('points faibles');

    const parsedJson = JSON.parse(deckRaw) as Record<string, unknown>;
    const pkgResult = revisoDeckPackageSchema.safeParse(parsedJson);
    expect(pkgResult.success).toBe(true);
    if (!pkgResult.success) return;

    expect(pkgResult.data.meta?.deckId).toBe('chimie-organique-bases');
    expect(pkgResult.data.meta?.isOfficial).toBe(true);

    // Aucune donnée personnelle sur les nœuds ni sur les cartes
    for (const rawNode of parsedJson.hierarchyNodes as Record<
      string,
      unknown
    >[]) {
      expect(rawNode).not.toHaveProperty('manualMastery');
      expect(rawNode).not.toHaveProperty('offAnkiTasks');
      expect(String(rawNode.id)).toMatch(UUID_V4_REGEX);
    }

    for (const rawCard of parsedJson.cards as Record<string, unknown>[]) {
      expect(rawCard).not.toHaveProperty('locallyModified');
      expect(rawCard).not.toHaveProperty('isOfficial');
      expect(rawCard).not.toHaveProperty('sourceDeckId');
      expect(rawCard).not.toHaveProperty('cardProgress');
      expect(String(rawCard.id)).toMatch(UUID_V4_REGEX);
    }

    const importResult = parseDeckOrAiJson(deckRaw);
    expect(importResult.ok).toBe(true);
    if (!importResult.ok) return;

    expect(importResult.bundle.warnings).toHaveLength(0);
    expect(importResult.bundle.cards).toHaveLength(entry!.cardCount);
    expect(importResult.bundle.cards).toHaveLength(8);
    expect(importResult.bundle.studySheets).toHaveLength(1);
    expect(importResult.bundle.studySheets[0].id).toMatch(UUID_V4_REGEX);

    const types = new Set(
      importResult.bundle.cards.map((c) => c.payload.type),
    );
    expect(types).toEqual(
      new Set(['flashcard', 'cloze', 'qcm', 'qcs', 'guided']),
    );

    const clozeCards = importResult.bundle.cards.filter(
      (c) => c.payload.type === 'cloze',
    );
    expect(
      clozeCards.some((c) => (c.payload.clozeText ?? '').includes('\\ce{')),
    ).toBe(true);

    const qcsCards = importResult.bundle.cards.filter(
      (c) => c.payload.type === 'qcs',
    );
    for (const qcs of qcsCards) {
      const correctCount = (qcs.payload.options ?? []).filter(
        (o) => o.isCorrect,
      ).length;
      expect(correctCount).toBe(1);
    }
  });
});

describe('Client Bibliothèque (src/lib/deckLibrary.ts)', () => {
  const validManifest = {
    schemaVersion: 1 as const,
    updatedAt: '2026-12-22T09:00:00.000Z',
    decks: [
      {
        id: 'chimie-organique-bases',
        title: 'Chimie organique — Bases',
        description: 'Paquet officiel de référence',
        subject: 'Chimie organique',
        version: '1.0',
        cardCount: 8,
        file: 'chimie-organique-bases.json',
      },
    ],
  };

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loadDeckManifest charge en ligne, met en cache localStorage et retourne fromCache: false', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(validManifest), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await loadDeckManifest();

    expect(fetchMock).toHaveBeenCalledWith(
      `${import.meta.env.BASE_URL}decks/manifest.json`,
      { cache: 'no-cache' },
    );
    expect(result.fromCache).toBe(false);
    expect(result.manifest).toEqual(validManifest);

    const cachedRaw = localStorage.getItem(LIBRARY_CACHE_KEY);
    expect(cachedRaw).not.toBeNull();
    const cached = JSON.parse(cachedRaw!) as {
      manifest: unknown;
      cachedAt: string;
    };
    expect(cached.manifest).toEqual(validManifest);
    expect(typeof cached.cachedAt).toBe('string');
  });

  it('loadDeckManifest réussit même si localStorage.setItem lève une erreur', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(validManifest), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });

    const result = await loadDeckManifest();
    expect(result.fromCache).toBe(false);
    expect(result.manifest).toEqual(validManifest);
  });

  it('loadDeckManifest sert le cache localStorage avec fromCache: true si hors-ligne', async () => {
    const cachedAt = '2026-12-21T18:30:00.000Z';
    localStorage.setItem(
      LIBRARY_CACHE_KEY,
      JSON.stringify({ manifest: validManifest, cachedAt }),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    );

    const result = await loadDeckManifest();

    expect(result.fromCache).toBe(true);
    expect(result.cachedAt).toBe(cachedAt);
    expect(result.manifest).toEqual(validManifest);
  });

  it('loadDeckManifest lève le message spécifique LibraryError sur HTTP 404/500 ou schéma invalide sans cache, tout en gardant le message hors-ligne sur erreur réseau', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('NetworkError')),
    );

    await expect(loadDeckManifest()).rejects.toThrow(
      /bibliothèque officielle hors-ligne/i,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Not found', { status: 404 })),
    );
    await expect(loadDeckManifest()).rejects.toThrow(/HTTP 404/);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Server error', { status: 500 })),
    );
    await expect(loadDeckManifest()).rejects.toThrow(/HTTP 500/);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ schemaVersion: 1, decks: 'bad' }), {
          status: 200,
        }),
      ),
    );
    await expect(loadDeckManifest()).rejects.toThrow(/format invalide/i);
  });

  it('loadDeckManifest ignore un cache corrompu et conserve le message LibraryError HTTP sans cache', async () => {
    localStorage.setItem(
      LIBRARY_CACHE_KEY,
      JSON.stringify({ manifest: { bad: true }, cachedAt: '2026-12-21' }),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Not found', { status: 404 })),
    );

    await expect(loadDeckManifest()).rejects.toThrow(/HTTP 404/);
  });

  it('fetchOfficialDeck rejette les chemins dangereux sans appeler fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const dangerousPaths = [
      '',
      '   ',
      '../secret.json',
      'decks/../secret.json',
      'https://evil.test/x.json',
      'http://evil.test/x.json',
      '/etc/passwd',
      '/decks/chimie-organique-bases.json',
      'subdir\\secret.json',
      'deck.json?token=abc',
      'deck.json#frag',
      'deck.txt',
      'javascript:alert(1)',
    ];

    for (const badPath of dangerousPaths) {
      await expect(fetchOfficialDeck(badPath)).rejects.toThrow(LibraryError);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetchOfficialDeck télécharge et valide un paquet officiel légitime', async () => {
    const validPackage = {
      kind: 'reviso-deck' as const,
      schemaVersion: 1 as const,
      exportedAt: '2026-12-22T09:00:00.000Z',
      meta: {
        deckId: 'chimie-organique-bases',
        title: 'Chimie organique',
        version: '1.0',
        isOfficial: true,
      },
      hierarchyNodes: [],
      cards: [],
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(validPackage), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const pkg = await fetchOfficialDeck('chimie-organique-bases.json');

    expect(fetchMock).toHaveBeenCalledWith(
      `${import.meta.env.BASE_URL}decks/chimie-organique-bases.json`,
      { cache: 'no-cache' },
    );
    expect(pkg.kind).toBe('reviso-deck');
    expect(pkg.meta?.deckId).toBe('chimie-organique-bases');
  });

  it('fetchOfficialDeck lève LibraryError si le serveur renvoie une erreur HTTP ou un paquet invalide', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Server error', { status: 500 })),
    );

    await expect(
      fetchOfficialDeck('chimie-organique-bases.json'),
    ).rejects.toThrow(LibraryError);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ kind: 'invalid' }), { status: 200 }),
      ),
    );

    await expect(
      fetchOfficialDeck('chimie-organique-bases.json'),
    ).rejects.toThrow(LibraryError);
  });
});
