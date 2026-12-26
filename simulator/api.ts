import { performance } from 'node:perf_hooks';

export interface Reply<T> {
  status: number;
  body: T;
  code: string | null;
}

/** Counts every request so the report can state an honest error rate. */
export class Api {
  requests = 0;
  readonly latencies: number[] = [];
  readonly failures = new Map<string, number>();
  readonly expected = new Map<string, number>();

  constructor(readonly baseUrl: string) {}

  get failed(): number {
    return [...this.failures.values()].reduce((a, b) => a + b, 0);
  }

  /** `expect` lists error codes that are a normal outcome here, such as OFFER_EXPIRED. */
  async call<T>(
    method: string,
    path: string,
    token: string | null,
    options: { body?: unknown; key?: string; expect?: string[] } = {},
  ): Promise<Reply<T>> {
    this.requests++;
    const started = performance.now();
    const label = `${method} ${path.replace(/[0-9a-f-]{36}/g, ':id')}`;
    try {
      const res = await fetch(this.baseUrl + path, {
        method,
        headers: {
          ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(options.key ? { 'idempotency-key': options.key } : {}),
        },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await res.json()) as T & { error?: { code: string } };
      this.latencies.push(performance.now() - started);
      const code = res.ok ? null : (body.error?.code ?? 'UNKNOWN');
      if (code && options.expect?.includes(code)) bump(this.expected, `${label} ${code}`);
      else if (code) bump(this.failures, `${label} ${res.status} ${code}`);
      return { status: res.status, body, code };
    } catch (err) {
      bump(this.failures, `${label} ${err instanceof Error ? err.name : 'error'}`);
      return { status: 0, body: {} as T, code: 'NETWORK' };
    }
  }
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}
