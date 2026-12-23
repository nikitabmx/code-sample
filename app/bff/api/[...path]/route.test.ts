/** @vitest-environment node */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getProcessEnv } from '@/shared/utils/utils-env-config';

import { POST } from './route';

const BACK_URL = getProcessEnv().NEXT_PUBLIC_BACK_URL;
const SITE_URL = getProcessEnv().NEXT_PUBLIC_SITE_URL;
const fetchMock = vi.fn<typeof fetch>();

const callProxy = (
  path: string[],
  { cookie = '', origin = SITE_URL }: { cookie?: string; origin?: string | null } = {},
) =>
  POST(
    new NextRequest(`${SITE_URL}/bff/api/${path.join('/')}?page=2`, {
      method: 'POST',
      headers: { ...(origin && { origin }), 'content-type': 'application/json', cookie },
      body: JSON.stringify({ perPage: 10 }),
    }),
    { params: Promise.resolve({ path }) },
  );

const sentHeaders = () => new Headers(fetchMock.mock.calls[0]?.[1]?.headers);

describe('/bff/api/[...path]', () => {
  beforeEach(() => {
    getProcessEnv().NEXT_PUBLIC_IS_PRODUCTION = true;
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('проксирует на бэкенд с токеном из httpOnly-куки, без кук сайта', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { id: 1 } }));

    const response = await callProxy(['profile', 'get-me'], { cookie: 'app_token=abc; _ga=1' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { id: 1 } });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BACK_URL}/api/profile/get-me?page=2`);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe('{"perPage":10}');
    expect(sentHeaders().get('x-access-token')).toBe('abc');
    expect(sentHeaders().get('cookie')).toBeNull();
  });

  it('без сессии уходит без токена', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: [] }));

    await callProxy(['v1', 'coins', 'get-list']);

    expect(sentHeaders().get('x-access-token')).toBeNull();
  });

  it('пробрасывает IP клиента и заголовки прокси', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: [] }));

    await POST(
      new NextRequest(`${SITE_URL}/bff/api/v1/coins/get-list`, {
        method: 'POST',
        headers: {
          origin: SITE_URL,
          'x-forwarded-for': '203.0.113.7',
          'cf-connecting-ip': '203.0.113.7',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ path: ['v1', 'coins', 'get-list'] }) },
    );

    expect(sentHeaders().get('x-forwarded-for')).toBe('203.0.113.7');
    expect(sentHeaders().get('cf-connecting-ip')).toBe('203.0.113.7');
  });

  describe('IP клиента для бэкенда', () => {
    const env = getProcessEnv();
    const callWithIp = (headers: Record<string, string>) =>
      POST(
        new NextRequest(`${SITE_URL}/bff/api/v1/coins/get-list`, {
          method: 'POST',
          headers: { origin: SITE_URL, ...headers },
          body: '{}',
        }),
        { params: Promise.resolve({ path: ['v1', 'coins', 'get-list'] }) },
      );

    beforeEach(() => {
      env.BFF_CLIENT_IP_SOURCE_HEADER = 'x-forwarded-for';
      env.BFF_CLIENT_IP_SOURCE_DEPTH = 2;
      env.BFF_CLIENT_IP_BACKEND_HEADER = 'x-app-client-ip';
      fetchMock.mockResolvedValue(Response.json({ data: [] }));
    });

    afterEach(() => {
      env.BFF_CLIENT_IP_SOURCE_HEADER = '';
      env.BFF_CLIENT_IP_SOURCE_DEPTH = 1;
      env.BFF_CLIENT_IP_BACKEND_HEADER = '';
      env.BFF_BACK_INTERNAL_SECRET = '';
      env.BFF_BACK_INTERNAL_URL = '';
    });

    it('берёт адрес по позиции справа: подставленный клиентом слева не проходит', async () => {
      await callWithIp({
        'x-forwarded-for': '1.2.3.4, 203.0.113.7, 160.79.120.40',
        'x-app-client-ip': '1.2.3.4',
      });

      expect(sentHeaders().get('x-app-client-ip')).toBe('203.0.113.7');
    });

    it('сырые x-forwarded-for и x-real-ip в бэкенд больше не уходят', async () => {
      await callWithIp({ 'x-forwarded-for': '203.0.113.7, 160.79.120.40', 'x-real-ip': '9.9.9.9' });

      expect(sentHeaders().get('x-forwarded-for')).toBeNull();
      expect(sentHeaders().get('x-real-ip')).toBeNull();
    });

    it('цепочка короче ожидаемой — заголовок не ставится', async () => {
      await callWithIp({ 'x-forwarded-for': '203.0.113.7', 'x-app-client-ip': '1.2.3.4' });

      expect(sentHeaders().get('x-app-client-ip')).toBeNull();
    });

    it('секрет и внутренний адрес бэкенда берутся из окружения', async () => {
      env.BFF_BACK_INTERNAL_SECRET = 'shared-secret';
      env.BFF_BACK_INTERNAL_URL = 'http://backend.internal:3000';

      await callWithIp({ 'x-forwarded-for': '203.0.113.7, 160.79.120.40' });

      expect(fetchMock.mock.calls[0]?.[0]).toBe(
        'http://backend.internal:3000/api/v1/coins/get-list',
      );
      expect(sentHeaders().get('x-bff-back-internal-secret')).toBe('shared-secret');
    });

    it('без настроек секрет и заголовок клиента в бэкенд не уходят', async () => {
      env.BFF_CLIENT_IP_SOURCE_HEADER = '';
      env.BFF_CLIENT_IP_BACKEND_HEADER = '';

      await callWithIp({ 'x-app-client-ip': '1.2.3.4', 'x-bff-back-internal-secret': 'guess' });

      expect(sentHeaders().get('x-app-client-ip')).toBeNull();
      expect(sentHeaders().get('x-bff-back-internal-secret')).toBeNull();
    });
  });

  it('язык клиента сводит к локалям сайта: другой язык на бэкенд не уходит', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: [] }));

    await POST(
      new NextRequest(`${SITE_URL}/bff/api/v1/coins/get-list`, {
        method: 'POST',
        headers: { origin: SITE_URL, 'accept-language': 'de-DE,de;q=0.9' },
        body: '{}',
      }),
      { params: Promise.resolve({ path: ['v1', 'coins', 'get-list'] }) },
    );

    expect(sentHeaders().get('accept-language')).toBe('en');
  });

  it('на 401 по отправленному токену снимает сессионные куки', async () => {
    fetchMock.mockResolvedValue(Response.json({ message: 'UNAUTHORIZED' }, { status: 401 }));

    const response = await callProxy(['profile', 'get-me'], { cookie: 'app_token=stale' });
    const cookies = response.headers.getSetCookie();

    expect(response.status).toBe(401);
    expect(cookies.some((cookie) => cookie.startsWith('app_token=;'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('app_session=;'))).toBe(true);
  });

  it('закрывает auth/*: такие ответы несут токен', async () => {
    const response = await callProxy(['auth', 'token-check'], { cookie: 'app_token=abc' });

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('путь не из списка — 404 без запроса в бэкенд', async () => {
    const closed = [
      ['..', 'admin'],
      ['export'],
      ['claims', 'create'],
      ['withdraws', 'create'],
      ['user-api-keys', 'retrieve'],
      ['profile', 'password', 'update'],
      ['profile'],
      ['profile', 'get-me', 'x'],
      ['Profile', 'Get-Me'],
      ['claims-test', 'db', 'status-update'],
    ];
    for (const path of closed) expect((await callProxy(path)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('тестовые ручки открыты только на непродовом стенде', async () => {
    getProcessEnv().NEXT_PUBLIC_IS_PRODUCTION = false;
    fetchMock.mockResolvedValue(Response.json({ message: 'ok' }));

    expect((await callProxy(['claims-test', 'db', 'status-update'])).status).toBe(200);
  });

  it('отклоняет чужой Origin и запрос без Origin', async () => {
    const path = ['profile', 'get-me'];
    expect((await callProxy(path, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await callProxy(path, { origin: null })).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('недоступный бэкенд — 502', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    expect((await callProxy(['v1', 'coins', 'get-list'])).status).toBe(502);
  });
});
