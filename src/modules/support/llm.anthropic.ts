import Anthropic from '@anthropic-ai/sdk';
import type { LlmConversation, LlmProvider, LlmRequest, LlmTurn, ToolResult } from './llm.js';

/** Claude through the Messages API. We run the loop ourselves because the tools need our auth. */
export class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic';
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string,
    baseURL?: string,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 1, ...(baseURL ? { baseURL } : {}) });
  }

  start(request: LlmRequest): LlmConversation {
    // Append-only: earlier turns, thinking blocks included, go back exactly as they came.
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: request.user }];
    const tools = request.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema,
      strict: true,
    }));
    return {
      next: async (results: ToolResult[], signal: AbortSignal): Promise<LlmTurn> => {
        if (results.length > 0) {
          messages.push({
            role: 'user',
            content: results.map((r) => ({
              type: 'tool_result' as const,
              tool_use_id: r.id,
              content: r.content,
              is_error: r.isError,
            })),
          });
        }
        const response = await this.client.beta.messages.create(
          {
            model: this.model,
            max_tokens: 4096,
            system: request.system,
            messages,
            tools,
            // Explaining four facts is a simple task, and a customer is waiting for it.
            output_config: {
              effort: 'low',
              format: { type: 'json_schema', schema: request.answerSchema },
            },
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
          },
          { signal },
        );
        messages.push({ role: 'assistant', content: response.content });
        if (response.stop_reason === 'tool_use') {
          const calls = response.content.flatMap((b) =>
            b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : [],
          );
          return { type: 'tools', calls };
        }
        // Refusals, truncation and schema failures all end in the template answer.
        if (response.stop_reason !== 'end_turn') {
          throw new Error(`Model stopped with ${response.stop_reason}`);
        }
        const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
        return { type: 'answer', text };
      },
    };
  }
}
