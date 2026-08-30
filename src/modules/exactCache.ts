import { connection } from "../queue/triageQueue";

const TTL_SECONDS = 60 * 60 * 24; // 1 day

export function cacheKey(symptoms: string[]): string {
  const normalized = symptoms.map((s) => s.toLowerCase().trim()).sort().join("|");
  return `exact-cache:${normalized}`;
}

export async function checkExactCache(symptoms: string[]): Promise<string | null> {
  const key = cacheKey(symptoms);
  const cached = await connection.get(key);
  return cached;
}

export async function saveToExactCache(symptoms: string[], response: string): Promise<void> {
  const key = cacheKey(symptoms);
  await connection.set(key, response, "EX", TTL_SECONDS);
}