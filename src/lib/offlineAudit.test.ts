import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  MAX_JS_CHUNK_BYTES,
  extractPrecacheUrls,
  findDisallowedExternalUrls,
  normalizeBasePath,
  verifyOfflineDist,
} from '../../scripts/verify-offline-build.mjs';

const tempDirs: string[] = [];

function makeTempDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reviso-offline-audit-'));
  tempDirs.push(dir);
  return dir;
}

interface FixtureOverrides {
  basePath?: string;
  indexHtml?: string;
  manifest?: Record<string, unknown>;
  jsContent?: string;
  jsSizeBytes?: number;
  extraAssetJs?: string;
  cssContent?: string;
  swContent?: string;
  precacheEntries?: string[];
  decksManifest?: Record<string, unknown>;
  deckContent?: Record<string, unknown>;
  omitFiles?: string[];
}

function createValidDistFixture(overrides: FixtureOverrides = {}): string {
  const distDir = makeTempDist();
  const basePath = overrides.basePath ?? '/reviso/';
  const omit = new Set(overrides.omitFiles ?? []);

  fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'decks'), { recursive: true });

  if (!omit.has('index.html')) {
    const html =
      overrides.indexHtml ??
      `<!doctype html><html lang="fr"><head><link rel="manifest" href="${basePath}manifest.webmanifest"><link rel="stylesheet" href="${basePath}assets/app.css"><script type="module" src="${basePath}assets/app.js"></script></head><body><div id="root"></div></body></html>`;
    fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
  }

  if (!omit.has('icons/pwa-192x192.png')) {
    fs.writeFileSync(
      path.join(distDir, 'icons', 'pwa-192x192.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    );
  }

  if (!omit.has('manifest.webmanifest')) {
    const manifest = overrides.manifest ?? {
      name: 'Reviso',
      short_name: 'Reviso',
      lang: 'fr',
      display: 'standalone',
      start_url: basePath,
      scope: basePath,
      icons: [
        {
          src: 'icons/pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
        },
      ],
    };
    fs.writeFileSync(
      path.join(distDir, 'manifest.webmanifest'),
      JSON.stringify(manifest),
      'utf8',
    );
  }

  const jsBody =
    overrides.jsContent ??
    'const svgNs = "http://www.w3.org/2000/svg"; export const ok = true;';
  if (overrides.jsSizeBytes !== undefined) {
    const padded = jsBody + ' '.repeat(Math.max(0, overrides.jsSizeBytes - jsBody.length));
    fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), padded, 'utf8');
  } else {
    fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), jsBody, 'utf8');
  }

  if (overrides.extraAssetJs) {
    fs.writeFileSync(
      path.join(distDir, 'assets', overrides.extraAssetJs),
      'export const extra = 1;',
      'utf8',
    );
  }

  const cssBody =
    overrides.cssContent ??
    '/*! tailwindcss v4 | MIT License | https://tailwindcss.com */\nbody { margin: 0; }';
  fs.writeFileSync(path.join(distDir, 'assets', 'app.css'), cssBody, 'utf8');

  fs.writeFileSync(
    path.join(distDir, 'assets', 'KaTeX_Main-Regular-test.woff2'),
    Buffer.from('wOF2'),
  );

  if (!omit.has('sw.js')) {
    const entries = overrides.precacheEntries ?? [
      'index.html',
      'manifest.webmanifest',
      'assets/app.js',
      'assets/app.css',
      'assets/KaTeX_Main-Regular-test.woff2',
      'icons/pwa-192x192.png',
    ];
    const precacheArray = entries
      .map((url) => `{url:"${url}",revision:null}`)
      .join(',');
    const sw =
      overrides.swContent ??
      `s.precacheAndRoute([${precacheArray}],{}),s.registerRoute(/\\/decks\\/.*\\.json$/,new s.NetworkFirst({cacheName:"reviso-decks-cache",networkTimeoutSeconds:3}),"GET");`;
    fs.writeFileSync(path.join(distDir, 'sw.js'), sw, 'utf8');
  }

  if (!omit.has('decks/manifest.json')) {
    const decksManifest = overrides.decksManifest ?? {
      schemaVersion: 1,
      updatedAt: '2026-12-22T09:00:00.000Z',
      decks: [
        {
          id: 'chimie-organique-bases',
          title: 'Chimie organique',
          description: 'Bases',
          version: '1.0',
          cardCount: 1,
          file: 'chimie-organique-bases.json',
        },
      ],
    };
    fs.writeFileSync(
      path.join(distDir, 'decks', 'manifest.json'),
      JSON.stringify(decksManifest),
      'utf8',
    );
  }

  const deckContent = overrides.deckContent ?? {
    kind: 'reviso-deck',
    schemaVersion: 1,
    exportedAt: '2026-12-22T09:00:00.000Z',
    meta: { deckId: 'chimie-organique-bases', title: 'Chimie', version: '1.0', isOfficial: true },
    hierarchyNodes: [
      {
        id: 'node-1',
        parentId: null,
        type: 'year',
        name: 'PASS',
        order: 0,
        seenInClass: true,
        createdAt: '2026-12-22T09:00:00.000Z',
        updatedAt: '2026-12-22T09:00:00.000Z',
      },
    ],
    cards: [
      {
        id: 'card-1',
        chapterId: 'node-1',
        subchapterId: null,
        type: 'flashcard',
        seenInClass: true,
        tags: ['Hybridation'],
        front: 'Question ?',
        back: 'Réponse.',
        createdAt: '2026-12-22T09:00:00.000Z',
        updatedAt: '2026-12-22T09:00:00.000Z',
      },
    ],
  };
  fs.writeFileSync(
    path.join(distDir, 'decks', 'chimie-organique-bases.json'),
    JSON.stringify(deckContent),
    'utf8',
  );

  return distDir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('verify-offline-build', () => {
  test('normalizeBasePath correspond aux règles de src/lib/basePath.ts', () => {
    expect(normalizeBasePath()).toBe('/reviso/');
    expect(normalizeBasePath('')).toBe('/reviso/');
    expect(normalizeBasePath('/')).toBe('/');
    expect(normalizeBasePath('custom-reviso')).toBe('/custom-reviso/');
    expect(normalizeBasePath('/custom-reviso/')).toBe('/custom-reviso/');
  });

  test('extractPrecacheUrls extrait toutes les entrées en conservant les doublons', () => {
    const sw =
      's.precacheAndRoute([{url:"index.html",revision:"1"},{url:\'assets/app.js\',revision:null},{url:"index.html",revision:"2"}],{});';
    expect(extractPrecacheUrls(sw)).toEqual([
      'index.html',
      'assets/app.js',
      'index.html',
    ]);
  });

  test('findDisallowedExternalUrls tolère les namespaces XML/SVG standard et bloque les CDN', () => {
    expect(
      findDisallowedExternalUrls(
        '<link href="https://cdn.example.com/x.css">',
        'html',
      ),
    ).toEqual(['https://cdn.example.com/x.css']);

    expect(
      findDisallowedExternalUrls(
        '{"start_url":"https://evil.example.com/"}',
        'manifest',
      ),
    ).toEqual(['https://evil.example.com/']);

    expect(
      findDisallowedExternalUrls(
        '/*! tailwindcss | https://tailwindcss.com */\n.a{background:url(https://cdn.example.com/bg.png)}',
        'css',
      ),
    ).toEqual(['https://cdn.example.com/bg.png']);

    expect(
      findDisallowedExternalUrls(
        'const ns1="http://www.w3.org/2000/svg";const ns2="http://www.w3.org/1998/Math/MathML";const ns3="http://www.w3.org/1999/xlink";',
        'js',
      ),
    ).toEqual([]);

    expect(
      findDisallowedExternalUrls(
        'fetch("https://api.example.com/data");',
        'js',
      ),
    ).toEqual(['https://api.example.com/data']);
  });

  test('valide un répertoire dist complet et cohérent', () => {
    const distDir = createValidDistFixture();
    const result = verifyOfflineDist({ distDir });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.summary.precacheCount).toBe(6);
    expect(result.summary.woff2Count).toBe(1);
    expect(result.summary.officialDecksCount).toBe(1);
    expect(result.summary.jsChunks).toHaveLength(1);
    expect(result.summary.jsChunks[0].file).toBe('assets/app.js');
  });

  test('accepte un basePath personnalisé cohérent avec le manifeste', () => {
    const distDir = createValidDistFixture({ basePath: '/custom-reviso/' });
    const result = verifyOfflineDist({
      distDir,
      basePath: '/custom-reviso',
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  test('détecte les fichiers critiques manquants', () => {
    const distDir = createValidDistFixture({
      omitFiles: ['sw.js', 'decks/manifest.json'],
    });
    const result = verifyOfflineDist({ distDir });

    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('sw.js'))).toBe(true);
    expect(result.errors.some((e) => e.includes('decks/manifest.json'))).toBe(
      true,
    );
  });

  test('détecte une URL CDN externe dans index.html ou CSS', () => {
    const distHtml = createValidDistFixture({
      indexHtml:
        '<!doctype html><html><head><link rel="stylesheet" href="https://cdn.example.com/x.css"></head></html>',
    });
    const resHtml = verifyOfflineDist({ distDir: distHtml });
    expect(resHtml.ok).toBe(false);
    expect(
      resHtml.errors.some((e) => e.includes('https://cdn.example.com/x.css')),
    ).toBe(true);

    const distCss = createValidDistFixture({
      cssContent: 'body { background: url(https://cdn.example.com/bg.png); }',
    });
    const resCss = verifyOfflineDist({ distDir: distCss });
    expect(resCss.ok).toBe(false);
    expect(
      resCss.errors.some((e) => e.includes('https://cdn.example.com/bg.png')),
    ).toBe(true);
  });

  test('détecte les doublons et les chunks manquants dans sw.js', () => {
    const distDup = createValidDistFixture({
      precacheEntries: [
        'index.html',
        'manifest.webmanifest',
        'assets/app.js',
        'assets/app.css',
        'assets/KaTeX_Main-Regular-test.woff2',
        'icons/pwa-192x192.png',
        'icons/pwa-192x192.png',
      ],
    });
    const resDup = verifyOfflineDist({ distDir: distDup });
    expect(resDup.ok).toBe(false);
    expect(resDup.errors.some((e) => e.toLowerCase().includes('dupliqu'))).toBe(
      true,
    );

    const distMissingChunk = createValidDistFixture({
      extraAssetJs: 'lazy-chunk.js',
    });
    const resMissing = verifyOfflineDist({ distDir: distMissingChunk });
    expect(resMissing.ok).toBe(false);
    expect(
      resMissing.errors.some((e) => e.includes('assets/lazy-chunk.js')),
    ).toBe(true);
  });

  test('refuse le précache de decks/* ou l’absence de règle NetworkFirst', () => {
    const distPrecachedDeck = createValidDistFixture({
      precacheEntries: [
        'index.html',
        'manifest.webmanifest',
        'assets/app.js',
        'assets/app.css',
        'assets/KaTeX_Main-Regular-test.woff2',
        'icons/pwa-192x192.png',
        'decks/chimie-organique-bases.json',
      ],
    });
    const resDeck = verifyOfflineDist({ distDir: distPrecachedDeck });
    expect(resDeck.ok).toBe(false);
    expect(resDeck.errors.some((e) => e.includes('decks/'))).toBe(true);

    const distNoRuntime = createValidDistFixture({
      swContent:
        's.precacheAndRoute([{url:"index.html",revision:null},{url:"manifest.webmanifest",revision:null},{url:"assets/app.js",revision:null},{url:"assets/app.css",revision:null},{url:"assets/KaTeX_Main-Regular-test.woff2",revision:null},{url:"icons/pwa-192x192.png",revision:null}],{});',
    });
    const resRuntime = verifyOfflineDist({ distDir: distNoRuntime });
    expect(resRuntime.ok).toBe(false);
    expect(
      resRuntime.errors.some((e) => e.includes('reviso-decks-cache')),
    ).toBe(true);
  });

  test('détecte un chunk JS dépassant 500 Ko', () => {
    const distBig = createValidDistFixture({
      jsSizeBytes: MAX_JS_CHUNK_BYTES + 1,
    });
    const resBig = verifyOfflineDist({ distDir: distBig });

    expect(resBig.ok).toBe(false);
    expect(resBig.errors.some((e) => e.includes('assets/app.js'))).toBe(true);
  });

  test('détecte un start_url ou scope incohérent dans manifest.webmanifest', () => {
    const distBadManifest = createValidDistFixture({
      manifest: {
        name: 'Reviso',
        short_name: 'Reviso',
        lang: 'fr',
        display: 'standalone',
        start_url: '/autre/',
        scope: '/autre/',
        icons: [
          {
            src: 'icons/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
        ],
      },
    });
    const res = verifyOfflineDist({ distDir: distBadManifest });

    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('start_url'))).toBe(true);
    expect(res.errors.some((e) => e.includes('scope'))).toBe(true);
  });

  test('détecte cardCount incohérent, champs privés ou tags réservés dans les paquets officiels', () => {
    const distCountMismatch = createValidDistFixture({
      decksManifest: {
        schemaVersion: 1,
        updatedAt: '2026-12-22T09:00:00.000Z',
        decks: [
          {
            id: 'chimie-organique-bases',
            title: 'Chimie',
            description: 'Bases',
            version: '1.0',
            cardCount: 99,
            file: 'chimie-organique-bases.json',
          },
        ],
      },
    });
    const resCount = verifyOfflineDist({ distDir: distCountMismatch });
    expect(resCount.ok).toBe(false);
    expect(resCount.errors.some((e) => e.includes('cardCount'))).toBe(true);

    const distPrivateData = createValidDistFixture({
      deckContent: {
        kind: 'reviso-deck',
        schemaVersion: 1,
        exportedAt: '2026-12-22T09:00:00.000Z',
        hierarchyNodes: [
          {
            id: 'node-1',
            parentId: null,
            type: 'year',
            name: 'PASS',
            order: 0,
            seenInClass: true,
            manualMastery: 2,
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T09:00:00.000Z',
          },
        ],
        cards: [
          {
            id: 'card-1',
            chapterId: 'node-1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: ['Points faibles', 'sangsue'],
            front: 'Q',
            back: 'R',
            locallyModified: true,
            cardProgress: { reps: 1 },
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T09:00:00.000Z',
          },
        ],
      },
    });
    const resPriv = verifyOfflineDist({ distDir: distPrivateData });
    expect(resPriv.ok).toBe(false);
    expect(resPriv.errors.some((e) => e.includes('manualMastery'))).toBe(true);
    expect(resPriv.errors.some((e) => e.includes('locallyModified'))).toBe(
      true,
    );
    expect(resPriv.errors.some((e) => e.includes('cardProgress'))).toBe(true);
    expect(resPriv.errors.some((e) => e.includes('Points faibles'))).toBe(true);
    expect(resPriv.errors.some((e) => e.includes('sangsue'))).toBe(true);
  });
});
