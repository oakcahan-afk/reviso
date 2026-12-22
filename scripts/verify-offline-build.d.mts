export const MAX_JS_CHUNK_BYTES: number;

export function normalizeBasePath(raw?: string): string;

export function extractPrecacheUrls(swContent: string): string[];

export function findDisallowedExternalUrls(
  content: string,
  kind: 'html' | 'manifest' | 'css' | 'js',
): string[];

export interface OfflineAuditSummary {
  precacheCount: number;
  jsChunks: Array<{ file: string; bytes: number }>;
  woff2Count: number;
  officialDecksCount: number;
}

export interface OfflineAuditResult {
  ok: boolean;
  errors: string[];
  summary: OfflineAuditSummary;
}

export function verifyOfflineDist(options: {
  distDir: string;
  basePath?: string;
  maxJsChunkBytes?: number;
}): OfflineAuditResult;
