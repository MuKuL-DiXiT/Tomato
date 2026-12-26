export interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

/** Reads a Server-Sent Events response with fetch, the way the frontend does. */
export async function openStream(url: string, token: string) {
  const controller = new AbortController();
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  const events: SseEvent[] = [];
  const state = { heartbeats: 0, ended: false };
  const reading = (async () => {
    if (!res.ok || !res.body) return;
    let buffer = '';
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk as Uint8Array, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        if (block.startsWith(': heartbeat')) state.heartbeats++;
        const event = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (event && data) events.push({ event, data: JSON.parse(data) as SseEvent['data'] });
      }
    }
    state.ended = true;
  })().catch(() => {
    state.ended = true;
  });
  return {
    res,
    events,
    state,
    async close() {
      controller.abort();
      await reading;
    },
  };
}
