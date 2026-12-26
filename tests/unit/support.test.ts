import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { contradicts, templateAnswer } from '../../src/modules/support/answers.js';
import { AnthropicProvider } from '../../src/modules/support/llm.anthropic.js';
import { ORDER_STATUSES } from '../../src/modules/orders/state-machine.js';
import { DELAY_REASONS } from '../../src/modules/tracking/delay.js';

const orderId = '11111111-1111-4111-8111-111111111111';
const check = (answer: string, over: object = {}) =>
  contradicts(answer, { status: 'READY', refundPending: false, orderId, ...over });

describe('contradiction check', () => {
  it.each([
    'Your order has been delivered.',
    'It was cancelled by the restaurant.',
    'Your rider picked up the food.',
    'Good news. Your rider is on the way!',
    'I have issued a refund.',
    'See https://evil.example/pay for details.',
    'Order 22222222-2222-4222-8222-222222222222 is late too.',
  ])('rejects "%s" for a READY order', (answer) => expect(check(answer)).not.toBeNull());

  it.each([
    'Your food is ready and waiting for a rider.',
    'It has not been picked up yet.',
    `Order ${orderId} is ready.`,
    'We will tell you when it is delivered.',
  ])('accepts "%s" for a READY order', (answer) => expect(check(answer)).toBeNull());

  it('allows a refund only when one is pending', () => {
    const text = 'Your order was cancelled and the refund is being processed.';
    expect(check(text, { status: 'CANCELLED', refundPending: true })).toBeNull();
    expect(check(text, { status: 'CANCELLED' })).not.toBeNull();
  });

  it('never rejects our own template', () => {
    for (const status of ORDER_STATUSES)
      for (const delay_reason of DELAY_REASONS) {
        const text = templateAnswer({ status, delay_reason, eta_seconds: 600 });
        expect(check(text, { status }), text).toBeNull();
      }
  });
});

describe('Anthropic adapter', () => {
  it('replays the conversation unchanged and returns all tool results in one message', async () => {
    const seen: { messages: { role: string; content: unknown }[]; model: string }[] = [];
    const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
    const uses = ['a', 'b'].map((id) => ({
      type: 'tool_use',
      id,
      name: 'get_order',
      input: { order_id: orderId },
    }));
    const replies = [
      { stop_reason: 'tool_use', content: [thinking, ...uses] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"ok":true}' }] },
      { stop_reason: 'refusal', content: [] },
    ];
    const server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        seen.push(JSON.parse(raw) as (typeof seen)[number]);
        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify({
            id: 'm',
            type: 'message',
            role: 'assistant',
            ...replies[seen.length - 1],
          }),
        );
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const talk = new AnthropicProvider('key', 'some-model', url).start({
        system: 's',
        user: 'u',
        tools: [{ name: 'get_order', description: 'd', inputSchema: { type: 'object' } }],
        answerSchema: { type: 'object' },
      });
      const signal = AbortSignal.timeout(5_000);
      const first = await talk.next([], signal);
      expect(first).toMatchObject({ type: 'tools', calls: [{ id: 'a' }, { id: 'b' }] });
      const second = await talk.next(
        [
          { id: 'a', content: '1', isError: false },
          { id: 'b', content: '2', isError: true },
        ],
        signal,
      );
      expect(second).toEqual({ type: 'answer', text: '{"ok":true}' });
      const [, assistant, results] = seen[1]!.messages;
      expect(assistant!.content).toEqual([thinking, ...uses]);
      expect(results!.content).toMatchObject([
        { tool_use_id: 'a', is_error: false },
        { tool_use_id: 'b', is_error: true },
      ]);
      await expect(talk.next([], signal)).rejects.toThrow(/refusal/);
    } finally {
      server.close();
    }
  });
});
