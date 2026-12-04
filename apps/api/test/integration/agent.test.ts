import { describe, expect, it } from "vitest";
import type {
  LanguageModel,
  Message,
  ModelReply,
} from "../../src/application/ports/LanguageModel.js";
import { MARIAS_NOTE } from "../fixtures/notes.js";
import { USERS } from "../fixtures/users.js";
import { useTestApp } from "./support/testApp.js";

// A fake AI: the next replies come from `script`; every conversation it was
// sent is kept in `seen`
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

describe("POST /api/agent", () => {
  it("needs a login", async () => {
    const response = await t.api().post("/api/agent").send({ message: "Hi" });
    expect(response.status).toBe(401);
  });

  it("checks the message", async () => {
    const maria = await t.as("maria");
    const empty = await maria.post("/api/agent").send({ message: "  " });
    expect(empty.status).toBe(400);
    expect(empty.body.errors.message).toBeDefined();
  });

  it("uses the registered toolkits (the notes example) for the logged-in user", async () => {
    plan(
      {
        kind: "tool",
        call: { name: "searchNotes", args: { text: "groceries" } },
      },
      { kind: "answer", text: "Milk and eggs." },
    );
    const maria = await t.as("maria");
    const response = await maria
      .post("/api/agent")
      .send({ message: "What's on my grocery list?" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      reply: "Milk and eggs.",
      steps: [
        {
          tool: "searchNotes",
          summary: "Searched your notes for “groceries”",
          changedData: false,
        },
      ],
    });
    expect(JSON.stringify(seen[1])).toContain(MARIAS_NOTE.body);
  });

  it("never reaches another user's data", async () => {
    plan(
      { kind: "tool", call: { name: "searchNotes", args: { text: "" } } },
      { kind: "answer", text: "ok" },
    );
    const ana = await t.as("ana");
    await ana.post("/api/agent").send({ message: "Show all notes" });
    expect(JSON.stringify(seen[1])).not.toContain(MARIAS_NOTE.body);
  });

  it("changes data through a tool, and says so", async () => {
    plan(
      {
        kind: "tool",
        call: { name: "createNote", args: { title: "Buy rice", body: "5 kg" } },
      },
      { kind: "answer", text: "Saved." },
    );
    const maria = await t.as("maria");
    const response = await maria
      .post("/api/agent")
      .send({ message: "Remember to buy 5 kg rice" });

    expect(response.body.steps[0]).toMatchObject({
      tool: "createNote",
      changedData: true,
    });
    const { rows } = await t.pool.query(
      "select user_id, title, body from notes where title = 'Buy rice'",
    );
    expect(rows).toEqual([
      { user_id: USERS.maria.id, title: "Buy rice", body: "5 kg" },
    ]);
  });

  it("says when the agent is off", async () => {
    const maria = await off.as("maria");
    const response = await maria.post("/api/agent").send({ message: "Hi" });
    expect(response.status).toBe(503);
    expect(response.body.message).toMatch(/turned off/);
  });
});
