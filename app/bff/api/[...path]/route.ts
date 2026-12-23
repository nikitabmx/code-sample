import { type NextRequest, NextResponse } from 'next/server';

import {
  callBackend,
  clearSessionCookies,
  isAllowedApiPath,
  isForeignOrigin,
  jsonError,
  readToken,
} from '@/services/bff';
import type { BFF_APP_ROUTES } from '@/services/bff/bff.constants';

/**
 * Same-origin proxy to the backend reads in `BFF_API_PATHS`, with the token from the httpOnly
 * cookie; writes and auth are Server Actions. A 401/403 for a sent token drops the session.
 */
export async function POST(
  request: NextRequest,
  { params }: RouteContext<typeof BFF_APP_ROUTES.API>,
) {
  if (isForeignOrigin(request)) return jsonError(403, 'Forbidden');

  const path = `/${(await params).path.join('/')}`;
  if (!isAllowedApiPath(path)) return jsonError(404, 'Not found');

  const token = readToken(request);
  const res = await callBackend(path, {
    request,
    token,
    body: await request.text(),
    search: request.nextUrl.search,
  }).catch(() => undefined);
  if (!res) return jsonError(502, 'Bad gateway');

  const response = new NextResponse(res.body, {
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' },
  });
  if (token && (res.status === 401 || res.status === 403)) clearSessionCookies(response);
  return response;
}
