import { Worker } from "bullmq";
import { connection } from "./triageQueue";

function fakeSlowLLMCall(symptoms: string[]): Promise<string> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(`Simulated response for symptoms: ${symptoms.join(", ")}`);
    }, 5000);
  });
}

export const triageWorker = new Worker(
  "triage-jobs",
  async (job) => {
    console.log(`Processing job ${job.id}...`);
    const result = await fakeSlowLLMCall(job.data.symptoms);
    console.log(`Job ${job.id} done.`);
    return result;
  },
  { connection }
);