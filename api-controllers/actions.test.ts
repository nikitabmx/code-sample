/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { callBackendFromPage } from '@/services/bff';
import { getProcessEnv } from '@/shared/utils/utils-env-config';

import {
  createClaimAction,
  exportClaimsAction,
  logoutAction,
  patchApiKeyAction,
  signInAction,
  signUpAction,
} from './actions';

const BACK_URL = getProcessEnv().NEXT_PUBLIC_BACK_URL;
const fetchMock = vi.fn<typeof fetch>();
const cookieJar = new Map<string, string>();
const setCookie = vi.fn();

vi.mock('next/headers', () => ({
  /** A Server Action request: the body is `text/plain`, whatever the payload is. */
  headers: async () =>
    new Headers({ 'content-type': 'text/plain;charset=UTF-8', 'x-forwarded-for': '203.0.113.7' }),
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined),
    set: setCookie,
  }),
}));

const sent = (call = 0) => ({
  url: fetchMock.mock.calls[call]?.[0],
  body: fetchMock.mock.calls[call]?.[1]?.body,
  headers: new Headers(fetchMock.mock.calls[call]?.[1]?.headers),
});

describe('server actions', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCookie.mockReset();
    cookieJar.clear();
  });

  it('заявка уходит на бэкенд как JSON, с токеном из куки и IP клиента', async () => {
    cookieJar.set('app_token', 'abc');
    fetchMock.mockResolvedValue(Response.json({ claimId: 'c-1' }));

    const reply = await createClaimAction({ rateCalcId: 'r', withdrawAddress: 'a' });

    expect(reply).toEqual({ status: 200, body: { claimId: 'c-1' } });
    expect(sent().url).toBe(`${BACK_URL}/api/claims/create`);
    expect(sent().body).toBe('{"rateCalcId":"r","withdrawAddress":"a"}');
    expect(sent().headers.get('content-type')).toBe('application/json');
    expect(sent().headers.get('x-access-token')).toBe('abc');
    expect(sent().headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('the claims export goes to its single back path with the session token', async () => {
    cookieJar.set('app_token', 'abc');
    fetchMock.mockResolvedValue(Response.json({ url: 'https://files.example/x', fileName: 'x' }));

    const reply = await exportClaimsAction({
      dateFrom: '2026-12-01T00:00:00.000Z',
      dateTo: '2026-12-21T00:00:00.000Z',
      targetBy: 'MY_OWN',
      statusList: ['FINISH'],
    });

    expect(reply).toEqual({
      status: 200,
      body: { url: 'https://files.example/x', fileName: 'x' },
    });
    expect(sent().url).toBe(`${BACK_URL}/api/export/claims/get-list`);
    expect(sent().headers.get('x-access-token')).toBe('abc');
  });

  it('серверная страница читает заявку с IP посетителя и без токена из куки', async () => {
    cookieJar.set('app_token', 'abc');
    fetchMock.mockResolvedValue(Response.json({ claimId: 'c-1' }));

    const reply = await callBackendFromPage('/claims/get-one', { claimId: 'c-1' });

    expect(reply).toEqual({ status: 200, body: { claimId: 'c-1' } });
    expect(sent().url).toBe(`${BACK_URL}/api/claims/get-one`);
    expect(sent().body).toBe('{"claimId":"c-1"}');
    expect(sent().headers.get('content-type')).toBe('application/json');
    expect(sent().headers.get('x-forwarded-for')).toBe('203.0.113.7');
    expect(sent().headers.get('x-access-token')).toBeNull();
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('401 по отправленному токену снимает сессионные куки', async () => {
    cookieJar.set('app_token', 'stale');
    fetchMock.mockResolvedValue(Response.json({ message: 'UNAUTHORIZED' }, { status: 401 }));

    const reply = await createClaimAction({ rateCalcId: 'r', withdrawAddress: 'a' });

    expect(reply.status).toBe(401);
    expect(setCookie.mock.calls.map(([name, value]) => [name, value])).toEqual([
      ['app_token', ''],
      ['app_session', ''],
    ]);
  });

  it('недоступный бэкенд — 502', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    expect((await createClaimAction({ rateCalcId: 'r', withdrawAddress: 'a' })).status).toBe(502);
  });

  it('вход кладёт токен в httpOnly-куку и не отдаёт его в теле', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ data: { xAccessToken: 'secret' }, message: 'ok' }))
      .mockResolvedValueOnce(Response.json({ data: { login: 'nikita' } }));

    const reply = await signInAction({ email: 'n@example.com', password: 'pass' });

    expect(reply).toEqual({ status: 200, body: { data: {}, message: 'ok' } });
    expect(sent().url).toBe(`${BACK_URL}/api/auth/signin`);
    expect(sent().headers.get('content-type')).toBe('application/json');
    expect(sent(1).headers.get('x-access-token')).toBe('secret');
    expect(setCookie).toHaveBeenCalledWith(
      'app_token',
      'secret',
      expect.objectContaining({ httpOnly: true }),
    );
    expect(setCookie).toHaveBeenCalledWith('app_session', 'n', expect.anything());
  });

  it('ошибка входа: статус и тело бэкенда, без кук', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: 'INVALID_CREDENTIALS' }, { status: 400 }),
    );

    const reply = await signInAction({ email: 'n@example.com', password: 'bad' });

    expect(reply).toEqual({ status: 400, body: { message: 'INVALID_CREDENTIALS' } });
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('вызов без аргументов отвечает 400 и не доходит до бэкенда', async () => {
    // @ts-expect-error — так экшен вызывает не наш клиент, а произвольный POST на адрес страницы
    expect(await signInAction()).toEqual({ status: 400, body: { message: 'Bad request' } });
    // @ts-expect-error — то же
    expect((await signUpAction()).status).toBe(400);
    // @ts-expect-error — то же
    expect((await patchApiKeyAction(null)).status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('выход снимает куки, даже если бэкенд недоступен', async () => {
    cookieJar.set('app_token', 'abc');
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    expect((await logoutAction()).status).toBe(200);
    expect(sent().url).toBe(`${BACK_URL}/api/auth/logout`);
    expect(setCookie).toHaveBeenCalledTimes(2);
  });
});
