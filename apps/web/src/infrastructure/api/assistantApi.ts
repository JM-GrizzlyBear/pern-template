import type { AssistantAnswer } from "@pern/shared";
import { request } from "./http";

export async function askAssistant(question: string) {
  return await request<AssistantAnswer>("/api/assistant", "POST", {
    question,
  });
}
