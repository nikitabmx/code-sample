/** @vitest-environment node */
import { NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getProcessEnv } from '@/shared/utils/utils-env-config';

import {
  callBackend,
  clearSessionCookies,
  extractToken,
  isForeignOrigin,
  pickSiteLanguage,
  setSessionCookies,
} from './bff';

const SITE_URL = getProcessEnv().NEXT_PUBLIC_SITE_URL;
const LOCAL = { host: 'localhost:3000', origin: 'http://localhost:3000' };

const request = (headers: Record<string, string>) =>
  new Request(`${SITE_URL}/bff/api/x`, { method: 'POST', headers });

describe('isForeignOrigin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('пропускает запрос с Origin сайта из NEXT_PUBLIC_SITE_URL', () => {
    expect(isForeignOrigin(request({ origin: SITE_URL }))).toBe(false);
  });

  it('отклоняет запрос без Origin: браузер шлёт его на каждый POST', () => {
    expect(isForeignOrigin(request({}))).toBe(true);
  });

  it('вне production пускает собственный хост (localhost)', () => {
    expect(isForeignOrigin(request(LOCAL))).toBe(false);
  });

  it('в production верит только NEXT_PUBLIC_SITE_URL', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(isForeignOrigin(request(LOCAL))).toBe(true);
    expect(isForeignOrigin(request({ origin: SITE_URL }))).toBe(false);
  });

  it('отклоняет чужой и битый Origin', () => {
    expect(isForeignOrigin(request({ origin: 'https://evil.example' }))).toBe(true);
    expect(isForeignOrigin(request({ origin: 'null' }))).toBe(true);
  });
});

describe('pickSiteLanguage', () => {
  it('берёт самый приоритетный язык сайта из списка клиента', () => {
    expect(pickSiteLanguage('ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
    expect(pickSiteLanguage('de-DE,de;q=0.9,es;q=0.7,en;q=0.8')).toBe('en');
    expect(pickSiteLanguage('ES')).toBe('es');
  });

  it('чужой, отключённый (q=0) или пустой язык — язык по умолчанию', () => {
    expect(pickSiteLanguage('de-DE,fr;q=0.5')).toBe('en');
    expect(pickSiteLanguage('ru;q=0,de')).toBe('en');
    expect(pickSiteLanguage('*')).toBe('en');
    expect(pickSiteLanguage(null)).toBe('en');
  });
});

describe('callBackend: заголовки клиента', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const env = getProcessEnv();
  const { BFF_BACK_INTERNAL_SECRET: initialSecret } = env;

  const sentHeaders = async (headers: Record<string, string>, contentType?: string) => {
    await callBackend('/claims/create', {
      request: { headers: new Headers(headers) },
      contentType,
    });
    return new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
  };

  beforeEach(() => {
    env.BFF_BACK_INTERNAL_SECRET = '';
    fetchMock.mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    env.BFF_BACK_INTERNAL_SECRET = initialSecret;
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('передаёт все заголовки клиента, включая IP и страну обоих прокси', async () => {
    const client = {
      'user-agent': 'browser',
      referer: 'https://app.example/claim',
      'x-forwarded-for': '203.0.113.7, 160.79.120.40',
      'x-real-ip': '203.0.113.7',
      'cf-connecting-ip': '203.0.113.7',
      'cf-ipcountry': 'DE',
      'http-sw-ipcountry': 'IT',
      'http-sw-ja4h': 'fingerprint',
    };
    const headers = await sentHeaders(client);

    Object.entries(client).forEach(([name, value]) => expect(headers.get(name)).toBe(value));
  });

  it('не передаёт заголовки соединения, cookie, чужие токены и секреты', async () => {
    const blocked = [
      'accept-encoding',
      'connection',
      'content-encoding',
      'content-length',
      'expect',
      'keep-alive',
      'te',
      'trailer',
      'transfer-encoding',
      'upgrade',
      'cookie',
      'x-access-token',
      'x-user-api-key',
      'x-system-api-secret',
      'x-bff-back-internal-secret',
      'next-action',
      'rsc',
      'x-middleware-subrequest',
      'x-nextjs-data',
    ];
    const headers = await sentHeaders(Object.fromEntries(blocked.map((name) => [name, '1'])));

    blocked.forEach((name) => expect(headers.get(name)).toBeNull());
  });

  it('content-type и язык задаёт сам BFF', async () => {
    const headers = await sentHeaders(
      { 'content-type': 'text/plain', 'accept-language': 'ru-RU,ru;q=0.9' },
      'application/json',
    );

    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('accept-language')).toBe('ru');
  });
});

describe('extractToken', () => {
  it('вырезает xAccessToken из ответа и сохраняет остальное', () => {
    expect(extractToken({ data: { xAccessToken: 'secret', id: 1 }, message: 'ok' })).toEqual({
      token: 'secret',
      body: { data: { id: 1 }, message: 'ok' },
    });
  });

  it('ответ без токена возвращает как есть', () => {
    const body = { message: 'INVALID_CREDENTIALS' };
    expect(extractToken(body)).toEqual({ body });
  });
});

describe('session cookies', () => {
  it('токен — httpOnly, маркер читается скриптом', () => {
    const response = NextResponse.json({});
    setSessionCookies(response, 'secret', 'n');
    const [token, marker] = response.headers.getSetCookie();

    expect(token).toMatch(/^app_token=secret;/);
    expect(token).toMatch(/HttpOnly/i);
    expect(token).toMatch(/SameSite=lax/i);
    expect(token).toMatch(/Path=\//);
    expect(marker).toMatch(/^app_session=n;/);
    expect(marker).not.toMatch(/HttpOnly/i);
  });

  it('сброс просрочивает обе куки', () => {
    const response = NextResponse.json({});
    clearSessionCookies(response);
    const cookies = response.headers.getSetCookie();

    expect(cookies).toHaveLength(2);
    cookies.forEach((cookie) => expect(cookie).toMatch(/Max-Age=0/));
  });
});
