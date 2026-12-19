/** Génère un identifiant UUID v4 unique. */
export function newId(): string {
  return crypto.randomUUID();
}

/** Retourne l'horodatage courant au format ISO 8601. */
export function nowIso(): string {
  return new Date().toISOString();
}
