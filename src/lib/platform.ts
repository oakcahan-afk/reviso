export interface IosInstallHintEnv {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  dismissed: boolean;
}

export function shouldShowIosInstallHint(env: IosInstallHintEnv): boolean {
  if (env.dismissed || env.standalone) {
    return false;
  }

  const isIosDevice = /iPhone|iPad|iPod/i.test(env.userAgent);
  const isIpadDesktopUa =
    /Macintosh/i.test(env.userAgent) && env.maxTouchPoints > 1;

  return isIosDevice || isIpadDesktopUa;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage || typeof storage.persist !== 'function') {
      return false;
    }
    return Boolean(await storage.persist());
  } catch {
    return false;
  }
}
