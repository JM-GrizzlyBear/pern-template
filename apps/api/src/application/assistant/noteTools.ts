import { noteInputSchema } from "@pern/shared";
import { z } from "zod";
import type { ToolDefinition } from "../ports/LanguageModel.js";
import type { CreateNote } from "../note/CreateNote.js";
import type { ListNotes } from "../note/ListNotes.js";

// A tool the assistant can use: what the AI is told about it, the arguments it
// must send (checked with zod before anything runs), and what it does
export interface AssistantTool {
  definition: ToolDefinition;
  run(args: unknown): Promise<unknown>;
}

const searchInput = z.object({
  text: z.string().trim().max(100).default(""),
});

// How much of each note the AI sees (enough to answer, not the whole notebook)
const BODY_PREVIEW = 1000;
const MAX_RESULTS = 10;

function tool<Schema extends z.ZodType>(
  name: string,
  description: string,
  input: Schema,
  run: (args: z.output<Schema>) => Promise<unknown>,
): AssistantTool {
  return {
    definition: {
      name,
      description,
      // The same zod schema checks the arguments and describes them to the AI
      parameters: z.toJSONSchema(input, { io: "input" }),
    },
    run: async (args) => await run(input.parse(args)),
  };
}

// The tools for one signed-in user. userId comes from the session, never from
// the AI: whatever the AI asks, it can only see and add this user's notes.
export function noteTools(
  userId: string,
  deps: { listNotes: ListNotes; createNote: CreateNote },
): AssistantTool[] {
  return [
    tool(
      "searchNotes",
      "Find the user's notes whose title or text contains some words. " +
        "Leave text empty to get the most recently changed notes.",
      searchInput,
      async ({ text }) => {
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
    ),
    tool(
      "createNote",
      "Save a new note for the user. Only when they ask to write, add, save or remember something.",
      noteInputSchema,
      async (content) => {
        const note = await deps.createNote.execute(userId, content);
        return { saved: true, title: note.title };
      },
    ),
  ];
}
