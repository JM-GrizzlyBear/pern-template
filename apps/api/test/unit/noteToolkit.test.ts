import { describe, expect, it } from "vitest";
import { CreateNote } from "../../src/application/note/CreateNote.js";
import { ListNotes } from "../../src/application/note/ListNotes.js";
import { noteToolkit } from "../../src/application/note/noteToolkit.js";
import type { Note, NoteContent } from "../../src/domain/note/Note.js";
import type { NoteRepository } from "../../src/domain/note/NoteRepository.js";
import { note } from "../fixtures/notes.js";

function fakeNotes(all: Note[]): NoteRepository & { all: Note[] } {
  return {
    all,
    listByOwner: async (userId) => all.filter((n) => n.userId === userId),
    findOwned: async () => null,
    create: async (userId, content: NoteContent) => {
      const created = note({ id: `n${all.length + 1}`, userId, ...content });
      all.push(created);
      return created;
    },
    update: async () => null,
    delete: async () => false,
  };
}

function toolsFor(userId: string, notes: Note[]) {
  const repository = fakeNotes(notes);
  const kit = noteToolkit({
    listNotes: new ListNotes(repository),
    createNote: new CreateNote(repository),
  });
  const [search, create] = kit.tools(userId);
  return { kit, search: search!, create: create!, repository };
}

const marias = [
  note({
    id: "n1",
    userId: "maria",
    title: "Appointments",
    body: "Dentist Dec 10, 3pm",
  }),
  note({ id: "n2", userId: "maria", title: "Groceries", body: "Rice, eggs" }),
  note({ id: "n3", userId: "ana", title: "Groceries", body: "Ana's list" }),
];

describe("noteToolkit (the example toolkit)", () => {
  it("tells the AI how to use its tools", () => {
    const { kit, search, create } = toolsFor("maria", marias);
    expect(kit.instructions).toContain("searchNotes");
    expect(search.definition.name).toBe("searchNotes");
    expect(create.definition.name).toBe("createNote");
    expect(create.changesData).toBe(true);
    expect(search.changesData).toBe(false);
  });

  it("searches only the user's notes, matching every word in any case", async () => {
    const { search } = toolsFor("maria", marias);
    expect(await search.run({ text: "GROCERIES rice" })).toMatchObject({
      count: 1,
      notes: [{ title: "Groceries", body: "Rice, eggs" }],
    });
    expect(await search.run({ text: "rice dentist" })).toMatchObject({
      count: 0,
    });
    expect(await search.run({})).toMatchObject({ count: 2 });
    expect(search.describe({ text: "rice" })).toBe(
      "Searched your notes for “rice”",
    );
    expect(search.describe({})).toBe("Looked at your latest notes");
  });

  it("saves a note for the user, checked like the form", async () => {
    const { create, repository } = toolsFor("maria", []);
    expect(await create.run({ title: " Buy rice ", body: "5 kg" })).toEqual({
      saved: true,
      title: "Buy rice",
    });
    expect(repository.all[0]).toMatchObject({
      userId: "maria",
      title: "Buy rice",
    });
    await expect(create.run({ title: "" })).rejects.toThrow();
    expect(create.describe({ title: "Buy rice" })).toBe(
      "Saved a note: Buy rice",
    );
  });
});
