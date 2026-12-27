import type { Session } from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let token: string | null = null;
let refreshToken: string | null = null;
let onRefreshed: (next: Session) => void = () => undefined;
let onUnauthorized: () => void = () => undefined;
let refreshing: Promise<boolean> | null = null;

export function configureApi(
  nextToken: string | null,
  nextRefreshToken: string | null,
  refreshed: (next: Session) => void,
  unauthorized: () => void,
): void {
  token = nextToken;
  refreshToken = nextRefreshToken;
  onRefreshed = refreshed;
  onUnauthorized = unauthorized;
}

export function authHeaders(): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {};
}

/** Single shared refresh call; parallel 401 requests await the same promise. */
export async function tryRefreshSession(): Promise<boolean> {
  if (!refreshToken) return false;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) return false;
      const next = (await res.json()) as Session;
      token = next.token;
      refreshToken = next.refresh_token ?? null;
      onRefreshed(next);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Turns a failed response into an ApiError and ends the session when the token is refused. */
export async function toApiError(res: Response, skipSignOut = false): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  if (res.status === 401 && token && !skipSignOut) onUnauthorized();
  return new ApiError(
    res.status,
    body?.error?.code ?? 'UNKNOWN',
    body?.error?.message ?? `The server answered with ${res.status}`,
  );
}

export async function api<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const send = () =>
    fetch(path, {
      method,
      headers: {
        ...authHeaders(),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && refreshToken && !path.startsWith('/api/auth/')) {
      const ok = await tryRefreshSession();
      if (ok) res = await send();
    }
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection.');
  }
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}
