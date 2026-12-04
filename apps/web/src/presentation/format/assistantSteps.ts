import type { AssistantStep } from "@pern/shared";

// What the assistant did, in plain words ("What it did" under the answer)
export function describeStep(step: AssistantStep) {
  if (step.tool === "searchNotes") {
    const text = String(step.input.text ?? "").trim();
    return text
      ? `Searched your notes for “${text}”`
      : "Looked at your latest notes";
  }
  if (step.tool === "createNote") {
    return `Saved a note: ${String(step.input.title ?? "")}`;
  }
  return `Asked for “${step.tool}”`;
}
