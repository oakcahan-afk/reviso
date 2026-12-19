import { describe, expect, test, vi } from 'vitest';
import { requestPersistentStorage, shouldShowIosInstallHint } from './platform';

const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const ipadOS =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

describe('shouldShowIosInstallHint', () => {
  test.each([
    [
      'iPhone Safari non installé',
      { userAgent: iphone, maxTouchPoints: 5, standalone: false, dismissed: false },
      true,
    ],
    [
      'iPadOS (UA Macintosh + tactile)',
      { userAgent: ipadOS, maxTouchPoints: 5, standalone: false, dismissed: false },
      true,
    ],
    [
      'Mac de bureau',
      { userAgent: ipadOS, maxTouchPoints: 0, standalone: false, dismissed: false },
      false,
    ],
    [
      'iPhone installé',
      { userAgent: iphone, maxTouchPoints: 5, standalone: true, dismissed: false },
      false,
    ],
    [
      "masqué par l'utilisateur",
      { userAgent: iphone, maxTouchPoints: 5, standalone: false, dismissed: true },
      false,
    ],
  ])('shouldShowIosInstallHint — %s', (_l, env, out) => {
    expect(shouldShowIosInstallHint(env)).toBe(out);
  });
});

describe('requestPersistentStorage', () => {
  test('retourne true quand navigator.storage.persist() résout à true', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist },
    });

    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).toHaveBeenCalledOnce();
  });

  test('retourne false quand navigator.storage.persist est indisponible', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });

    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  test('retourne false quand navigator.storage.persist() rejette', async () => {
    const persist = vi.fn().mockRejectedValue(new Error('not allowed'));
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist },
    });

    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});
