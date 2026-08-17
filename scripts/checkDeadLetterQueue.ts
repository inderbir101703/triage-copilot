import "dotenv/config";
import { triageDeadLetterQueue } from "../src/queue/triageQueue";

async function main() {
  const jobs = await triageDeadLetterQueue.getJobs(["completed", "waiting", "active"]);
  console.log(`${jobs.length} jobs in dead letter queue:`);
  for (const job of jobs) {
    console.log(job.data);
  }
  process.exit(0);
}

main();