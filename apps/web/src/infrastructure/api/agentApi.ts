import type { AgentReply } from "@pern/shared";
import { request } from "./http";

export async function sendToAgent(message: string) {
  return await request<AgentReply>("/api/agent", "POST", { message });
}
