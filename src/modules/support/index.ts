import { AnthropicProvider } from './llm.anthropic.js';
import { FakeProvider } from './llm.fake.js';
import type { LlmProvider } from './llm.js';

export { SupportService } from './support.service.js';
export { supportRoutes } from './support.routes.js';
export type { LlmProvider, LlmTurn, ToolResult } from './llm.js';

export function createLlmProvider(config: {
  LLM_PROVIDER: 'fake' | 'anthropic';
  LLM_API_KEY?: string | undefined;
  LLM_MODEL: string;
}): LlmProvider {
  switch (config.LLM_PROVIDER) {
    case 'fake':
      return new FakeProvider();
    case 'anthropic':
      return new AnthropicProvider(config.LLM_API_KEY ?? '', config.LLM_MODEL);
  }
}
