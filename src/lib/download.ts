/**
 * Normalise une chaîne en nom de fichier sûr (minuscules, sans accents ni caractères spéciaux).
 */
export function slugifyFilename(value: string): string {
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'reviso';
}

/**
 * Déclenche le téléchargement local d'un contenu textuel sous forme de fichier.
 */
export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * Sérialise une valeur en JSON formaté et déclenche son téléchargement local.
 */
export function downloadJsonFile(filename: string, data: unknown): void {
  downloadTextFile(
    filename,
    JSON.stringify(data, null, 2),
    'application/json;charset=utf-8',
  );
}
