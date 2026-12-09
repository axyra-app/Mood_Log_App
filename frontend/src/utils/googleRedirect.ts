const PRODUCTION_HOST = 'mood-log-app-main.vercel.app';
const PRODUCTION_PROJECT = 'mood-log-app-01';

export function shouldUseIosGoogleRedirect(options: {
  enabled: unknown;
  protocol: string;
  hostname: string;
  projectId: string;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
}): boolean {
  const ios = /iPhone|iPad|iPod/.test(options.userAgent)
    || (options.platform === 'MacIntel' && options.maxTouchPoints > 1);
  return options.enabled === 'true' && options.protocol === 'https:'
    && options.hostname === PRODUCTION_HOST && options.projectId === PRODUCTION_PROJECT
    && options.standalone && ios;
}

const pendingRedirectKey = 'mood-log-google-redirect-start';
const validForMs = 15 * 60 * 1000;

export function markGoogleRedirect(storage: Storage): void {
  storage.setItem(pendingRedirectKey, String(Date.now()));
}

export function clearGoogleRedirect(storage: Storage): void {
  try { storage.removeItem(pendingRedirectKey); } catch { /* The timestamp expires automatically. */ }
}

export function consumeGoogleRedirect(storage: Storage): boolean {
  try {
    const started = Number(storage.getItem(pendingRedirectKey));
    storage.removeItem(pendingRedirectKey);
    const age = Date.now() - started;
    return started > 0 && age >= 0 && age < validForMs;
  } catch { return false; }
}
