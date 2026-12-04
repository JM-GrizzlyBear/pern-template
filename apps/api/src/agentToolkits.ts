import type { Pool } from "pg";
import type { Toolkit } from "./application/agent/AgentTool.js";
import { CreateNote } from "./application/note/CreateNote.js";
import { ListNotes } from "./application/note/ListNotes.js";
import { noteToolkit } from "./application/note/noteToolkit.js";
import { PostgresNoteRepository } from "./infrastructure/database/PostgresNoteRepository.js";

// Every feature the AI agent can use. Add your own feature's toolkit here
// (see application/note/noteToolkit.ts), and remove the notes one when you
// remove the notes. Used by the API (buildApp.ts) and `pnpm agent`.
export function agentToolkits(pool: Pool): Toolkit[] {
  const notes = new PostgresNoteRepository(pool);
  return [
    noteToolkit({
      listNotes: new ListNotes(notes),
      createNote: new CreateNote(notes),
    }),
  ];
}
