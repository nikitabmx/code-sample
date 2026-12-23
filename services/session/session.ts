import { LOCAL_STORAGE_KEYS } from '@/shared/static/app';
import { storageProvider } from '@/shared/utils/localStorage';
import { getBackendUrl } from '@/shared/utils/utils-env-config';

import { BFF_AUTH_PATH, BFF_PREFIX, SESSION_CHANNEL, SESSION_COOKIE } from './session.constants';

const listeners = new Set<() => void>();
let connected = false;
let channel: BroadcastChannel | undefined;

const emit = () => listeners.forEach((listener) => listener());

/** Cookies change outside this tab too: other tabs signal it, and a tab back in view re-reads. */
const connect = () => {
  if (connected || typeof window === 'undefined') return;
  connected = true;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(SESSION_CHANNEL);
    channel.addEventListener('message', emit);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') emit();
  });
  window.addEventListener('pageshow', emit);
};

/** Raw marker cookie value; `undefined` without a session and on the server. */
export const readSessionCookie = (): string | undefined => {
  if (typeof document === 'undefined') return undefined;
  const prefix = `${SESSION_COOKIE}=`;
  const entry = document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix));
  return entry === undefined ? undefined : decodeURIComponent(entry.slice(prefix.length));
};

export const session = {
  isActive: () => readSessionCookie() !== undefined,
  /** Re-read the cookies after a BFF response changed them (sign-in/out, rejected token). */
  notify: () => {
    connect();
    emit();
    channel?.postMessage(null);
  },
  subscribe: (listener: () => void) => {
    connect();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** In the browser every call goes through the same-origin BFF; the server hits the API. */
export const getApiBaseUrl = (): string =>
  typeof window === 'undefined' ? getBackendUrl() : BFF_PREFIX;

/** Moves a token left in localStorage by the pre-BFF client into the httpOnly cookie, once. */
export const adoptLegacyToken = async (): Promise<void> => {
  const token = storageProvider.get(LOCAL_STORAGE_KEYS.AUTH_TOKEN);
  if (!token) return;
  storageProvider.remove(LOCAL_STORAGE_KEYS.AUTH_TOKEN);
  if (session.isActive()) return;

  await fetch(`${BFF_AUTH_PATH}/adopt`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => undefined);
  session.notify();
};
