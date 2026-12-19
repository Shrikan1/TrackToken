# TrackToken

TrackToken estimates LLM API costs from structured workloads and a versioned pricing catalog. The deterministic optimizer calculates savings and produces a shareable snapshot.

## Run locally

Use Node.js 22 and run `npm ci`. Copy `.env.example` to `.env.local` for the report API and fill in the server-only settings.

- `DATABASE_URL` is the Neon PostgreSQL connection URL for the app role. Include `sslmode=require` from the Neon connection settings. [Neon connection guide](https://neon.com/docs/serverless/serverless-driver)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` point to the Redis database for this environment. [Upstash REST configuration](https://upstash.com/docs/redis/features/restapi)
- `REPORT_RATE_LIMIT_SECRET` keys the report and intake IP counters. Generate a random secret of at least 32 bytes with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
- Set `REPORT_CLIENT_IP_HEADER` only when the ingress overwrites that header with one validated client IP and all traffic arrives through that ingress. An empty setting gives each endpoint one shared quota. When configured, a missing or invalid address returns 503 on the rate-limited routes.

Use `psql` and an administrative connection to the intended Neon branch to apply the tracked migrations in order. The example assumes the administrative URL is available in your shell as `DATABASE_MIGRATION_URL`.

```bash
psql "$DATABASE_MIGRATION_URL" -v ON_ERROR_STOP=1 -f db/migrations/0001_initial.sql
psql "$DATABASE_MIGRATION_URL" -v ON_ERROR_STOP=1 -f db/migrations/0002_report_fingerprint.sql
```

For a branch that already has `0001_initial.sql`, apply only `0002_report_fingerprint.sql`. Give the app role `USAGE` on the schema and `SELECT, INSERT` on `public.reports`. Keep table ownership, update and delete privileges, and access to `leads` with separate roles. Run `npm run dev` after setup.

## Reports API

Get the current catalog and model IDs from `GET /api/models`. Send `POST /api/reports` with `Content-Type: application/json`, the returned `catalogVersion`, `publicDisclosureAccepted: true`, and one to ten `workloads` matching the [workload contract](docs/DATA_DESIGN.md#2-workload-contract). A successful creation returns `201 { "data": { "slug": "…" } }`. A replay returns the same slug with `200`.

`GET /api/reports/[slug]` returns `200 { "data": { … } }` containing the public-by-link snapshot. Share the URL only with people who should see the workload volumes and costs. The API serves stored snapshots even when the current catalog or engine has changed.

Both endpoints include `X-Request-Id`, `Cache-Control: no-store`, and `X-Robots-Tag: noindex, nofollow`. Errors use `{ "error": { "code": "…", "message": "…" } }`. Creation limits requests to 16 KiB and 20 attempts per 60-second Redis window per trusted client IP or shared quota. A 429 response includes `Retry-After` in seconds.

## Optional AI intake

Set `GEMINI_API_KEY` to a dedicated Gemini Developer API key. The default and only approved intake model is `gemini-3.5-flash-lite`. `AI_DAILY_BUDGET_USD` defaults to 5 and accepts a lower decimal amount. Use the same durable Upstash database with eviction disabled for all instances spending from the production intake project.

Initialize the ledger once in the intended Upstash Redis console before enabling intake on a fresh deployment. The command creates the ledger only when absent.

```text
EVAL "if redis.call('EXISTS', KEYS[1]) == 0 then return redis.call('HSET', KEYS[1], 'day', 0, 'spent', 0, 'pending', 0) end return 0" 1 ai:budget:v1
```

If an existing deployment loses the ledger, restore its accounting state before resuming intake. Unresolved holds survive UTC rollover until billing can be reconciled. Keep the ledger out of cache flush and expiration jobs.

Send `POST /api/intake` a JSON body such as `{"description":"We use GPT-6.2 Sol for chat, 10,000 requests per month."}`. The response contains the catalog version and editable workload lines with IDs and field origins. An intake error includes manual-entry guidance. Intake allows five attempts per hour per trusted IP or shared quota. The global budget applies across clients and instances. See [PROMPTS.md](PROMPTS.md) for the prompt, schemas, and provider pricing.

## Verify

Run `npm run lint`, `npm run type-check`, `npm test`, and `npm run build`. Report integration tests use in-memory PostgreSQL. Intake tests run the budget scripts in a Lua interpreter with a Redis command fixture and simulate Gemini responses. See [TESTS.md](TESTS.md) for coverage.
