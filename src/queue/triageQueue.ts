import { Queue } from "bullmq";
import IORedis from "ioredis";
import "dotenv/config";

export const connection = new IORedis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: null,
  tls:{},
});


export const triageQueue = new Queue("triage-jobs", { connection });
export const triageDeadLetterQueue = new Queue("triage-jobs-dead-letter", { connection });