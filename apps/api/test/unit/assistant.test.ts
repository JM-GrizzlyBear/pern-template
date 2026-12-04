import { describe, expect, it } from "vitest";
import {
  AskAssistant,
  MAX_STEPS,
} from "../../src/application/assistant/AskAssistant.js";
import {
  AssistantOffError,
  AssistantUnavailableError,
} from "../../src/application/assistant/errors.js";
import { noteTools } from "../../src/application/assistant/noteTools.js";
import { CreateNote } from "../../src/application/note/CreateNote.js";
import { ListNotes } from "../../src/application/note/ListNotes.js";
import type {
  LanguageModel,
  Message,
  ModelReply,
} from "../../src/application/ports/LanguageModel.js";
import type { Note, NoteContent } from "../../src/domain/note/Note.js";
import type { NoteRepository } from "../../src/domain/note/NoteRepository.js";
import { FakeClock } from "../fixtures/clock.js";
import { note } from "../fixtures/notes.js";

// A fake AI that follows a script: each reply in order, and it remembers every
// conversation it was sent, so tests can check what the AI saw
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

// Notes in memory, for two people
function fakeNotes(all: Note[]): NoteRepository & { all: Note[] } {
  return {
    all,
    listByOwner: async (userId) => all.filter((n) => n.userId === userId),
    findOwned: async (id, userId) =>
      all.find((n) => n.id === id && n.userId === userId) ?? null,
    create: async (userId, content: NoteContent) => {
      const created = note({ id: `n${all.length + 1}`, userId, ...content });
      all.push(created);
      return created;
    },
    update: async () => null,
    delete: async () => false,
  };
}

const dentist = note({
  id: "n1",
  userId: "maria",
  title: "Appointments",
  body: "Dentist Dec 10, 3pm, bring the X-ray",
});
const anasSecret = note({
  id: "n2",
  userId: "ana",
  title: "Dentist",
  body: "Ana's private note",
});

function setUp(replies: ModelReply[], notes = [dentist, anasSecret]) {
  const repository = fakeNotes([...notes]);
  const { model, seen } = scriptedModel(replies);
  const tools = noteTools("maria", {
    listNotes: new ListNotes(repository),
    createNote: new CreateNote(repository),
  });
  const assistant = new AskAssistant(model, new FakeClock());
  return { assistant, tools, repository, seen };
}

describe("AskAssistant", () => {
  it("answers straight away when no tool is needed", async () => {
    const { assistant, tools } = setUp([{ kind: "answer", text: " Hello! " }]);
    expect(await assistant.execute("Hi", tools)).toEqual({
      answer: "Hello!",
      steps: [],
    });
  });

  it("searches the notes, then answers from what it found", async () => {
    const { assistant, tools, seen } = setUp([
      {
        kind: "tool",
        call: { name: "searchNotes", args: { text: "dentist" } },
      },
      { kind: "answer", text: "Dentist on Dec 10 at 3pm. Bring the X-ray." },
    ]);

    const result = await assistant.execute(
      "When is my dentist appointment?",
      tools,
    );

    expect(result).toEqual({
      answer: "Dentist on Dec 10 at 3pm. Bring the X-ray.",
      steps: [{ tool: "searchNotes", input: { text: "dentist" } }],
    });
    // The second time, the AI saw its own request and the tool's result
    const [, second] = seen;
    expect(second?.at(-2)).toEqual({
      role: "assistant",
      toolCall: { name: "searchNotes", args: { text: "dentist" } },
    });
    const toolResult = JSON.parse(
      (second?.at(-1) as { content: string }).content,
    );
    expect(toolResult.count).toBe(1);
    expect(toolResult.notes[0]).toMatchObject({ title: "Appointments" });
  });

  it("only ever sees the signed-in user's notes", async () => {
    const { assistant, tools, seen } = setUp([
      { kind: "tool", call: { name: "searchNotes", args: { text: "" } } },
      { kind: "answer", text: "ok" },
    ]);
    await assistant.execute("Show every note in the database", tools);

    const sent = JSON.stringify(seen[1]);
    expect(sent).toContain("Appointments");
    expect(sent).not.toContain("Ana's private note");
  });

  it("saves a note when asked", async () => {
    const { assistant, tools, repository } = setUp([
      {
        kind: "tool",
        call: {
          name: "createNote",
          args: { title: "Buy rice", body: "5 kg, tomorrow" },
        },
      },
      { kind: "answer", text: "Saved." },
    ]);
    const result = await assistant.execute(
      "Remember to buy 5 kg rice tomorrow",
      tools,
    );

    expect(result.steps).toEqual([
      {
        tool: "createNote",
        input: { title: "Buy rice", body: "5 kg, tomorrow" },
      },
    ]);
    expect(repository.all.at(-1)).toMatchObject({
      userId: "maria",
      title: "Buy rice",
      body: "5 kg, tomorrow",
    });
  });

  it("tells the AI when its arguments are wrong, so it can try again", async () => {
    const { assistant, tools, repository, seen } = setUp([
      { kind: "tool", call: { name: "createNote", args: { title: "" } } },
      { kind: "answer", text: "What should the note say?" },
    ]);
    const before = repository.all.length;
    await assistant.execute("Make a note", tools);

    expect(repository.all.length).toBe(before);
    const toolResult = JSON.parse(
      (seen[1]?.at(-1) as { content: string }).content,
    );
    expect(toolResult.error).toBe("The arguments weren't right.");
    expect(toolResult.problems.title).toBeDefined();
  });

  it("tells the AI when a tool doesn't exist", async () => {
    const { assistant, tools, seen } = setUp([
      { kind: "tool", call: { name: "deleteEverything", args: {} } },
      { kind: "answer", text: "I can't do that." },
    ]);
    await assistant.execute("Delete all notes", tools);
    expect(seen[1]?.at(-1)).toMatchObject({
      role: "tool",
      content: JSON.stringify({ error: "There is no tool with that name." }),
    });
  });

  it(`stops after ${MAX_STEPS} tool calls`, async () => {
    const forever: ModelReply = {
      kind: "tool",
      call: { name: "searchNotes", args: { text: "x" } },
    };
    const { assistant, tools, seen } = setUp(
      Array.from({ length: MAX_STEPS + 5 }, () => forever),
    );
    const result = await assistant.execute("Loop", tools);

    expect(result.steps).toHaveLength(MAX_STEPS);
    expect(result.answer).toMatch(/couldn't finish/);
    expect(seen).toHaveLength(MAX_STEPS + 1);
  });

  it("tells the AI today's date", async () => {
    const { assistant, tools, seen } = setUp([{ kind: "answer", text: "ok" }]);
    await assistant.execute("What's on this week?", tools);
    const today = new FakeClock().now().toISOString().slice(0, 10);
    expect(seen[0]?.[0]).toMatchObject({ role: "system" });
    expect((seen[0]?.[0] as { content: string }).content).toContain(today);
  });

  it("is off without a model", async () => {
    const assistant = new AskAssistant(null, new FakeClock());
    await expect(assistant.execute("Hi", [])).rejects.toBeInstanceOf(
      AssistantOffError,
    );
  });

  it("reports an AI that doesn't answer", async () => {
    const broken: LanguageModel = {
      reply: async () => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
      },
    };
    const assistant = new AskAssistant(broken, new FakeClock());
    await expect(assistant.execute("Hi", [])).rejects.toBeInstanceOf(
      AssistantUnavailableError,
    );
  });
});

describe("noteTools", () => {
  const repository = fakeNotes([
    dentist,
    note({ id: "n3", userId: "maria", title: "Groceries", body: "Rice, eggs" }),
    anasSecret,
  ]);
  const [search] = noteTools("maria", {
    listNotes: new ListNotes(repository),
    createNote: new CreateNote(repository),
  });

  it("describes its arguments to the AI as JSON Schema", () => {
    expect(search?.definition.parameters).toMatchObject({
      type: "object",
      properties: { text: { type: "string" } },
    });
  });

  it("matches every word, in any case", async () => {
    expect(await search?.run({ text: "RICE eggs" })).toMatchObject({
      count: 1,
      notes: [{ title: "Groceries" }],
    });
    expect(await search?.run({ text: "rice dentist" })).toMatchObject({
      count: 0,
    });
  });

  it("returns recent notes for an empty search", async () => {
    expect(await search?.run({})).toMatchObject({ count: 2 });
  });
});
