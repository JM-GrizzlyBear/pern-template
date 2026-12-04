// The agent isn't set up (no AGENT_MODEL in apps/api/.env)
export class AgentOffError extends Error {
  constructor() {
    super("The agent is turned off. See README → AI agent.");
  }
}

// The AI didn't answer (Ollama isn't running, the model isn't downloaded, …)
export class AgentUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("The agent isn't answering right now. Please try again.", { cause });
  }
}
