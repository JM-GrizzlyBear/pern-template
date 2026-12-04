// "Something that can think": the AI behind the assistant.
// The use case only knows this interface, so the real AI (Ollama, Claude, …)
// can be swapped in buildApp.ts, and tests use a fake one.

// A tool the AI may ask for. It never runs it: our code does.
export interface ToolDefinition {
  name: string;
  // The AI reads this to decide when to use the tool
  description: string;
  // JSON Schema of the tool's arguments
  parameters: Record<string, unknown>;
}

// The conversation so far, sent to the AI on every step
export type Message =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  // The AI asked for a tool (kept so it remembers what it asked)
  | { role: "assistant"; toolCall: ToolCall }
  // What the tool returned
  | { role: "tool"; name: string; content: string };

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

// Each step, the AI either answers or asks for one tool
export type ModelReply =
  { kind: "answer"; text: string } | { kind: "tool"; call: ToolCall };

export interface LanguageModel {
  reply(messages: Message[], tools: ToolDefinition[]): Promise<ModelReply>;
}
