import { assistantInputSchema } from "@pern/shared";
import { type RequestHandler, Router } from "express";
import type { AskAssistant } from "../../../application/assistant/AskAssistant.js";
import { noteTools } from "../../../application/assistant/noteTools.js";
import type { CreateNote } from "../../../application/note/CreateNote.js";
import type { ListNotes } from "../../../application/note/ListNotes.js";
import { currentUserId, requireAuth } from "../middleware/requireAuth.js";

// POST /api/assistant { question } → { answer, steps }
export function assistantRoutes(deps: {
  askAssistant: AskAssistant;
  listNotes: ListNotes;
  createNote: CreateNote;
  limit: RequestHandler;
}) {
  const router = Router();

  router.post("/assistant", requireAuth, deps.limit, async (req, res) => {
    const { question } = assistantInputSchema.parse(req.body);
    // The tools are made for this request's user only
    const tools = noteTools(currentUserId(req), deps);
    res.json(await deps.askAssistant.execute(question, tools));
  });

  return router;
}
