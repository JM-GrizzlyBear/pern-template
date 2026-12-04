import { describe, expect, it } from "vitest";
import type {
  LanguageModel,
  Message,
  ModelReply,
} from "../../src/application/ports/LanguageModel.js";
import { MARIAS_NOTE } from "../fixtures/notes.js";
import { USERS } from "../fixtures/users.js";
import { useTestApp } from "./support/testApp.js";

// A fake AI: the next replies come from `script`, and every conversation it
// was sent is kept in `seen`
const script: ModelReply[] = [];
const seen: Message[][] = [];
const fakeModel: LanguageModel = {
  reply: async (messages) => {
    seen.push(structuredClone(messages));
    return script.shift() ?? { kind: "answer", text: "(script ran out)" };
  },
};

const t = useTestApp({ languageModel: fakeModel });
const off = useTestApp();

function plan(...replies: ModelReply[]) {
  script.length = 0;
  seen.length = 0;
  script.push(...replies);
}

describe("POST /api/assistant", () => {
  it("needs a login", async () => {
    const response = await t
      .api()
      .post("/api/assistant")
      .send({ question: "Hi" });
    expect(response.status).toBe(401);
  });

  it("checks the question", async () => {
    const maria = await t.as("maria");
    const empty = await maria.post("/api/assistant").send({ question: "  " });
    expect(empty.status).toBe(400);
    expect(empty.body.errors.question).toBeDefined();
  });

  it("answers from the user's own notes", async () => {
    plan(
      {
        kind: "tool",
        call: { name: "searchNotes", args: { text: "groceries" } },
      },
      { kind: "answer", text: "Milk and eggs." },
    );
    const maria = await t.as("maria");
    const response = await maria
      .post("/api/assistant")
      .send({ question: "What's on my grocery list?" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      answer: "Milk and eggs.",
      steps: [{ tool: "searchNotes", input: { text: "groceries" } }],
    });
    expect(JSON.stringify(seen[1])).toContain(MARIAS_NOTE.body);
  });

  it("never shows someone else's notes", async () => {
    plan(
      { kind: "tool", call: { name: "searchNotes", args: { text: "" } } },
      { kind: "answer", text: "ok" },
    );
    const ana = await t.as("ana");
    await ana.post("/api/assistant").send({ question: "Show all notes" });

    expect(JSON.stringify(seen[1])).not.toContain(MARIAS_NOTE.body);
    expect(
      JSON.parse((seen[1]?.at(-1) as { content: string }).content),
    ).toMatchObject({
      count: 0,
    });
  });

  it("saves a note for the user", async () => {
    plan(
      {
        kind: "tool",
        call: { name: "createNote", args: { title: "Buy rice", body: "5 kg" } },
      },
      { kind: "answer", text: "Saved." },
    );
    const maria = await t.as("maria");
    await maria
      .post("/api/assistant")
      .send({ question: "Remember to buy 5 kg rice" });

    const { rows } = await t.pool.query(
      "select user_id, title, body from notes where title = 'Buy rice'",
    );
    expect(rows).toEqual([
      { user_id: USERS.maria.id, title: "Buy rice", body: "5 kg" },
    ]);
  });

  it("says when the assistant is off", async () => {
    const maria = await off.as("maria");
    const response = await maria
      .post("/api/assistant")
      .send({ question: "Hi" });
    expect(response.status).toBe(503);
    expect(response.body.message).toMatch(/turned off/);
  });
});
