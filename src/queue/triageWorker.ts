import "dotenv/config";
import { Worker } from "bullmq";
import CircuitBreaker from "opossum";
import OpenAI from "openai";
import { pool } from "../db/client";
import { triageDeadLetterQueue } from "./triageQueue";
import { connection } from "./triageQueue";
import { checkCache, saveToCache } from "../modules/semanticCache";
import { checkExactCache, saveToExactCache } from "../modules/exactCache";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
interface LLMResult {
  text: string;
  tokensUsed: number;
}
async function callLLM(symptoms: string[]): Promise<LLMResult> {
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
  return {text,
     tokensUsed: response.usage?.total_tokens ?? 0
  };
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
    const startTime = Date.now();
    console.log(`Processing job ${job.id}...`);

//exact cache
const exactHit = await checkExactCache(job.data.symptoms);
    if (exactHit) {
      const latencyMs = Date.now() - startTime;
      console.log(`Job ${job.id}: exact cache hit (${latencyMs}ms)`);

      await pool.query(
        `INSERT INTO triage_sessions (symptoms, safety_escalated, severity, llm_response, cache_hit, job_id, latency_ms, tokens_used)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [job.data.symptoms, false, "routine", exactHit, true, job.id, latencyMs, 0]
      );

      return exactHit;
    }



   // not exact cache, but semantic cache
    const queryText = job.data.symptoms.join(", ");
    const embedding = await embedText(queryText);
 
    const cached = await checkCache(embedding);
   let result: string;
    let cacheHit = false;
    let tokensUsed = 0;

    if (cached.hit && cached.response) {
      console.log(`Job ${job.id}: cache hit`);
      result = cached.response;
      cacheHit = true;
    }
    else{ 

    console.log(`Job ${job.id}: cache miss, calling LLM`);
  const llmResult = await breaker.fire(job.data.symptoms) as LLMResult;
      result = llmResult.text;
      tokensUsed = llmResult.tokensUsed;
      await saveToCache(queryText, embedding, result);
  
  }
 await saveToExactCache(job.data.symptoms, result);
 const latencyMs = Date.now() - startTime;
    console.log(`Job ${job.id} done in ${latencyMs}ms (cache: ${cacheHit}, tokens: ${tokensUsed})`);

    await pool.query(
      `INSERT INTO triage_sessions (symptoms, safety_escalated, severity, llm_response, cache_hit, job_id, latency_ms, tokens_used)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [job.data.symptoms, false, "routine", result, cacheHit, job.id, latencyMs, tokensUsed]
    );

    return result;
},
  { connection }
);

triageWorker.on("failed", async (job, err) => {
  if (!job) return;

  console.error(`Job ${job.id} attempt failed:`, err.message);
    console.log(`Job ${job.id} attempt failed:`, err.message);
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