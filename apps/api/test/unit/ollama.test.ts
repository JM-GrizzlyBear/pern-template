import { describe, expect, it } from "vitest";
import type { Message } from "../../src/application/ports/LanguageModel.js";
import { OllamaLanguageModel } from "../../src/infrastructure/ai/OllamaLanguageModel.js";

// A fake Ollama: remembers what was sent, answers what the test says
function fakeOllama(answer: unknown, status = 200) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(answer), { status });
  }) as typeof globalThis.fetch;
  return { fetch, sent };
}

const tools = [
  {
    name: "searchNotes",
    description: "Find notes",
    parameters: { type: "object", properties: { text: { type: "string" } } },
  },
];

const conversation: Message[] = [
  { role: "system", content: "Be brief." },
  { role: "user", content: "Dentist?" },
  {
    role: "assistant",
    toolCall: { name: "searchNotes", args: { text: "dentist" } },
  },
  { role: "tool", name: "searchNotes", content: '{"count":1}' },
];

describe("OllamaLanguageModel", () => {
  it("sends the conversation and tools in Ollama's format", async () => {
    const ollama = fakeOllama({
      message: { role: "assistant", content: "Dec 10." },
    });
    const model = new OllamaLanguageModel({
      url: "http://ollama:11434",
      model: "qwen3",
      fetch: ollama.fetch,
    });
    await model.reply(conversation, tools);

    const [request] = ollama.sent;
    expect(request?.url).toBe("http://ollama:11434/api/chat");
    expect(request?.body).toMatchObject({
      model: "qwen3",
      stream: false,
      tools: [{ type: "function", function: { name: "searchNotes" } }],
      messages: [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Dentist?" },
        {
          role: "assistant",
          tool_calls: [
            {
              function: { name: "searchNotes", arguments: { text: "dentist" } },
            },
          ],
        },
        { role: "tool", tool_name: "searchNotes", content: '{"count":1}' },
      ],
    });
  });

  it("reads an answer", async () => {
    const ollama = fakeOllama({
      message: { role: "assistant", content: "Dec 10." },
    });
    const model = new OllamaLanguageModel({
      url: "http://x",
      model: "m",
      fetch: ollama.fetch,
    });
    expect(await model.reply(conversation, tools)).toEqual({
      kind: "answer",
      text: "Dec 10.",
    });
  });

  it("reads a tool request (arguments as an object or a JSON string)", async () => {
    for (const args of [{ text: "rice" }, '{"text":"rice"}']) {
      const ollama = fakeOllama({
        message: {
          role: "assistant",
          content: "",
          tool_calls: [{ function: { name: "searchNotes", arguments: args } }],
        },
      });
      const model = new OllamaLanguageModel({
        url: "http://x",
        model: "m",
        fetch: ollama.fetch,
      });
      expect(await model.reply(conversation, tools)).toEqual({
        kind: "tool",
        call: { name: "searchNotes", args: { text: "rice" } },
      });
    }
  });

  it("throws when Ollama says no (the use case turns it into 'not answering')", async () => {
    const ollama = fakeOllama({ error: 'model "qwen3" not found' }, 404);
    const model = new OllamaLanguageModel({
      url: "http://x",
      model: "qwen3",
      fetch: ollama.fetch,
    });
    await expect(model.reply(conversation, tools)).rejects.toThrow(/404/);
  });
});
