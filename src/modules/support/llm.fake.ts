import type { LlmConversation, LlmProvider, LlmRequest, LlmTurn, ToolResult } from './llm.js';
import { templateAnswer, type Facts } from './answers.js';

/**
 * Stands in for a model without any account. It is deterministic, but goes through the same
 * loop: it asks for tools, waits for their results, and builds its answer from those alone.
 */
export class FakeProvider implements LlmProvider {
  readonly name = 'fake';

  start(request: LlmRequest): LlmConversation {
    const orderId = /Order id: (\S+)/.exec(request.user)?.[1] ?? '';
    const facts: Partial<Facts> = {};
    let turn = 0;
    const call = (name: string) => ({ id: `${name}-${turn}`, name, input: { order_id: orderId } });

    return {
      next: async (results: ToolResult[]): Promise<LlmTurn> => {
        for (const r of results) {
          if (r.isError) throw new Error(`Tool failed: ${r.content}`);
          Object.assign(facts, JSON.parse(r.content));
        }
        turn++;
        if (turn === 1)
          return { type: 'tools', calls: [call('get_order'), call('get_order_timeline')] };
        if (turn === 2)
          return { type: 'tools', calls: [call('get_rider_position'), call('get_eta')] };
        const { status, delay_reason, eta_seconds } = facts as Facts;
        return {
          type: 'answer',
          text: JSON.stringify({
            status,
            delay_reason,
            answer: templateAnswer({ status, delay_reason, eta_seconds }),
          }),
        };
      },
    };
  }
}
