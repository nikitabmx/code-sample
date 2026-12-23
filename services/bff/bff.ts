import { cookies, headers } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';

import { HEADER_TOKEN } from '@/services/api-client/constants';
import type { ActionReply } from '@/services/fetch-client';
import { isSupportedLocale, type Locale, toSupportedLocale } from '@/services/i18n';
import {
  SESSION_ANONYMOUS_SIGN,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SEC,
  TOKEN_COOKIE,
} from '@/services/session/session.constants';
import { getBackendUrl, getProcessEnv } from '@/shared/utils/utils-env-config';

import {
  BACKEND_TIMEOUT_MS,
  BFF_API_PATHS,
  BFF_DEV_API_PATHS,
  BFF_LOGOUT_PATH,
  BLOCKED_HEADERS,
  HEADER_INTERNAL_KEY,
  NEXT_INTERNAL_HEADER,
  RAW_IP_HEADERS,
} from './bff.constants';
import type {
  BffActionPath,
  BffBackendPath,
  BffPagePath,
  BffProxyPath,
  BffSignInPath,
} from './bff.types';

const cookieOptions = {
  path: '/',
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: SESSION_MAX_AGE_SEC,
} as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const jsonError = (status: number, message: string) =>
  NextResponse.json({ message }, { status });

/**
 * CSRF guard: a request must carry the Origin of the site in `NEXT_PUBLIC_SITE_URL` (browsers
 * always send it on POST). Outside production the request's own host is accepted too.
 */
export const isForeignOrigin = (request: Request): boolean => {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return true;
  }
  if (originUrl.origin === new URL(getProcessEnv().NEXT_PUBLIC_SITE_URL).origin) return false;
  return process.env.NODE_ENV === 'production' || originUrl.host !== request.headers.get('host');
};

const allowedPaths = new Set<string>(
  Object.values(BFF_API_PATHS).flatMap((group) => Object.values(group)),
);
const devPaths = new Set<string>(Object.values(BFF_DEV_API_PATHS));

/** Whether the browser may reach this backend path (`/claims/create`) through `/bff/api/*`. */
export const isAllowedApiPath = (path: string): path is BffProxyPath =>
  allowedPaths.has(path) || (!getProcessEnv().NEXT_PUBLIC_IS_PRODUCTION && devPaths.has(path));

export const readToken = (request: NextRequest): string | undefined =>
  request.cookies.get(TOKEN_COOKIE)?.value;

/** The client's most preferred site locale from `accept-language`; none of them — the default. */
export const pickSiteLanguage = (header: string | null): Locale => {
  const ranked = (header ?? '')
    .split(',')
    .map((entry) => {
      const [tag = '', ...params] = entry.split(';').map((part) => part.trim());
      const quality = params.find((param) => param.startsWith('q='));
      return { lang: tag.split('-')[0]?.toLowerCase(), q: quality ? Number(quality.slice(2)) : 1 };
    })
    .filter(({ q }) => q > 0)
    .sort((a, b) => b.q - a.q);
  return toSupportedLocale(ranked.find(({ lang }) => isSupportedLocale(lang))?.lang);
};

/** Source of the client hints: a route `Request` or `{ headers: await headers() }`. */
type HeaderSource = { headers: Pick<Headers, 'get' | 'entries'> };

interface BackendCall {
  request: HeaderSource;
  /** Overrides the client's content-type: a Server Action arrives as `text/plain`. */
  contentType?: string;
  token?: string;
  body?: string;
  search?: string;
}

/**
 * The client IP as our ingress wrote it: the Nth address from the right of the source header
 * (the left end is the client's own). `undefined` when the backend header is not configured.
 */
const readClientIp = (request: HeaderSource): { header: string; ip?: string } | undefined => {
  const {
    BFF_CLIENT_IP_SOURCE_HEADER: source,
    BFF_CLIENT_IP_SOURCE_DEPTH: depth,
    BFF_CLIENT_IP_BACKEND_HEADER: header,
  } = getProcessEnv();
  if (!source || !header) return undefined;

  const addresses = (request.headers.get(source) ?? '')
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean);
  return { header, ip: addresses.at(-depth) };
};

const isForwardedHeader = (name: string, hasOwnIpHeader: boolean) => {
  if (BLOCKED_HEADERS.has(name) || NEXT_INTERNAL_HEADER.test(name)) return false;
  if (name === getProcessEnv().BFF_CLIENT_IP_BACKEND_HEADER.toLowerCase()) return false;
  return !(hasOwnIpHeader && RAW_IP_HEADERS.has(name));
};

/** POSTs to `<BACK_URL>/api<path>` with the client's headers and the token; site cookies stay here. */
export const callBackend = (
  path: BffBackendPath,
  { request, token, body, search = '', contentType }: BackendCall,
) => {
  const headers = new Headers();
  const clientIp = readClientIp(request);
  const requestHeaderList = request.headers.entries();
  for (const [name, value] of requestHeaderList) {
    if (isForwardedHeader(name, Boolean(clientIp))) headers.set(name, value);
  }
  headers.set(
    'content-type',
    contentType ?? request.headers.get('content-type') ?? 'application/json',
  );
  headers.set('accept-language', pickSiteLanguage(request.headers.get('accept-language')));
  if (clientIp?.ip) headers.set(clientIp.header, clientIp.ip);

  const { BFF_BACK_INTERNAL_SECRET: internalKey } = getProcessEnv();
  if (internalKey) headers.set(HEADER_INTERNAL_KEY, internalKey);
  if (token) headers.set(HEADER_TOKEN, token);

  return fetch(`${getBackendUrl()}/api${path}${search}`, {
    method: 'POST',
    headers,
    body,
    cache: 'no-store',
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  });
};

/** GET proxy to the backend Swagger (`/api/swagger<path>`): no token, no client headers. */
export const proxySwagger = async (path: string) => {
  const res = await fetch(`${getBackendUrl()}/api/swagger${path}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  }).catch(() => undefined);
  if (!res) return jsonError(502, 'Bad gateway');

  return new NextResponse(res.body, {
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' },
  });
};

type CookieSink = { cookies: Pick<NextResponse['cookies'], 'set'> };

/** `response` is a `NextResponse` or, in a Server Action, `{ cookies: await cookies() }`. */
export const setSessionCookies = (response: CookieSink, token: string, sign: string) => {
  response.cookies.set(TOKEN_COOKIE, token, { ...cookieOptions, httpOnly: true });
  response.cookies.set(SESSION_COOKIE, sign, cookieOptions);
};

export const clearSessionCookies = (response: CookieSink) => {
  response.cookies.set(TOKEN_COOKIE, '', { ...cookieOptions, httpOnly: true, maxAge: 0 });
  response.cookies.set(SESSION_COOKIE, '', { ...cookieOptions, maxAge: 0 });
};

/** Splits the backend token out of an auth response so it never reaches the browser. */
export const extractToken = (body: unknown): { token?: string; body: unknown } => {
  if (!isRecord(body) || !isRecord(body.data) || typeof body.data.xAccessToken !== 'string') {
    return { body };
  }
  const { xAccessToken, ...data } = body.data;
  return { token: xAccessToken, body: { ...body, data } };
};

/** Avatar letter from the profile; `null` when the backend rejects the token. */
export const fetchSessionSign = async (
  request: HeaderSource,
  token: string,
): Promise<string | null> => {
  const res = await callBackend(BFF_API_PATHS.PROFILE.GET_ME, { request, token }).catch(
    () => undefined,
  );
  if (res?.status === 401 || res?.status === 403) return null;

  const body: unknown = await res?.json().catch(() => undefined);
  const profile = isRecord(body) && isRecord(body.data) ? body.data : {};
  const name = [profile.login, profile.email].find(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
  /** By code point: a lone surrogate from an emoji would break the cookie serializer. */
  return (name && Array.from(name)[0]) ?? SESSION_ANONYMOUS_SIGN;
};

const JSON_CONTENT_TYPE = 'application/json';
const BAD_GATEWAY: ActionReply = { status: 502, body: { message: 'Bad gateway' } };

/**
 * Backend call for server code serving a visitor: client hints (the IP) from `headers()`.
 * Never writes cookies, so a dynamic page may call it while rendering.
 */
export const callBackendFromPage = async (
  path: BffPagePath,
  payload?: unknown,
  token?: string,
): Promise<ActionReply> => {
  const res = await callBackend(path, {
    request: { headers: await headers() },
    token,
    body: JSON.stringify(payload),
    contentType: JSON_CONTENT_TYPE,
  }).catch(() => undefined);
  if (!res) return BAD_GATEWAY;

  return { status: res.status, body: await res.json().catch(() => undefined) };
};

/** `callBackendFromPage` for a Server Action: with the session token; a 401/403 drops the session. */
export const callBackendFromAction = async (
  path: BffActionPath,
  payload?: unknown,
): Promise<ActionReply> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOKEN_COOKIE)?.value;

  const reply = await callBackendFromPage(path, payload, token);
  if (token && (reply.status === 401 || reply.status === 403)) {
    clearSessionCookies({ cookies: cookieStore });
  }
  return reply;
};

/** Sign-in/up for a Server Action: the returned token becomes the session cookies. */
export const signInFromAction = async (
  path: BffSignInPath,
  payload: unknown,
): Promise<ActionReply> => {
  const request = { headers: await headers() };
  const res = await callBackend(path, {
    request,
    body: JSON.stringify(payload),
    contentType: JSON_CONTENT_TYPE,
  }).catch(() => undefined);
  if (!res) return BAD_GATEWAY;

  const { token, body } = extractToken(await res.json().catch(() => ({})));
  if (res.ok && token) {
    const sign = (await fetchSessionSign(request, token)) ?? SESSION_ANONYMOUS_SIGN;
    setSessionCookies({ cookies: await cookies() }, token, sign);
  }
  return { status: res.status, body };
};

/** Ends the backend session (best effort) and always drops the session cookies. */
export const logoutFromAction = async (): Promise<ActionReply> => {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  const token = cookieStore.get(TOKEN_COOKIE)?.value;
  if (token) {
    await callBackend(BFF_LOGOUT_PATH, {
      request: { headers: headerList },
      token,
      contentType: JSON_CONTENT_TYPE,
    }).catch(() => undefined);
  }
  clearSessionCookies({ cookies: cookieStore });
  return { status: 200, body: { data: null } };
};
