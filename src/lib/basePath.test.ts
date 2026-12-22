import { describe, expect, test } from 'vitest';
import { DEFAULT_BASE_PATH, normalizeBasePath } from './basePath';

describe('normalizeBasePath', () => {
  test('retourne DEFAULT_BASE_PATH (/reviso/) quand la valeur est absente ou vide', () => {
    expect(DEFAULT_BASE_PATH).toBe('/reviso/');
    expect(normalizeBasePath()).toBe('/reviso/');
    expect(normalizeBasePath(undefined)).toBe('/reviso/');
    expect(normalizeBasePath('')).toBe('/reviso/');
    expect(normalizeBasePath('   ')).toBe('/reviso/');
  });

  test('retourne / pour la racine', () => {
    expect(normalizeBasePath('/')).toBe('/');
    expect(normalizeBasePath('///')).toBe('/');
    expect(normalizeBasePath('  /  ')).toBe('/');
  });

  test('normalise les sous-chemins avec un slash initial et un slash final', () => {
    expect(normalizeBasePath('reviso')).toBe('/reviso/');
    expect(normalizeBasePath('/reviso')).toBe('/reviso/');
    expect(normalizeBasePath('/reviso/')).toBe('/reviso/');
    expect(normalizeBasePath('mon-depot/app')).toBe('/mon-depot/app/');
    expect(normalizeBasePath('  /mon-depot/app///  ')).toBe('/mon-depot/app/');
  });
});
