import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_JS_CHUNK_BYTES = 500 * 1024;

const DEFAULT_BASE_PATH = '/reviso/';

const STANDARD_XML_NAMESPACES = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/1998/Math/MathML',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/XML/1998/namespace',
]);

const ALLOWED_VENDOR_JS_URLS = new Set([
  'http://localhost',
  'https://reactrouter.com/en/main/routers/picking-a-router.',
  'https://github.com/ungap/url-search-params.',
  'https://tinyurl.com/y2uuvskb',
  'http://bit.ly/2kdckMn',
  'https://json-schema.org/draft/2020-12/schema',
  'http://json-schema.org/draft-07/schema#',
  'http://json-schema.org/draft-04/schema#',
]);

const ALLOWED_VENDOR_JS_URL_PATTERNS = [
  /^https:\/\/react\.dev\/errors\//,
  /^http:\/\/\[\$\{[A-Za-z0-9_$]+\}\]$/,
];

const RESERVED_DECK_TAGS = new Set(['points faibles', 'sangsue']);
const PRIVATE_CARD_FIELDS = [
  'cardProgress',
  'locallyModified',
  'isOfficial',
  'sourceDeckId',
];
const PRIVATE_NODE_FIELDS = ['manualMastery', 'offAnkiTasks'];

const URL_REGEX = /https?:\/\/[^\s"'`)<>\\,;]+/gi;

/**
 * Normalise un chemin de base pour qu'il commence et finisse par `/` (ou `/` pour la racine).
 * Cohérent avec `src/lib/basePath.ts`.
 */
export function normalizeBasePath(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return DEFAULT_BASE_PATH;
  }
  const stripped = trimmed.replace(/^\/+|\/+$/g, '');
  if (!stripped) {
    return '/';
  }
  return `/${stripped}/`;
}

/**
 * Extrait la liste complète des URLs passées à `precacheAndRoute([...])` dans `sw.js`,
 * en conservant l'ordre et les éventuels doublons.
 */
export function extractPrecacheUrls(swContent) {
  if (typeof swContent !== 'string' || swContent.length === 0) {
    return [];
  }

  const marker = 'precacheAndRoute(';
  const markerIdx = swContent.indexOf(marker);
  if (markerIdx === -1) {
    return [];
  }

  const arrayStart = swContent.indexOf('[', markerIdx + marker.length);
  if (arrayStart === -1) {
    return [];
  }

  let depth = 0;
  let quote = null;
  let escaped = false;
  let arrayEnd = -1;

  for (let i = arrayStart; i < swContent.length; i += 1) {
    const ch = swContent[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote !== null) {
      if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        arrayEnd = i;
        break;
      }
    }
  }

  if (arrayEnd === -1) {
    return [];
  }

  const arraySlice = swContent.slice(arrayStart, arrayEnd + 1);
  const urls = [];
  const entryRegex = /\burl\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;

  for (const match of arraySlice.matchAll(entryRegex)) {
    const rawUrl = match[1] ?? match[2] ?? '';
    urls.push(rawUrl);
  }

  return urls;
}

function isAllowedExternalUrl(url, kind) {
  if (kind === 'html' || kind === 'manifest') {
    return false;
  }
  if (STANDARD_XML_NAMESPACES.has(url)) {
    return true;
  }
  if (kind === 'js') {
    if (ALLOWED_VENDOR_JS_URLS.has(url)) {
      return true;
    }
    return ALLOWED_VENDOR_JS_URL_PATTERNS.some((pattern) => pattern.test(url));
  }
  return false;
}

/**
 * Détecte les URLs `http://` ou `https://` interdites selon le type de ressource (`html`, `manifest`, `css`, `js`).
 */
export function findDisallowedExternalUrls(content, kind) {
  if (typeof content !== 'string' || content.length === 0) {
    return [];
  }

  const scanText =
    kind === 'css' ? content.replace(/\/\*[\s\S]*?\*\//g, ' ') : content;

  const disallowed = [];
  for (const match of scanText.matchAll(URL_REGEX)) {
    const url = match[0];
    if (!isAllowedExternalUrl(url, kind)) {
      disallowed.push(url);
    }
  }
  return disallowed;
}

function isSafeRelativeDistPath(relPath) {
  if (typeof relPath !== 'string' || relPath.trim().length === 0) {
    return false;
  }
  if (/^https?:\/\//i.test(relPath)) {
    return false;
  }
  if (relPath.startsWith('/') || relPath.includes('\\')) {
    return false;
  }
  const segments = relPath.split('/');
  return !segments.includes('..') && !segments.includes('.');
}

function readJsonSafe(filePath, label, errors) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return { raw, data: JSON.parse(raw) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(`${label} : JSON invalide (${msg})`);
    return { raw: null, data: null };
  }
}

/**
 * Vérifie tous les invariants 100 % hors-ligne d'un répertoire `dist/` généré par Vite.
 */
export function verifyOfflineDist({
  distDir,
  basePath,
  maxJsChunkBytes = MAX_JS_CHUNK_BYTES,
}) {
  const errors = [];
  const summary = {
    precacheCount: 0,
    jsChunks: [],
    woff2Count: 0,
    officialDecksCount: 0,
  };

  if (!distDir || !fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    errors.push(`Répertoire dist introuvable : ${distDir}`);
    return { ok: false, errors, summary };
  }

  const resolvedDist = path.resolve(distDir);
  const expectedBase = normalizeBasePath(basePath);

  const criticalFiles = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'decks/manifest.json',
  ];
  const presentCritical = new Set();
  for (const relPath of criticalFiles) {
    const fullPath = path.join(resolvedDist, relPath);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      errors.push(`Fichier critique manquant : ${relPath}`);
    } else {
      presentCritical.add(relPath);
    }
  }

  // 1. Inventaire et taille des assets JS/CSS/WOFF2
  const assetsDir = path.join(resolvedDist, 'assets');
  const jsFiles = [];
  const cssFiles = [];
  const woff2Files = [];

  if (!fs.existsSync(assetsDir) || !fs.statSync(assetsDir).isDirectory()) {
    errors.push('Répertoire critique manquant : assets/');
  } else {
    const entries = fs.readdirSync(assetsDir).sort();
    for (const name of entries) {
      const fullPath = path.join(assetsDir, name);
      if (!fs.statSync(fullPath).isFile()) continue;

      if (name.endsWith('.js')) {
        jsFiles.push(name);
        const bytes = fs.statSync(fullPath).size;
        summary.jsChunks.push({ file: `assets/${name}`, bytes });
        if (bytes > maxJsChunkBytes) {
          errors.push(
            `Chunk JS trop volumineux : assets/${name} (${bytes} octets > ${maxJsChunkBytes} octets)`,
          );
        }
      } else if (name.endsWith('.css')) {
        cssFiles.push(name);
      } else if (name.startsWith('KaTeX_') && name.endsWith('.woff2')) {
        woff2Files.push(name);
      }
    }

    if (jsFiles.length === 0) {
      errors.push('Aucun chunk JS trouvé dans assets/.');
    }
  }
  summary.woff2Count = woff2Files.length;

  // 2. Scan des URLs externes dans index.html, manifest.webmanifest, assets/*.css et assets/*.js
  if (presentCritical.has('index.html')) {
    const html = fs.readFileSync(path.join(resolvedDist, 'index.html'), 'utf8');
    const badHtml = findDisallowedExternalUrls(html, 'html');
    if (badHtml.length > 0) {
      errors.push(
        `URLs externes interdites dans index.html : ${[...new Set(badHtml)].join(', ')}`,
      );
    }
  }

  for (const name of cssFiles) {
    const css = fs.readFileSync(path.join(assetsDir, name), 'utf8');
    const badCss = findDisallowedExternalUrls(css, 'css');
    if (badCss.length > 0) {
      errors.push(
        `URLs externes interdites dans assets/${name} : ${[...new Set(badCss)].join(', ')}`,
      );
    }
  }

  for (const name of jsFiles) {
    const js = fs.readFileSync(path.join(assetsDir, name), 'utf8');
    const badJs = findDisallowedExternalUrls(js, 'js');
    if (badJs.length > 0) {
      errors.push(
        `URLs externes interdites dans assets/${name} : ${[...new Set(badJs)].join(', ')}`,
      );
    }
  }

  // 3. Validation de manifest.webmanifest
  const iconPrecachePaths = [];
  if (presentCritical.has('manifest.webmanifest')) {
    const manifestPath = path.join(resolvedDist, 'manifest.webmanifest');
    const { raw, data: manifest } = readJsonSafe(
      manifestPath,
      'manifest.webmanifest',
      errors,
    );
    if (raw !== null) {
      const badManifestUrls = findDisallowedExternalUrls(raw, 'manifest');
      if (badManifestUrls.length > 0) {
        errors.push(
          `URLs externes interdites dans manifest.webmanifest : ${[...new Set(badManifestUrls)].join(', ')}`,
        );
      }
    }

    if (manifest && typeof manifest === 'object') {
      if (manifest.start_url !== expectedBase) {
        errors.push(
          `manifest.webmanifest : start_url attendu "${expectedBase}", reçu "${String(manifest.start_url)}"`,
        );
      }
      if (manifest.scope !== expectedBase) {
        errors.push(
          `manifest.webmanifest : scope attendu "${expectedBase}", reçu "${String(manifest.scope)}"`,
        );
      }
      if (manifest.display !== 'standalone') {
        errors.push(
          `manifest.webmanifest : display attendu "standalone", reçu "${String(manifest.display)}"`,
        );
      }
      if (manifest.lang !== 'fr') {
        errors.push(
          `manifest.webmanifest : lang attendu "fr", reçu "${String(manifest.lang)}"`,
        );
      }
      if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
        errors.push('manifest.webmanifest : aucune icône déclarée.');
      } else {
        for (const icon of manifest.icons) {
          const src = typeof icon?.src === 'string' ? icon.src.replace(/^\.\//, '') : '';
          if (!isSafeRelativeDistPath(src)) {
            errors.push(
              `manifest.webmanifest : chemin d'icône invalide "${String(icon?.src)}"`,
            );
            continue;
          }
          const iconFsPath = path.resolve(resolvedDist, src);
          if (
            !iconFsPath.startsWith(resolvedDist + path.sep) ||
            !fs.existsSync(iconFsPath) ||
            !fs.statSync(iconFsPath).isFile()
          ) {
            errors.push(
              `manifest.webmanifest : icône manquante sur disque (${src})`,
            );
          } else {
            iconPrecachePaths.push(src);
          }
        }
      }
    }
  }

  // 4. Validation de sw.js (précache exhaustif sans doublon + NetworkFirst decks)
  if (presentCritical.has('sw.js')) {
    const swContent = fs.readFileSync(path.join(resolvedDist, 'sw.js'), 'utf8');
    const precacheUrls = extractPrecacheUrls(swContent);
    summary.precacheCount = precacheUrls.length;

    if (precacheUrls.length === 0) {
      errors.push('sw.js : aucune entrée détectée dans precacheAndRoute.');
    }

    const seenPrecache = new Set();
    const duplicatePrecache = new Set();
    for (const url of precacheUrls) {
      if (seenPrecache.has(url)) {
        duplicatePrecache.add(url);
      }
      seenPrecache.add(url);

      if (
        url.startsWith('decks/') ||
        url.startsWith('/decks/') ||
        url.includes('/decks/')
      ) {
        errors.push(
          `sw.js : les paquets decks/ ne doivent pas être pré-cachés (${url})`,
        );
      }
    }

    if (duplicatePrecache.size > 0) {
      errors.push(
        `sw.js : entrées dupliquées dans precacheAndRoute (${[...duplicatePrecache].join(', ')})`,
      );
    }

    const requiredPrecache = [
      'index.html',
      'manifest.webmanifest',
      ...jsFiles.map((f) => `assets/${f}`),
      ...cssFiles.map((f) => `assets/${f}`),
      ...woff2Files.map((f) => `assets/${f}`),
      ...iconPrecachePaths,
    ];

    for (const required of requiredPrecache) {
      if (!seenPrecache.has(required)) {
        errors.push(
          `sw.js : ressource manquante dans precacheAndRoute (${required})`,
        );
      }
    }

    if (
      !swContent.includes('reviso-decks-cache') ||
      !swContent.includes('NetworkFirst')
    ) {
      errors.push(
        'sw.js : règle de cache runtime NetworkFirst "reviso-decks-cache" manquante.',
      );
    }
  }

  // 5. Validation de decks/manifest.json et de chaque paquet officiel référencé
  if (presentCritical.has('decks/manifest.json')) {
    const decksDir = path.join(resolvedDist, 'decks');
    const decksManifestPath = path.join(decksDir, 'manifest.json');
    const { data: decksManifest } = readJsonSafe(
      decksManifestPath,
      'decks/manifest.json',
      errors,
    );

    if (decksManifest && typeof decksManifest === 'object') {
      if (decksManifest.schemaVersion !== 1) {
        errors.push(
          `decks/manifest.json : schemaVersion attendu 1, reçu ${String(decksManifest.schemaVersion)}`,
        );
      }
      if (!Array.isArray(decksManifest.decks)) {
        errors.push('decks/manifest.json : propriété "decks" invalide.');
      } else {
        summary.officialDecksCount = decksManifest.decks.length;
        for (const entry of decksManifest.decks) {
          const relFile = entry?.file;
          if (!isSafeRelativeDistPath(relFile)) {
            errors.push(
              `decks/manifest.json : chemin de paquet non sûr "${String(relFile)}"`,
            );
            continue;
          }

          const deckPath = path.resolve(decksDir, relFile);
          if (!deckPath.startsWith(decksDir + path.sep)) {
            errors.push(
              `decks/manifest.json : chemin hors de decks/ (${relFile})`,
            );
            continue;
          }

          if (!fs.existsSync(deckPath) || !fs.statSync(deckPath).isFile()) {
            errors.push(
              `decks/manifest.json : fichier de paquet introuvable (decks/${relFile})`,
            );
            continue;
          }

          const { data: deck } = readJsonSafe(
            deckPath,
            `decks/${relFile}`,
            errors,
          );
          if (!deck || typeof deck !== 'object') continue;

          if (deck.kind !== 'reviso-deck') {
            errors.push(
              `decks/${relFile} : kind attendu "reviso-deck", reçu "${String(deck.kind)}"`,
            );
          }
          if (deck.schemaVersion !== 1) {
            errors.push(
              `decks/${relFile} : schemaVersion attendu 1, reçu ${String(deck.schemaVersion)}`,
            );
          }
          if (Object.hasOwn(deck, 'cardProgress')) {
            errors.push(
              `decks/${relFile} : champ privé interdit "cardProgress" à la racine.`,
            );
          }

          if (Array.isArray(deck.hierarchyNodes)) {
            for (const node of deck.hierarchyNodes) {
              if (!node || typeof node !== 'object') continue;
              for (const field of PRIVATE_NODE_FIELDS) {
                if (Object.hasOwn(node, field) && node[field] !== undefined) {
                  errors.push(
                    `decks/${relFile} : champ privé interdit "${field}" sur le nœud ${String(node.id)}`,
                  );
                }
              }
            }
          }

          if (!Array.isArray(deck.cards)) {
            errors.push(`decks/${relFile} : propriété "cards" invalide.`);
          } else {
            if (deck.cards.length !== entry.cardCount) {
              errors.push(
                `decks/${relFile} : cardCount incohérent (manifest: ${String(entry.cardCount)}, fichier: ${deck.cards.length})`,
              );
            }
            for (const card of deck.cards) {
              if (!card || typeof card !== 'object') continue;
              for (const field of PRIVATE_CARD_FIELDS) {
                if (Object.hasOwn(card, field) && card[field] !== undefined) {
                  errors.push(
                    `decks/${relFile} : champ privé interdit "${field}" sur la carte ${String(card.id)}`,
                  );
                }
              }
              if (Array.isArray(card.tags)) {
                for (const tag of card.tags) {
                  if (
                    typeof tag === 'string' &&
                    RESERVED_DECK_TAGS.has(tag.trim().toLowerCase())
                  ) {
                    errors.push(
                      `decks/${relFile} : tag réservé interdit "${tag}" sur la carte ${String(card.id)}`,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary,
  };
}

const isMainModule =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);
  const distDir = path.resolve(process.cwd(), 'dist');
  const result = verifyOfflineDist({ distDir, basePath });

  if (result.ok) {
    const maxChunk = result.summary.jsChunks.reduce(
      (max, chunk) => (chunk.bytes > max.bytes ? chunk : max),
      { file: '-', bytes: 0 },
    );
    console.log(
      `[verify:offline] OK (base=${basePath}, precache=${result.summary.precacheCount}, jsChunks=${result.summary.jsChunks.length}, maxJs=${maxChunk.file}:${maxChunk.bytes}B, woff2=${result.summary.woff2Count}, officialDecks=${result.summary.officialDecksCount})`,
    );
    process.exit(0);
  } else {
    console.error(`[verify:offline] ÉCHEC (${result.errors.length} erreur(s)) :`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
}
