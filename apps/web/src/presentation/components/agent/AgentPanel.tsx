import { AGENT_LIMITS } from "@pern/shared";
import { useState, type FormEvent } from "react";
import { useAgent } from "../../../application/agent/useAgent";
import { errorMessage, fieldError } from "../../format/errorMessage";
import { ErrorAlert } from "../ui/ErrorAlert";
import { TextField } from "../ui/TextField";
import { buttonPrimary } from "../ui/styles";

// Talk to the AI agent: put it on any page, with examples that fit the page.
// It can use every toolkit registered in apps/api/src/agentToolkits.ts.
export function AgentPanel({
  title = "Ask the assistant",
  examples = [],
}: {
  title?: string;
  examples?: string[];
}) {
  const [message, setMessage] = useState("");
  const agent = useAgent();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (message.trim() === "") return;
    agent.mutate(message);
  }

  return (
    <section
      aria-labelledby="agent-panel"
      className="mt-6 rounded-xl border border-edge bg-white p-5"
    >
      <h2 id="agent-panel" className="text-lg font-semibold">
        {title}
      </h2>
      {examples.length > 0 && (
        <p className="mt-1 text-sm text-muted">
          For example: {examples.map((e) => `“${e}”`).join(" or ")}
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <TextField
            label="Your message"
            value={message}
            onChange={setMessage}
            maxLength={AGENT_LIMITS.messageMax}
            error={fieldError(agent.error, "message")}
          />
        </div>
        <button
          type="submit"
          disabled={agent.isPending}
          className={buttonPrimary}
        >
          {agent.isPending ? "Thinking…" : "Send"}
        </button>
      </form>

      {agent.isError && !fieldError(agent.error, "message") && (
        <div className="mt-4">
          <ErrorAlert message={errorMessage(agent.error)} />
        </div>
      )}

      {agent.data && (
        <div role="status" className="mt-4 flex flex-col gap-2">
          <p className="whitespace-pre-wrap rounded-lg bg-gray-50 px-3.5 py-3">
            {agent.data.reply}
          </p>
          {agent.data.steps.length > 0 && (
            <details className="text-sm text-muted">
              <summary className="cursor-pointer">
                What it did ({agent.data.steps.length})
              </summary>
              <ol className="mt-2 list-decimal pl-5">
                {agent.data.steps.map((step, index) => (
                  <li key={index}>{step.summary}</li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
