import { z } from "zod";

export const ASSISTANT_LIMITS = {
  questionMax: 500,
} as const;

// What the user types into the assistant box
export const assistantInputSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Required")
    .max(
      ASSISTANT_LIMITS.questionMax,
      `At most ${ASSISTANT_LIMITS.questionMax} characters`,
    ),
});

export type AssistantInput = z.input<typeof assistantInputSchema>;

// One tool the agent used, shown under the answer ("What it did")
export interface AssistantStep {
  tool: string;
  input: Record<string, unknown>;
}

export interface AssistantAnswer {
  answer: string;
  steps: AssistantStep[];
}
