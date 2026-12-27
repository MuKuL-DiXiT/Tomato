import { useEffect, useState } from 'react';
import { ApiError, authHeaders, toApiError, tryRefreshSession } from './api';
import { isActive } from './format';
import type { Eta, Order, RiderLocation, Snapshot } from './types';

export interface Tracking {
  data: Snapshot | null;
  state: 'connecting' | 'live' | 'reconnecting' | 'ended';
  error: Error | null;
}

/** Splits an SSE body into events. Comments, such as the heartbeat, are skipped. */
async function* readEvents(body: ReadableStream<BufferSource>) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop()!;
    for (const block of blocks) {
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) yield { event, data: JSON.parse(data) as unknown };
    }
  }
}

function apply(current: Snapshot | null, event: string, data: unknown): Snapshot | null {
  if (event === 'snapshot') return data as Snapshot;
  if (!current) return current;
  switch (event) {
    case 'status':
      return { ...current, order: (data as { order: Order }).order };
    case 'location':
      return { ...current, rider_location: data as RiderLocation };
    case 'eta':
      return { ...current, ...(data as Eta) };
    default:
      return current;
  }
}

/**
 * Follows an order over SSE and reconnects until it is finished. It uses fetch because
 * EventSource cannot send the Authorization header, and a token does not belong in a URL.
 */
export function useTracking(orderId: string): Tracking {
  const [tracking, setTracking] = useState<Tracking>({
    data: null,
    state: 'connecting',
    error: null,
  });

  useEffect(() => {
    const abort = new AbortController();
    let data: Snapshot | null = null;
    const follow = async () => {
      for (let failures = 0; !abort.signal.aborted;) {
        try {
          let res = await fetch(`/api/orders/${orderId}/track`, {
            headers: authHeaders(),
            signal: abort.signal,
          });
          if (res.status === 401 && (await tryRefreshSession())) {
            res = await fetch(`/api/orders/${orderId}/track`, {
              headers: authHeaders(),
              signal: abort.signal,
            });
          }
          if (!res.ok || !res.body) throw await toApiError(res);
          for await (const { event, data: payload } of readEvents(res.body)) {
            failures = 0;
            data = apply(data, event, payload);
            setTracking({ data, state: 'live', error: null });
          }
          if (data && !isActive(data.order.status)) {
            setTracking({ data, state: 'ended', error: null });
            return;
          }
        } catch (err) {
          if (abort.signal.aborted) return;
          // Asking again will not change a refusal.
          if (err instanceof ApiError && [400, 401, 403, 404].includes(err.status)) {
            setTracking({ data, state: 'ended', error: err });
            return;
          }
        }
        setTracking({ data, state: 'reconnecting', error: null });
        await new Promise((r) => setTimeout(r, Math.min(15_000, 1000 * 2 ** failures++)));
      }
    };
    void follow();
    return () => abort.abort();
  }, [orderId]);

  return tracking;
}
