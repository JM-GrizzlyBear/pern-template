import { describe, expect, it } from "vitest";
import { describeStep } from "./assistantSteps";

describe("describeStep", () => {
  it("explains each tool in plain words", () => {
    expect(
      describeStep({ tool: "searchNotes", input: { text: "dentist" } }),
    ).toBe("Searched your notes for “dentist”");
    expect(describeStep({ tool: "searchNotes", input: { text: "" } })).toBe(
      "Looked at your latest notes",
    );
    expect(
      describeStep({
        tool: "createNote",
        input: { title: "Buy rice", body: "" },
      }),
    ).toBe("Saved a note: Buy rice");
    expect(describeStep({ tool: "somethingElse", input: {} })).toBe(
      "Asked for “somethingElse”",
    );
  });
});
