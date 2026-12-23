import type {
  BFF_ACTION_PATHS,
  BFF_API_PATHS,
  BFF_DEV_API_PATHS,
  BFF_LOGOUT_PATH,
  BFF_SIGN_IN_PATHS,
} from './bff.constants';

/** Union of every string leaf of a (nested) `as const` path map. */
type PathsOf<T> = T extends string ? T : T extends object ? PathsOf<T[keyof T]> : never;

/** Paths the `/bff/api/*` proxy passes: the reads plus the test-stand helpers. */
export type BffProxyPath = PathsOf<typeof BFF_API_PATHS> | PathsOf<typeof BFF_DEV_API_PATHS>;

export type BffActionPath = PathsOf<typeof BFF_ACTION_PATHS>;

export type BffSignInPath = PathsOf<typeof BFF_SIGN_IN_PATHS>;

/** Paths a page or a Server Action may call with the visitor's hints. */
export type BffPagePath = BffProxyPath | BffActionPath;

/** Every backend path the BFF may call. */
export type BffBackendPath = BffPagePath | BffSignInPath | typeof BFF_LOGOUT_PATH;
