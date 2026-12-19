import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { db } from '../db/database';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});
