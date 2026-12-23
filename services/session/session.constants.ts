/** httpOnly cookie with the backend access token — only the BFF on the Next server reads it. */
export const TOKEN_COOKIE = 'app_token';
/** Script-readable marker set next to the token; holds the header avatar letter. */
export const SESSION_COOKIE = 'app_session';
/** Marker value when the user's login/email is unknown. */
export const SESSION_ANONYMOUS_SIGN = '1';
export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60;
/** BroadcastChannel name: a sign-in/out in one tab makes the other tabs re-read the marker. */
export const SESSION_CHANNEL = 'app_session';

/** `unknown` until hydration: static pages can't know the session on the server. */
export const SESSION_STATUS = {
  UNKNOWN: 'unknown',
  GUEST: 'guest',
  USER: 'user',
} as const;

/** Same-origin BFF: `/bff/api/*` proxies backend reads, `/bff/auth/adopt` moves a legacy token. */
export const BFF_PREFIX = '/bff';
export const BFF_AUTH_PATH = `${BFF_PREFIX}/auth`;
