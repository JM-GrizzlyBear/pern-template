import { z } from "zod";

export const AGENT_LIMITS = {
  messageMax: 1000,
} as const;

// What the user types to the agent
export const agentInputSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Required")
    .max(
      AGENT_LIMITS.messageMax,
      `At most ${AGENT_LIMITS.messageMax} characters`,
    ),
});

export type AgentInput = z.input<typeof agentInputSchema>;

// One tool the agent used, shown under the reply ("What it did")
export interface AgentStep {
  tool: string;
  // In plain words, e.g. "Searched your notes for “rice”"
  summary: string;
  // The tool changed data (the website then fetches its lists again)
  changedData: boolean;
}

export interface AgentReply {
  reply: string;
  steps: AgentStep[];
}
