/** The only things the support loop needs from a model. No provider type leaks past this file. */
export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the input object. */
  inputSchema: { type: 'object'; [key: string]: unknown };
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResult {
  id: string;
  content: string;
  isError: boolean;
}

export type LlmTurn = { type: 'tools'; calls: ToolCall[] } | { type: 'answer'; text: string };

/** One conversation. The provider keeps its own history in whatever form it needs. */
export interface LlmConversation {
  /** Pass nothing on the first turn, then the results of every call from the previous turn. */
  next(results: ToolResult[], signal: AbortSignal): Promise<LlmTurn>;
}

export interface LlmRequest {
  system: string;
  user: string;
  tools: ToolSpec[];
  /** JSON Schema the final answer must follow. */
  answerSchema: { type: 'object'; [key: string]: unknown };
}

export interface LlmProvider {
  readonly name: string;
  start(request: LlmRequest): LlmConversation;
}
