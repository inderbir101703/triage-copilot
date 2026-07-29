import { evaluateSafety } from "../src/modules/safetyRules";

describe("evaluateSafety", () => {
  it("escalates on chest pain + shortness of breath", () => {
    const result = evaluateSafety({ symptoms: ["chest pain", "shortness of breath"] });
    expect(result.escalate).toBe(true);
    expect(result.severity).toBe("emergency");
  });

  it("does not escalate on chest pain alone", () => {
    const result = evaluateSafety({ symptoms: ["chest pain"] });
    expect(result.escalate).toBe(false);
  });

  it("returns routine severity for a benign symptom set", () => {
    const result = evaluateSafety({ symptoms: ["mild cough", "runny nose"] });
    expect(result.escalate).toBe(false);
    expect(result.severity).toBe("routine");
  });
});