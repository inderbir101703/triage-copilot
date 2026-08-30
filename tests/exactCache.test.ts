import { cacheKey } from "../src/modules/exactCache";

describe("cacheKey", () => {
  it("produces the same key regardless of symptom order", () => {
    const key1 = cacheKey(["fever", "cough"]);
    const key2 = cacheKey(["cough", "fever"]);
    expect(key1).toBe(key2);
  });

  it("normalizes casing and whitespace", () => {
    const key1 = cacheKey(["Mild Cough"]);
    const key2 = cacheKey(["  mild cough  "]);
    expect(key1).toBe(key2);
  });

  it("produces different keys for different symptoms", () => {
    const key1 = cacheKey(["cough"]);
    const key2 = cacheKey(["headache"]);
    expect(key1).not.toBe(key2);
  });
});