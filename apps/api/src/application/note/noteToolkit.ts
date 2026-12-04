import { noteInputSchema } from "@pern/shared";
import { z } from "zod";
import { defineTool, type Toolkit } from "../agent/AgentTool.js";
import type { CreateNote } from "./CreateNote.js";
import type { ListNotes } from "./ListNotes.js";

// How much of each note the AI sees, and how many notes at most
const BODY_PREVIEW = 1000;
const MAX_RESULTS = 10;

// The example toolkit: the agent can search and add the user's notes.
// Copy this file's shape for your own features (registered in src/agentToolkits.ts).
export function noteToolkit(deps: {
  listNotes: ListNotes;
  createNote: CreateNote;
}): Toolkit {
  return {
    instructions:
      "Notes: use searchNotes to find what the user wrote. Use createNote only when they ask to write, add, save or remember something.",
    tools: (userId) => [
      defineTool({
        name: "searchNotes",
        description:
          "Find the user's notes whose title or text contains all of these words. Leave text empty for the most recently changed notes.",
        input: z.object({ text: z.string().trim().max(100).default("") }),
        describe: ({ text }) =>
          text
            ? `Searched your notes for “${text}”`
            : "Looked at your latest notes",
        run: async ({ text }) => {
          const words = text.toLowerCase().split(/\s+/).filter(Boolean);
          const notes = await deps.listNotes.execute(userId);
          const found = notes
            .filter((note) => {
              const haystack = `${note.title} ${note.body}`.toLowerCase();
              return words.every((word) => haystack.includes(word));
            })
            .slice(0, MAX_RESULTS);
          return {
            count: found.length,
            notes: found.map((note) => ({
              title: note.title,
              body: note.body.slice(0, BODY_PREVIEW),
              updatedAt: note.updatedAt.toISOString(),
            })),
          };
        },
      }),
      defineTool({
        name: "createNote",
        description: "Save a new note for the user.",
        input: noteInputSchema,
        changesData: true,
        describe: ({ title }) => `Saved a note: ${title}`,
        run: async (content) => {
          const note = await deps.createNote.execute(userId, content);
          return { saved: true, title: note.title };
        },
      }),
    ],
  };
}
