import { Router, Request, Response } from "express";
import { z } from "zod";
import {pool} from "../db/client";
import { triageQueue } from "../queue/triageQueue";
import { evaluateSafety } from "../modules/safetyRules";

export const triageRouter = Router();

const TriageRequestSchema = z.object({
  symptoms: z.array(z.string()).min(1),
  ageYears: z.number().optional(),
  notes: z.string().optional(),
});

triageRouter.post("/triage", async (req: Request, res: Response) => {
  const parsed = TriageRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
  }

  const safety = evaluateSafety(parsed.data);

  if (safety.escalate) {
     await pool.query(
    `INSERT INTO triage_sessions (symptoms, age_years, notes, safety_escalated, safety_matched_rule, severity)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      parsed.data.symptoms,
      parsed.data.ageYears ?? null,
      parsed.data.notes ?? null,
      true,
      safety.matchedRule ?? null,
      safety.severity,
    ]
  );
    return res.status(200).json({ escalate: true, severity: safety.severity, reason: safety.reason });
  }

//adding retries limit and delay in case of failed job
 const job = await triageQueue.add(
  "process-triage",
  { symptoms: parsed.data.symptoms },
  {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
  }
);

  return res.status(202).json({
    escalate: false,
    message: "Request queued for processing",
    jobId: job.id,
  });
});
triageRouter.get("/triage/:jobId", async (req: Request, res: Response) => {
    const jobId = req.params.jobId as string;
  const job = await triageQueue.getJob(jobId);
  if (!job) return res.status(404).json({ error: "Job not found" });

  const state = await job.getState();
  const result = job.returnvalue;

  return res.json({ jobId: job.id, state, result });
});
triageRouter.post("/triage", (req: Request, res: Response) => {
  const parsed = TriageRequestSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
  }

  const safety = evaluateSafety(parsed.data);

  return res.status(200).json({
    escalate: safety.escalate,
    severity: safety.severity,
    reason: safety.reason,
  });
});