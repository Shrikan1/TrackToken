# TrackToken

TrackToken estimates LLM API costs from structured workloads and a versioned pricing catalog. The deterministic optimizer calculates savings and produces a shareable snapshot.

The landing page shows an example priced by the existing engine. At `/calculator`, enter up to ten workloads, review the inputs, and consent to create a report accessible to anyone with its link. The calculator restores drafts in the same browser and asks for consent again after edits or a catalog refresh.

## Run locally

Use Node.js 22 and run `npm ci`. Copy `.env.example` to `.env.local` for the report API and fill in the server-only settings.

- `DATABASE_URL` is the Neon PostgreSQL connection URL for the app role. Include `sslmode=require` from the Neon connection settings. [Neon connection guide](https://neon.com/docs/serverless/serverless-driver)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` point to the Redis database for this environment. [Upstash REST configuration](https://upstash.com/docs/redis/features/restapi)
- `REPORT_RATE_LIMIT_SECRET` keys the IP and recipient counters. Generate a random secret of at least 32 bytes with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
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

### Reviewed optimization scenarios

An ordinary report evaluates the current model with the supported cache and batch rates. For an evaluated workload, an operator can register a profile in the server-only `REPORT_SCENARIO_APPROVALS` JSON array and give the caller its ID. The caller opts in by adding `scenarioApprovalId` to the ordinary request. An approval ID identifies public-report evidence and grants no access to private data.

| Profile field | Expected content |
|---|---|
| `id`, `catalogVersion` | A profile identifier such as `evaluated-summary-v1` and the exact catalog version used for the review |
| `workloads[].scope` | All workload fields except `id`, in the order of the request's workload lines |
| `workloads[].replacements` | Optional list of `{ providerId, modelId, evaluation }` for models evaluated on the full workload |
| `workloads[].routing` | Optional `{ routablePercent, rationale, candidates }`, with a whole percentage from 1 to 99, a public explanation of the split, and a list of `{ providerId, modelId, evaluation }` reviewed on that subset |
| `evaluation` | A public record with `id`, an HTTPS `url` without credentials or query parameters, and `checkedOn` in YYYY-MM-DD format |
| `committedCapacityModels` | Optional list of supported `{ providerId, modelId }` pairs approved for the fictional 20% discount on selected standard uncached spend |

Register profiles only after reviewing the full workload or the routing subset and its split rationale against the exact model revision. Publish only evaluation references intended for a public report. The engine still checks the catalog, task tier, model limits, and routing constraints. An unknown, stale, or mismatched profile returns `INVALID_SCENARIO_APPROVAL`. Invalid server configuration fails closed for requests that opt in. [Integration fixture](tests/integration/reports.test.ts)

Reports created with an approval store `result.evidence` alongside their existing totals. It includes the catalog source links and dates, priced scenarios, evaluated routing share and allocation, and public evaluation references. Evidence changes create a fresh snapshot rather than altering an earlier report. Capacity savings remain a separate hypothetical scenario.

## Leads, report email and sharing

Set `LEADS_DATABASE_URL` to a dedicated Neon role on the same branch as `DATABASE_URL`. Grant it schema usage, report identity reads, lead inserts and reads, and updates to the delivery columns. The following grants assume the role is named `tracktoken_leads`.

```sql
GRANT USAGE ON SCHEMA public TO tracktoken_leads;
GRANT SELECT (id, public_slug) ON public.reports TO tracktoken_leads;
GRANT SELECT, INSERT ON public.leads TO tracktoken_leads;
GRANT UPDATE (email_status, email_provider_id, updated_at) ON public.leads TO tracktoken_leads;
```

Set `RESEND_API_KEY` to a sending-only Resend API key and `EMAIL_FROM` to a bare address on its verified sender domain. Keep the key in server-only configuration. Leave open and click tracking disabled for report mail. Set `APP_URL` to the public HTTPS origin, such as `https://tracktoken.example`. Development supports loopback HTTP. [Resend sending setup](https://resend.com/docs/send-with-nextjs) · [Resend tracking settings](https://resend.com/blog/introducing-custom-tracking-domain)

Use Resend's Free plan for this integration. All app instances sharing the same Resend team should use the same Redis database. The app admits up to 100 attempts per UTC day, 3,000 per rolling 31 days, and ten per rolling second. Resend enforces the team's actual quotas across sends and receives. When a quota blocks delivery, the lead and report link remain available. A later submission can resume pending delivery. [Free plan](https://resend.com/pricing) · [Usage limits](https://resend.com/docs/api-reference/rate-limit)

`POST /api/leads` accepts `reportSlug`, `email`, `intent`, and `consent: true`. The contact may add `company`, `role`, and `spendBand`. A valid submission returns `202 { "data": { "status": "received", "reportPath": "/report/…" } }`. For `save_report`, email delivery is attempted after the response. The other intents are `request_call` and `price_alert`. The response confirms the lead was saved, and the report path remains available if delivery fails.

The report uses saved technical monthly savings to choose its primary contact action. Above $1,000 it offers Meterline call interest, below $50 it offers price-drop interest, and from $50 through $1,000 it offers report email. Report email remains available alongside the call and price-drop options. Forms require consent for the selected action and display receipt based on the API acknowledgment. Contact fields stay in memory until submission or navigation.

Share `/report/[slug]` for the public report summary and social card metadata. `/report/[slug]/opengraph-image` serves the PNG. The image reports the saved technical savings in USD and omits private lead fields.

The copy button uses the configured public `APP_URL` when available and the browser origin otherwise. It copies only the saved report path, excluding query strings and fragments. Clipboard failure exposes a selectable URL. Open Graph and Twitter/X use the report-specific PNG.

## Optional AI intake

Set `GEMINI_API_KEY` to a dedicated Gemini Developer API key. The default and only approved intake model is `gemini-3.5-flash-lite`. `AI_DAILY_BUDGET_USD` defaults to 5 and accepts a lower decimal amount. Use the same durable Upstash database with eviction disabled for all instances spending from the production intake project.

Initialize the ledger once in the intended Upstash Redis console before enabling intake on a fresh deployment. The command creates the ledger only when absent.

```text
EVAL "if redis.call('EXISTS', KEYS[1]) == 0 then return redis.call('HSET', KEYS[1], 'day', 0, 'spent', 0, 'pending', 0) end return 0" 1 ai:budget:v1
```

If an existing deployment loses the ledger, restore its accounting state before resuming intake. Unresolved holds survive UTC rollover until billing can be reconciled. Keep the ledger out of cache flush and expiration jobs.

Send `POST /api/intake` a JSON body such as `{"description":"We use GPT-6.2 Sol for chat, 10,000 requests per month."}`. The response contains the catalog version and editable workload lines with IDs and field origins. An intake error includes manual-entry guidance. Intake allows five attempts per hour per trusted IP or shared quota. The global budget applies across clients and instances. See [PROMPTS.md](PROMPTS.md) for the prompt, schemas, and provider pricing.

## Verify

Run `npm run lint`, `npm run type-check`, `npm test`, and `npm run build`. Report and lead integration tests use in-memory PostgreSQL. Intake and email quota tests execute the Redis scripts in a Lua interpreter. The suites simulate Resend, Gemini, and Redis responses. See [TESTS.md](TESTS.md) for coverage.

Run `npm run test:browser` after building to verify the manual calculator against the production app on loopback. Install Playwright's Chromium with `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to the path of an installed Chromium browser.
