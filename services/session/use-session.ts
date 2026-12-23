'use client';
import { useSyncExternalStore } from 'react';

import { readSessionCookie, session } from './session';
import { SESSION_ANONYMOUS_SIGN, SESSION_STATUS } from './session.constants';
import type { SessionStatus } from './session.types';

const getServerSnapshot = () => null;

const toStatus = (marker: string | null | undefined): SessionStatus => {
  if (marker === null) return SESSION_STATUS.UNKNOWN;
  return marker === undefined ? SESSION_STATUS.GUEST : SESSION_STATUS.USER;
};

/** Session state from the BFF marker cookie — synchronous, no request; `unknown` while hydrating. */
export const useSession = () => {
  const marker = useSyncExternalStore<string | null | undefined>(
    session.subscribe,
    readSessionCookie,
    getServerSnapshot,
  );
  const status = toStatus(marker);

  return {
    status,
    isAuthenticated: status === SESSION_STATUS.USER,
    userSign: typeof marker === 'string' && marker !== SESSION_ANONYMOUS_SIGN ? marker : undefined,
  };
};
