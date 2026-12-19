# TrackToken

TrackToken estimates LLM API costs from structured workloads and a versioned pricing catalog. The deterministic optimizer calculates savings and produces a shareable snapshot.

## Run locally

Use Node.js 22 and run `npm ci`. Copy `.env.example` to `.env.local` for the report API and fill in the server-only settings.

- `DATABASE_URL` is the Neon PostgreSQL connection URL for the app role. Include `sslmode=require` from the Neon connection settings. [Neon connection guide](https://neon.com/docs/serverless/serverless-driver)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` point to the Redis database for this environment. [Upstash REST configuration](https://upstash.com/docs/redis/features/restapi)
- `REPORT_RATE_LIMIT_SECRET` is a random secret of at least 32 bytes. For example, generate one with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
- Set `REPORT_CLIENT_IP_HEADER` only when the ingress overwrites that header with one validated client IP and all traffic arrives through that ingress. An empty setting shares one quota across clients. When configured, a missing or invalid address makes report creation return 503.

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

## Verify

Run `npm run lint`, `npm run type-check`, `npm test`, and `npm run build`. Integration tests run both SQL migrations against an in-memory PostgreSQL database and exercise the report handlers without external credentials. See [TESTS.md](TESTS.md) for coverage.
