import { z } from "zod";
import type { ToolDefinition } from "../ports/LanguageModel.js";

// A tool the agent can use: what the AI is told about it, and what it does.
// Our code runs it; the AI only asks for it by name.
export interface AgentTool {
  definition: ToolDefinition;
  // Changes data (creates, updates, deletes) rather than only reading it
  changesData: boolean;
  // What it did, in plain words, for "What it did" under the reply
  describe(args: Record<string, unknown>): string;
  // Checks the arguments, then runs. Wrong arguments throw a ZodError,
  // which the agent sends back to the AI so it can try again.
  run(args: unknown): Promise<unknown>;
}

// A feature's tools for one logged-in user, plus what the AI should know to
// use them well. Register toolkits in src/agentToolkits.ts.
export interface Toolkit {
  // Added to the agent's instructions, e.g. "Use searchNotes to look things up"
  instructions?: string;
  // userId comes from the session, never from the AI: build every tool so it
  // can only reach this user's data
  tools(userId: string): AgentTool[];
}

// Makes a tool from a zod schema: the same schema checks the arguments and
// describes them to the AI (as JSON Schema)
export function defineTool<Schema extends z.ZodType>(tool: {
  name: string;
  // The AI reads this to decide when to use the tool: write it like an
  // instruction to a person
  description: string;
  input: Schema;
  changesData?: boolean;
  describe?: (args: z.output<Schema>) => string;
  run: (args: z.output<Schema>) => Promise<unknown>;
}): AgentTool {
  return {
    definition: {
      name: tool.name,
      description: tool.description,
      parameters: z.toJSONSchema(tool.input, { io: "input" }),
    },
    changesData: tool.changesData ?? false,
    describe: (args) => {
      const parsed = tool.input.safeParse(args);
      return parsed.success && tool.describe
        ? tool.describe(parsed.data)
        : `Used ${tool.name}`;
    },
    run: async (args) => await tool.run(tool.input.parse(args)),
  };
}
