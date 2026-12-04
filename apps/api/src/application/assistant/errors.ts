// The assistant isn't set up (no ASSISTANT_MODEL in apps/api/.env)
export class AssistantOffError extends Error {
  constructor() {
    super("The assistant is turned off. See README → Notes assistant.");
  }
}

// The AI didn't answer (Ollama isn't running, the model isn't downloaded, …)
export class AssistantUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("The assistant isn't answering right now. Please try again.", {
      cause,
    });
  }
}
