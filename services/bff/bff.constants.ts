/** Carries `BFF_BACK_INTERNAL_SECRET`: the backend trusts the client-IP header only with it. */
export const HEADER_INTERNAL_KEY = 'x-bff-back-internal-secret';

/** Client headers that never reach the backend: this connection's own, the session and secrets. */
export const BLOCKED_HEADERS = new Set([
  'accept-encoding',
  'connection',
  'content-encoding',
  'content-length',
  'expect',
  'host',
  'keep-alive',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'cookie',
  'x-access-token',
  'x-user-api-key',
  'x-system-api-secret',
  'x-app-client-ip',
  HEADER_INTERNAL_KEY,
]);

/** Request headers Next.js adds for its own routing. */
export const NEXT_INTERNAL_HEADER = /^(next-|rsc$|x-middleware-|x-nextjs-)/;

/** Passed on as is only while `BFF_CLIENT_IP_*` is not configured; then our own header replaces them. */
export const RAW_IP_HEADERS = new Set(['x-forwarded-for', 'x-real-ip']);

export const BACKEND_TIMEOUT_MS = 15_000;

/**
 * The only backend paths (under `/api`) the browser may reach through `/bff/api/*`. The API
 * controllers take their paths from here, so a new client call has to be listed first.
 * Reads only: everything that changes data is a Server Action (`apiControllers/actions.ts`).
 */
export const BFF_API_PATHS = {
  CLAIMS: {
    GET_ONE: '/claims/get-one',
    IS_EXIST: '/claims/is-exist',
  },
  PAIRS: {
    GET_LIST: '/pairs/get-list',
    RATE_GET_ONE: '/pairs/rate/get-one',
    ADDRESS_VALIDATE: '/pairs/address-validate',
  },
  COINS: {
    GET_LIST: '/v1/coins/get-list',
    MARKET_CHART: '/coins/market/chart',
  },
  INSTRUMENTS: {
    GET_LIST: '/v1/instruments/get-list',
  },
  NETWORKS: {
    GET_LIST: '/v1/networks/get-list',
  },
  STATS: {
    MAIN_GET_ONE: '/stats/main/get-one',
  },
  PROFILE: {
    GET_ME: '/profile/get-me',
    CLAIMS_GET_LIST: '/profile/claims/get-list',
    REFERRAL_CODE_CLAIMS_GET_LIST: '/profile/referral-code-claims/get-list',
  },
  LEVELS: {
    GET_LIST: '/levels/get-list',
    MY_LEVEL: '/levels/my-level',
  },
  REFERRAL_CODES: {
    GET_LIST: '/referral-codes/get-list',
  },
  USER_API_KEYS: {
    GET_LIST: '/user-api-keys/get-list',
  },
  USER_WALLET_ADDRESSES: {
    GET_LIST: '/v1/user-wallet-addresses/get-list',
  },
  WITHDRAWS: {
    GET_LIST: '/withdraws/get-list',
  },
} as const;

/** Test-stand helpers (the claim status switcher); closed when `NEXT_PUBLIC_IS_PRODUCTION`. */
export const BFF_DEV_API_PATHS = {
  CLAIM_STATUS_UPDATE: '/claims-test/db/status-update',
} as const;

/**
 * Backend paths of the writes, reachable only from Server Actions (`apiControllers/actions.ts`).
 * Never part of `BFF_API_PATHS`: the `/bff/api/*` proxy must not pass them.
 */
export const BFF_ACTION_PATHS = {
  EXPORT: {
    CLAIMS: '/export/claims/get-list',
  },
  CLAIMS: {
    CREATE: '/claims/create',
    CLIENT_EMAIL_ADD: '/claims/client-email-add',
  },
  PROFILE: {
    UPDATE: '/profile/update',
    PASSWORD_UPDATE: '/profile/password/update',
  },
  REFERRAL_CODES: {
    CREATE: '/referral-codes/create',
    UPDATE: '/referral-codes/update',
  },
  USER_API_KEYS: {
    CREATE: '/user-api-keys/create',
    UPDATE: '/user-api-keys/update',
    REVALIDATE: '/user-api-keys/revalidate',
    RETRIEVE: '/user-api-keys/retrieve',
  },
  USER_WALLET_ADDRESSES: {
    CREATE: '/v1/user-wallet-addresses/create',
    UPDATE: '/v1/user-wallet-addresses/update',
    DELETE: '/v1/user-wallet-addresses/delete',
  },
  WITHDRAWS: {
    CREATE: '/withdraws/create',
  },
} as const;

/** Auth paths whose reply carries the backend token (it becomes the session cookies). */
export const BFF_SIGN_IN_PATHS = {
  SIGN_IN: '/auth/signin',
  SIGN_UP: '/auth/signup',
} as const;

export const BFF_LOGOUT_PATH = '/auth/logout';

/** App Router ids of the BFF route handlers, for `RouteContext<…>`. */
export const BFF_APP_ROUTES = {
  API: '/bff/api/[...path]',
  SWAGGER_DOCS: '/bff/swagger/docs/[[...file]]',
} as const;
