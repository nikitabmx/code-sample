import { afterEach, describe, expect, it, vi } from 'vitest';

import { getProcessEnv } from '@/shared/utils/utils-env-config';

import { getApiBaseUrl, readSessionCookie, session } from './session';
import { BFF_PREFIX, SESSION_CHANNEL } from './session.constants';

describe('readSessionCookie', () => {
  afterEach(() => {
    document.cookie = 'app_session=; max-age=0; path=/';
  });

  it('без куки-маркера сессии нет', () => {
    expect(readSessionCookie()).toBeUndefined();
    expect(session.isActive()).toBe(false);
  });

  it('декодирует маркер, который BFF кладёт через encodeURIComponent', () => {
    document.cookie = 'app_session=%D0%9D; path=/';

    expect(readSessionCookie()).toBe('Н');
    expect(session.isActive()).toBe(true);
  });
});

describe('getApiBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('в браузере всегда BFF — даже без сессии, api-домен браузеру не нужен', () => {
    expect(session.isActive()).toBe(false);
    expect(getApiBaseUrl()).toBe(BFF_PREFIX);
  });

  it('на сервере ходит в API напрямую', () => {
    vi.stubGlobal('window', undefined);

    expect(getApiBaseUrl()).toBe(getProcessEnv().NEXT_PUBLIC_BACK_URL);
  });
});

describe('синхронизация между вкладками', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('notify сообщает другим вкладкам через BroadcastChannel', async () => {
    const otherTab = new BroadcastChannel(SESSION_CHANNEL);
    const received = new Promise((resolve) => {
      otherTab.addEventListener('message', resolve, { once: true });
    });

    session.notify();

    await expect(received).resolves.toBeDefined();
    otherTab.close();
  });

  it('сообщение из другой вкладки перечитывает сессию', async () => {
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    const otherTab = new BroadcastChannel(SESSION_CHANNEL);

    otherTab.postMessage(null);

    await vi.waitFor(() => expect(listener).toHaveBeenCalled());
    unsubscribe();
    otherTab.close();
  });

  it('возврат на вкладку перечитывает куку, уход с неё — нет', () => {
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    const visibility = vi.spyOn(document, 'visibilityState', 'get');

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(listener).not.toHaveBeenCalled();

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
  });
});
