import "dotenv/config";
import { Worker } from "bullmq";
import CircuitBreaker from "opossum";
import OpenAI from "openai";
import { triageDeadLetterQueue } from "./triageQueue";
import { connection } from "./triageQueue";
import { checkCache, saveToCache } from "../modules/semanticCache";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function callLLM(symptoms: string[]): Promise<string> {
  const response = await client.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 500,
    messages: [
      {
        role: "system",
        content: "You are a cautious health information assistant. Never diagnose. Always recommend seeing a doctor. Keep the answer brief.",
      },
      {
        role: "user",
        content: `Patient reports these symptoms: ${symptoms.join(", ")}. Give general, cautious information.`,
      },
    ],
  });

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response generated.");
  return text;
}

async function embedText(text: string): Promise<number[]> {
  const response = await client.embeddings.create({
    model: "text-embedding-3-small",
    input: text,
  });
  return response.data[0].embedding;
}

//circuitbreaker , if no response for 10 seconds then it assumes failure and 50% calls should fail to become open and half open after 30s
const breaker = new CircuitBreaker(callLLM, {
  timeout: 10000,
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
});

breaker.on("open", () => console.log("Circuit breaker OPEN — OpenAI calls paused"));
breaker.on("halfOpen", () => console.log("Circuit breaker HALF-OPEN — testing OpenAI"));
breaker.on("close", () => console.log("Circuit breaker CLOSED — OpenAI calls resumed"));

export const triageWorker = new Worker(
  "triage-jobs",
  async (job) => {
    console.log(`Processing job ${job.id}...`);

    const queryText = job.data.symptoms.join(", ");
    const embedding = await embedText(queryText);

    const cached = await checkCache(embedding);
    if (cached.hit && cached.response) {
      console.log(`Job ${job.id}: cache hit`);
      return cached.response;
    }

    console.log(`Job ${job.id}: cache miss, calling LLM`);
    const result = await breaker.fire(job.data.symptoms) as string;
    await saveToCache(queryText, embedding, result);

    console.log(`Job ${job.id} done.`);
    return result;
  },
  { connection }
);

triageWorker.on("failed", async (job, err) => {
  if (!job) return;

  const attemptsMade = job.attemptsMade;
  const maxAttempts = job.opts.attempts ?? 1;

  if (attemptsMade >= maxAttempts) {
    console.log(`Job ${job.id} permanently failed after ${attemptsMade} attempts. Moving to dead letter queue.`);
    await triageDeadLetterQueue.add("dead-triage-job", {
      originalJobId: job.id,
      symptoms: job.data.symptoms,
      failedReason: err.message,
      failedAt: new Date().toISOString(),
    });
  }
});