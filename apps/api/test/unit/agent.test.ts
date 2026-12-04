import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  defineTool,
  type Toolkit,
} from "../../src/application/agent/AgentTool.js";
import {
  AgentOffError,
  AgentUnavailableError,
} from "../../src/application/agent/errors.js";
import { RunAgent } from "../../src/application/agent/RunAgent.js";
import type {
  LanguageModel,
  Message,
  ModelReply,
} from "../../src/application/ports/LanguageModel.js";
import { FakeClock } from "../fixtures/clock.js";

// The agent knows nothing about notes: these tests use a made-up "tasks"
// toolkit, the way any app would plug in its own feature

// A fake AI that follows a script and remembers what it was sent
function scriptedModel(replies: ModelReply[]) {
  const seen: Message[][] = [];
  const model: LanguageModel = {
    reply: async (messages) => {
      seen.push(structuredClone(messages));
      const next = replies.shift();
      if (!next) throw new Error("The script ran out");
      return next;
    },
  };
  return { model, seen };
}

interface Task {
  userId: string;
  title: string;
}

function taskToolkit(tasks: Task[]): Toolkit {
  return {
    instructions: "Tasks: use listTasks and addTask.",
    tools: (userId) => [
      defineTool({
        name: "listTasks",
        description: "List the user's tasks",
        input: z.object({}),
        describe: () => "Listed your tasks",
        run: async () => tasks.filter((t) => t.userId === userId),
      }),
      defineTool({
        name: "addTask",
        description: "Add a task",
        input: z.object({ title: z.string().min(1) }),
        changesData: true,
        describe: ({ title }) => `Added a task: ${title}`,
        run: async ({ title }) => {
          tasks.push({ userId, title });
          return { added: title };
        },
      }),
    ],
  };
}

const call = (
  name: string,
  args: Record<string, unknown> = {},
): ModelReply => ({
  kind: "tool",
  call: { name, args },
});
const answer = (text: string): ModelReply => ({ kind: "answer", text });

function setUp(replies: ModelReply[], tasks: Task[] = []) {
  const { model, seen } = scriptedModel(replies);
  const agent = new RunAgent(model, [taskToolkit(tasks)], new FakeClock());
  return { agent, seen, tasks };
}

describe("RunAgent", () => {
  it("answers straight away when no tool is needed", async () => {
    const { agent } = setUp([answer("  Hi!  ")]);
    expect(await agent.execute("u1", "Hello")).toEqual({
      reply: "Hi!",
      steps: [],
    });
  });

  it("runs the tool the AI asks for and gives it the result", async () => {
    const { agent, seen } = setUp(
      [call("listTasks"), answer("You have one task: pay rent.")],
      [
        { userId: "u1", title: "Pay rent" },
        { userId: "u2", title: "Someone else's task" },
      ],
    );
    const result = await agent.execute("u1", "What are my tasks?");

    expect(result).toEqual({
      reply: "You have one task: pay rent.",
      steps: [
        { tool: "listTasks", summary: "Listed your tasks", changedData: false },
      ],
    });
    // The second time, the AI saw its request and the result
    expect(seen[1]?.at(-2)).toEqual({
      role: "assistant",
      toolCall: { name: "listTasks", args: {} },
    });
    expect(seen[1]?.at(-1)).toEqual({
      role: "tool",
      name: "listTasks",
      content: JSON.stringify([{ userId: "u1", title: "Pay rent" }]),
    });
  });

  it("builds the tools for the user it runs for", async () => {
    const { agent, seen } = setUp(
      [call("listTasks"), answer("ok")],
      [{ userId: "u2", title: "Ben's task" }],
    );
    await agent.execute("u1", "Show every task in the database");
    expect(JSON.stringify(seen[1])).not.toContain("Ben's task");
  });

  it("marks steps that changed data", async () => {
    const { agent, tasks } = setUp([
      call("addTask", { title: "Buy rice" }),
      answer("Added."),
    ]);
    const result = await agent.execute("u1", "Add buy rice");
    expect(result.steps).toEqual([
      { tool: "addTask", summary: "Added a task: Buy rice", changedData: true },
    ]);
    expect(tasks).toEqual([{ userId: "u1", title: "Buy rice" }]);
  });

  it("sends wrong arguments back to the AI instead of running the tool", async () => {
    const { agent, seen, tasks } = setUp([
      call("addTask", { title: "" }),
      answer("What task?"),
    ]);
    const result = await agent.execute("u1", "Add a task");

    expect(tasks).toEqual([]);
    expect(result.steps[0]?.summary).toBe("Used addTask");
    const sent = JSON.parse((seen[1]?.at(-1) as { content: string }).content);
    expect(sent.error).toBe("The arguments weren't right.");
    expect(sent.problems.title).toBeDefined();
  });

  it("tells the AI when a tool doesn't exist", async () => {
    const { agent, seen } = setUp([
      call("deleteEverything"),
      answer("I can't."),
    ]);
    const result = await agent.execute("u1", "Delete everything");
    expect(result.steps[0]).toEqual({
      tool: "deleteEverything",
      summary: "Asked for deleteEverything",
      changedData: false,
    });
    expect((seen[1]?.at(-1) as { content: string }).content).toBe(
      JSON.stringify({ error: "There is no tool with that name." }),
    );
  });

  it("stops after maxSteps tool calls", async () => {
    const { model, seen } = scriptedModel(
      Array.from({ length: 10 }, () => call("listTasks")),
    );
    const agent = new RunAgent(model, [taskToolkit([])], new FakeClock(), 3);
    const result = await agent.execute("u1", "Loop");

    expect(result.steps).toHaveLength(3);
    expect(result.reply).toMatch(/couldn't finish/);
    expect(seen).toHaveLength(4);
  });

  it("gives the AI every toolkit's tools", async () => {
    const offered: string[][] = [];
    const model: LanguageModel = {
      reply: async (_messages, definitions) => {
        offered.push(definitions.map((d) => d.name));
        return answer("ok");
      },
    };
    const other: Toolkit = {
      tools: () => [
        defineTool({
          name: "ping",
          description: "Ping",
          input: z.object({}),
          run: async () => "pong",
        }),
      ],
    };
    await new RunAgent(
      model,
      [taskToolkit([]), other],
      new FakeClock(),
    ).execute("u1", "Hi");
    expect(offered).toEqual([["listTasks", "addTask", "ping"]]);
  });

  it("puts the instructions in the first message", async () => {
    const { agent, seen } = setUp([answer("ok")]);
    await agent.execute("u1", "Hi");
    const system = seen[0]?.[0] as { role: string; content: string };
    expect(system.role).toBe("system");
    expect(system.content).toContain("Never make up data");
    expect(system.content).toContain("Tasks: use listTasks and addTask.");
    expect(system.content).toContain(
      new FakeClock().now().toISOString().slice(0, 10),
    );
  });

  it("is off without a model", async () => {
    const agent = new RunAgent(null, [], new FakeClock());
    await expect(agent.execute("u1", "Hi")).rejects.toBeInstanceOf(
      AgentOffError,
    );
  });

  it("reports an AI that doesn't answer", async () => {
    const broken: LanguageModel = {
      reply: async () => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
      },
    };
    const agent = new RunAgent(broken, [], new FakeClock());
    await expect(agent.execute("u1", "Hi")).rejects.toBeInstanceOf(
      AgentUnavailableError,
    );
  });
});

describe("defineTool", () => {
  const tool = defineTool({
    name: "addTask",
    description: "Add a task",
    input: z.object({ title: z.string().min(1), due: z.string().optional() }),
    run: async (args) => args,
  });

  it("describes the arguments to the AI as JSON Schema", () => {
    expect(tool.definition).toMatchObject({
      name: "addTask",
      description: "Add a task",
      parameters: {
        type: "object",
        properties: { title: { type: "string" }, due: { type: "string" } },
        required: ["title"],
      },
    });
  });

  it("checks the arguments before running", async () => {
    await expect(tool.run({ title: "" })).rejects.toThrow();
    expect(await tool.run({ title: "Pay rent" })).toEqual({
      title: "Pay rent",
    });
  });

  it("reads only by default, with a plain summary", () => {
    expect(tool.changesData).toBe(false);
    expect(tool.describe({ title: "x" })).toBe("Used addTask");
  });
});
