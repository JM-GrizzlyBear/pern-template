// Talk to the AI agent from the terminal, as one of the users, and watch each
// step of the loop:
//   pnpm agent --user maria "What's on my grocery list?"
import { parseArgs } from "node:util";
import { RunAgent } from "../application/agent/RunAgent.js";
import type { LanguageModel } from "../application/ports/LanguageModel.js";
import { agentToolkits } from "../agentToolkits.js";
import { readEnv } from "../config/env.js";
import { OllamaLanguageModel } from "../infrastructure/ai/OllamaLanguageModel.js";
import { createPool } from "../infrastructure/database/pool.js";
import { PostgresUserRepository } from "../infrastructure/database/PostgresUserRepository.js";
import { SystemClock } from "../infrastructure/time/SystemClock.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { user: { type: "string", short: "u" } },
});
const message = positionals.join(" ").trim();
if (!values.user || !message) {
  console.error('Usage: pnpm agent --user <username> "<message>"');
  process.exit(1);
}

const env = readEnv();
if (!env.agent) {
  console.error("The agent is off: set AGENT_MODEL in apps/api/.env");
  process.exit(1);
}

const pool = createPool(env.databaseUrl);
try {
  const user = await new PostgresUserRepository(pool).findByUsername(
    values.user.toLowerCase(),
  );
  if (!user) throw new Error(`No user called "${values.user}"`);

  // Prints what the AI asks for at each step, so you can watch the loop
  const ollama = new OllamaLanguageModel(env.agent);
  let turn = 0;
  const watched: LanguageModel = {
    reply: async (messages, tools) => {
      turn += 1;
      const last = messages.at(-1);
      if (last?.role === "tool")
        console.log(`   ← result: ${last.content.slice(0, 300)}`);
      const reply = await ollama.reply(messages, tools);
      if (reply.kind === "tool") {
        console.log(
          `${turn}. AI asks: ${reply.call.name}(${JSON.stringify(reply.call.args)})`,
        );
      } else {
        console.log(`${turn}. AI answers.`);
      }
      return reply;
    },
  };

  console.log(`Asking ${env.agent.model} as ${user.username}: ${message}\n`);
  const agent = new RunAgent(watched, agentToolkits(pool), new SystemClock());
  const result = await agent.execute(user.id, message);
  console.log(`\nReply: ${result.reply}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
