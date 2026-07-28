/**
 * Safety rules layer.
 *
 * This module runs BEFORE any LLM call. It is pure, deterministic,
 * and fully unit-testable — no network calls, no model inference.
 *
 * If a red-flag pattern matches, the pipeline short-circuits straight
 * to an emergency escalation response and the LLM is never invoked.
 */

export interface PatientInput {
  symptoms: string[];   
  ageYears?: number;
  durationHours?: number;
  notes?: string;
}

export interface SafetyResult {
  escalate: boolean;
  severity: "emergency" | "urgent" | "routine";
  reason?: string;
  matchedRule?: string;
}

interface RedFlagRule {
  name: string;
  all?: string[];
  any?: string[];
  severity: "emergency" | "urgent";
  reason: string;
}

const RED_FLAG_RULES: RedFlagRule[] = [
  {
    name: "chest-pain-with-breathing-difficulty",
    all: ["chest pain", "shortness of breath"],
    severity: "emergency",
    reason: "Chest pain combined with breathing difficulty can indicate a cardiac or pulmonary emergency.",
  },
  {
    name: "stroke-symptoms",
    any: ["face drooping", "slurred speech", "one-sided weakness", "arm weakness"],
    severity: "emergency",
    reason: "These are classic stroke warning signs (FAST criteria).",
  },
  {
    name: "suicidal-ideation",
    any: ["suicidal", "want to end my life", "harm myself"],
    severity: "emergency",
    reason: "Requires immediate crisis support, not symptom triage.",
  },
  {
    name: "high-fever-infant",
    all: ["fever"],
    severity: "urgent",
    reason: "Fever in a very young infant warrants prompt medical evaluation.",
  },
];

function normalize(text: string): string {
  return text.toLowerCase().trim();
}

export function evaluateSafety(input: PatientInput): SafetyResult {
  const symptomSet = new Set(input.symptoms.map(normalize));
  const combinedText = [...symptomSet, normalize(input.notes ?? "")].join(" ");

  for (const rule of RED_FLAG_RULES) {
    if (rule.name === "high-fever-infant") {
      const isInfant = input.ageYears !== undefined && input.ageYears < 1;
      if (isInfant && symptomSet.has("fever")) {
        return { escalate: true, severity: rule.severity, reason: rule.reason, matchedRule: rule.name };
      }
      continue;
    }

    const allMatch = rule.all ? rule.all.every((s) => symptomSet.has(s)) : true;
    const anyMatch = rule.any ? rule.any.some((s) => combinedText.includes(s)) : true;

    if (allMatch && anyMatch && (rule.all || rule.any)) {
      return { escalate: true, severity: rule.severity, reason: rule.reason, matchedRule: rule.name };
    }
  }

  return { escalate: false, severity: "routine" };
}