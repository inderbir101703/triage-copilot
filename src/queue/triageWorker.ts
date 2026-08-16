import "dotenv/config";
import { Worker } from "bullmq";
import { connection } from "./triageQueue";
import OpenAI from "openai";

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

  return response.choices[0]?.message?.content ?? "No response generated.";
}

export const triageWorker = new Worker(
  "triage-jobs",
  async (job) => {
    console.log(`Processing job ${job.id}...`);
    const result = await callLLM(job.data.symptoms);
    console.log(`Job ${job.id} done.`);
    return result;
  },
  { connection }
);