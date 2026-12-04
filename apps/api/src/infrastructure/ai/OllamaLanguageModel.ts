import type {
  LanguageModel,
  Message,
  ModelReply,
  ToolDefinition,
} from "../../application/ports/LanguageModel.js";

// Ollama's /api/chat format (only what we use)
interface OllamaToolCall {
  function: { name: string; arguments: Record<string, unknown> | string };
}
interface OllamaMessage {
  role: string;
  content: string;
  tool_calls?: OllamaToolCall[];
  tool_name?: string;
}

// A local model on Ollama (https://ollama.com): free, and nothing leaves your
// computer. Pick a model that supports tools, such as qwen3 or llama3.1.
export class OllamaLanguageModel implements LanguageModel {
  constructor(
    private readonly options: {
      url: string;
      model: string;
      // A slow computer can take a while on the first question (loading the model)
      timeoutMs?: number;
      fetch?: typeof fetch;
    },
  ) {}

  async reply(
    messages: Message[],
    tools: ToolDefinition[],
  ): Promise<ModelReply> {
    const send = this.options.fetch ?? fetch;
    const response = await send(`${this.options.url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.options.model,
        stream: false,
        messages: messages.map(toOllama),
        tools: tools.map((tool) => ({ type: "function", function: tool })),
      }),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 120_000),
    });
    if (!response.ok) {
      throw new Error(
        `Ollama answered ${response.status}: ${await response.text()}`,
      );
    }

    const { message } = (await response.json()) as { message: OllamaMessage };
    const call = message.tool_calls?.[0];
    if (call) {
      const args = call.function.arguments;
      return {
        kind: "tool",
        call: {
          name: call.function.name,
          // Some models send the arguments as a JSON string
          args: typeof args === "string" ? parseArgs(args) : args,
        },
      };
    }
    return { kind: "answer", text: message.content };
  }
}

function toOllama(message: Message): OllamaMessage {
  switch (message.role) {
    case "assistant":
      return {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            function: {
              name: message.toolCall.name,
              arguments: message.toolCall.args,
            },
          },
        ],
      };
    case "tool":
      return {
        role: "tool",
        tool_name: message.name,
        content: message.content,
      };
    default:
      return { role: message.role, content: message.content };
  }
}

function parseArgs(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
