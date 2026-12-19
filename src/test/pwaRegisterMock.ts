import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { vi } from 'vitest';

export type { RegisterSWOptions };

let mockNeedRefresh = false;
let mockOfflineReady = false;
const listeners = new Set<() => void>();

export const updateServiceWorkerMock = vi
  .fn<(reloadPage?: boolean) => Promise<void>>()
  .mockResolvedValue(undefined);

export function setMockNeedRefresh(value: boolean) {
  mockNeedRefresh = value;
  for (const listener of listeners) {
    listener();
  }
}

export function setMockOfflineReady(value: boolean) {
  mockOfflineReady = value;
  for (const listener of listeners) {
    listener();
  }
}

export function resetPwaRegisterMock() {
  mockNeedRefresh = false;
  mockOfflineReady = false;
  updateServiceWorkerMock.mockClear();
  updateServiceWorkerMock.mockResolvedValue(undefined);
  for (const listener of listeners) {
    listener();
  }
}

export function useRegisterSW(_options?: RegisterSWOptions): {
  needRefresh: [boolean, Dispatch<SetStateAction<boolean>>];
  offlineReady: [boolean, Dispatch<SetStateAction<boolean>>];
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
} {
  const [needRefresh, setNeedRefresh] = useState(mockNeedRefresh);
  const [offlineReady, setOfflineReady] = useState(mockOfflineReady);

  useEffect(() => {
    const sync = () => {
      setNeedRefresh(mockNeedRefresh);
      setOfflineReady(mockOfflineReady);
    };
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker: updateServiceWorkerMock,
  };
}
