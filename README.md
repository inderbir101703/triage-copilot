# Triage Copilot

An AI-assisted symptom triage backend built in Node.js/TypeScript. Given
reported symptoms, it runs a deterministic safety-rules check, retrieves
grounded medical reference content, and produces a cautious response —
routed through an async job queue with real production reliability
patterns: retries, a circuit breaker, a dead letter queue, and two-layer
caching.

**This is a portfolio project, not a medical device.** It is not validated
for clinical use. See Limitations below.

## Why this exists

Most "AI health chatbot" demos are a thin wrapper around a single LLM
call — no safety layer, no resilience to API failures, no caching, no
observability. This project is my attempt to build the version that would
actually matter in production: emergencies are caught by deterministic
rules before any model is invoked, slow LLM calls never block the API,
failures are retried and eventually quarantined rather than silently
lost, and every request is measured.

## Architecture

```
Client
  |
Express API (validation via zod)
  |
Safety rules layer (pure TS, unit tested)
  |
  +--[emergency]--> logged to Postgres, returned immediately, no LLM call
  |
  +--[not emergency]--> job added to BullMQ / Redis queue
                              |
                        Worker (horizontally scalable — run N instances)
                              |
                        1. Exact-match cache check (Redis, no API call)
                              |
                        2. Semantic cache check (Postgres + pgvector,
                           requires one embeddings call)
                              |
                        3. Cache miss -> OpenAI chat completion,
                           wrapped in a circuit breaker with retries
                           and exponential backoff
                              |
                        Result saved to both cache layers
                              |
                        Every request logged to Postgres:
                        symptoms, response, cache hit/miss, latency,
                        tokens used
                              |
                        Jobs that exhaust all retries move to a
                        dead letter queue instead of being lost
```

## Setup

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL, REDIS_URL, OPENAI_API_KEY
# run schema.sql against your Postgres instance (Neon web SQL editor or psql)
npm run dev             # starts the API server
npm run worker          # starts a worker (run multiple times to scale horizontally)
```

## Testing

```bash
npm run test
```

Pure logic — the safety rules engine and cache key normalization — is
unit tested. Infrastructure-touching code (the worker, Postgres queries,
OpenAI calls) was verified through manual end-to-end testing rather than
mocked integration tests, which is the pragmatic tradeoff at this
project's scale; a larger team would add integration tests against real
or containerized dependencies.

## Reliability patterns implemented

- **Retries with exponential backoff** — transient LLM API failures are
  retried automatically (3 attempts) rather than failing the request outright.
- **Circuit breaker** (via `opossum`) — if failures exceed a threshold, the
  breaker opens and stops attempting calls for a cooldown period, failing
  fast instead of queuing up slow timeouts during an outage.
- **Dead letter queue** — jobs that exhaust all retries are moved to a
  separate queue rather than silently disappearing, so failures stay
  visible and recoverable.
- **Two-layer caching** — an exact-match layer in Redis (zero API calls on
  a repeat of identical text) sits in front of a semantic layer in
  Postgres/pgvector (catches paraphrased-but-equivalent queries via
  cosine similarity on embeddings).
- **Horizontal scaling** — the worker is stateless; running multiple
  instances lets BullMQ distribute jobs across them automatically, with
  no code changes.

## Observability

Every request logs latency and token usage to `triage_sessions`. From my
own test runs:

- Cache hit rate: ~80% on a small repeated/paraphrased test set
- Exact-match hits: near-instant (single-digit to low-double-digit ms),
  zero API calls
- Semantic cache hits: still require one embeddings call, so the latency
  win over a full LLM call is smaller than the exact-match layer's — this
  gap is why the exact-match layer was added
- Cache misses: full round trip through embeddings + chat completion,
  averaging several seconds

## What's intentionally not built

- Frontend — this repo is the API only
- User accounts/auth — every request is currently anonymous
- PII redaction on the free-text `notes` field — a user could type
  identifying information into it, and nothing currently strips that
  before storage or before it's sent to OpenAI
- Data retention policy — nothing currently expires old rows in
  `triage_sessions`

## Limitations (read before trusting any output)

- The red-flag rule list is a starting point, not clinically validated —
  it would need review by a medical professional before any real-world use.
- Grounded LLM output can still be wrong; caching reduces redundant calls,
  it doesn't improve accuracy.
- Nothing here should delay someone from calling emergency services if
  they believe they're having one.