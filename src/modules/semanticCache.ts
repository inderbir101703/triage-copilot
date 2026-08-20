import { pool } from "../db/client";

const SIMILARITY_THRESHOLD = 0.95;

export interface CacheResult {
  hit: boolean;
  response?: string;
}

export async function checkCache(embedding: number[]): Promise<CacheResult> {
  try{   
  const vectorLiteral = `[${embedding.join(",")}]`;

  const { rows } = await pool.query(
    `SELECT id, response, 1 - (embedding <=> $1::vector) AS similarity
     FROM response_cache
     ORDER BY embedding <=> $1::vector
     LIMIT 1`,
    [vectorLiteral]
  );
  if (rows.length === 0 || parseFloat(rows[0].similarity) < SIMILARITY_THRESHOLD) {
    return { hit: false };
  }

  await pool.query(`UPDATE response_cache SET hit_count = hit_count + 1 WHERE id = $1`, [rows[0].id]);

  return { hit: true, response: rows[0].response };
  } catch (err) {
    console.error("checkCache: ERROR", err);
    throw err;
  }
}

export async function saveToCache(queryText: string, embedding: number[], response: string): Promise<void> {
  const vectorLiteral = `[${embedding.join(",")}]`;
  await pool.query(
    `INSERT INTO response_cache (query_text, embedding, response) VALUES ($1, $2::vector, $3)`,
    [queryText, vectorLiteral, response]
  );
}