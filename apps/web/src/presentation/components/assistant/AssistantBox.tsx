import { ASSISTANT_LIMITS } from "@pern/shared";
import { useState, type FormEvent } from "react";
import { useAskAssistant } from "../../../application/assistant/useAssistant";
import { describeStep } from "../../format/assistantSteps";
import { errorMessage, fieldError } from "../../format/errorMessage";
import { ErrorAlert } from "../ui/ErrorAlert";
import { TextField } from "../ui/TextField";
import { buttonPrimary } from "../ui/styles";

const EXAMPLES = [
  "What's on my grocery list?",
  "Remember to call the dentist tomorrow",
];

// Ask about your notes in plain words, or ask it to save one
export function AssistantBox() {
  const [question, setQuestion] = useState("");
  const ask = useAskAssistant();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (question.trim() === "") return;
    ask.mutate(question);
  }

  return (
    <section
      aria-labelledby="assistant"
      className="mt-6 rounded-xl border border-edge bg-white p-5"
    >
      <h2 id="assistant" className="text-lg font-semibold">
        Ask your notes
      </h2>
      <p className="mt-1 text-sm text-muted">
        For example: {EXAMPLES.map((e) => `“${e}”`).join(" or ")}
      </p>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <TextField
            label="Your question"
            value={question}
            onChange={setQuestion}
            maxLength={ASSISTANT_LIMITS.questionMax}
            error={fieldError(ask.error, "question")}
          />
        </div>
        <button
          type="submit"
          disabled={ask.isPending}
          className={buttonPrimary}
        >
          {ask.isPending ? "Thinking…" : "Ask"}
        </button>
      </form>

      {ask.isError && !fieldError(ask.error, "question") && (
        <div className="mt-4">
          <ErrorAlert message={errorMessage(ask.error)} />
        </div>
      )}

      {ask.data && (
        <div role="status" className="mt-4 flex flex-col gap-2">
          <p className="whitespace-pre-wrap rounded-lg bg-gray-50 px-3.5 py-3">
            {ask.data.answer}
          </p>
          {ask.data.steps.length > 0 && (
            <details className="text-sm text-muted">
              <summary className="cursor-pointer">
                What it did ({ask.data.steps.length})
              </summary>
              <ol className="mt-2 list-decimal pl-5">
                {ask.data.steps.map((step, index) => (
                  <li key={index}>{describeStep(step)}</li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
