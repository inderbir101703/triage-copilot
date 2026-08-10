import { Router, Request, Response } from "express";
import { z } from "zod";
import { evaluateSafety } from "../modules/safetyRules";

export const triageRouter = Router();

const TriageRequestSchema = z.object({
  symptoms: z.array(z.string()).min(1),
  ageYears: z.number().optional(),
  notes: z.string().optional(),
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