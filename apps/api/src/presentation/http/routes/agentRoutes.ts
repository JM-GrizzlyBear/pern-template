import { agentInputSchema } from "@pern/shared";
import { type RequestHandler, Router } from "express";
import type { RunAgent } from "../../../application/agent/RunAgent.js";
import { currentUserId, requireAuth } from "../middleware/requireAuth.js";

// POST /api/agent { message } → { reply, steps }
export function agentRoutes(deps: {
  runAgent: RunAgent;
  limit: RequestHandler;
}) {
  const router = Router();

  router.post("/agent", requireAuth, deps.limit, async (req, res) => {
    const { message } = agentInputSchema.parse(req.body);
    res.json(await deps.runAgent.execute(currentUserId(req), message));
  });

  return router;
}
