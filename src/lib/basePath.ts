export const DEFAULT_BASE_PATH = '/reviso/';

/**
 * Normalize a base path so it starts and ends with `/` (or returns `/` for root).
 */
export function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return DEFAULT_BASE_PATH;
  }
  const stripped = trimmed.replace(/^\/+|\/+$/g, '');
  if (!stripped) {
    return '/';
  }
  return `/${stripped}/`;
}
