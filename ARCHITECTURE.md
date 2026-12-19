# TrackToken — Architecture

Status: backend implemented; final live email verification is pending configuration | v0.1 | 2026-12-19

This document describes the implemented architecture. [TESTS.md](TESTS.md) records automated results separately from live service checks, including configuration blockers and items that have not been verified. Load targets and unrun checks are not presented as completed results.

## 1. System overview

TrackToken is a no-login, text-LLM workload cost estimator and optimization report generator. It is a modular monolith deployed as one Next.js application. The AI intake is optional; calculations and recommendations are deterministic and independent of any LLM.

```mermaid
flowchart TD
    U[Visitor] --> UI[Next.js pages and client workload state]
    UI --> A[Route handlers and validation]
    A --> I[AI intake service]
    I --> R[(Redis rate limits and budget)]
    I --> L[LLM provider]
    I --> UI
    A --> E[Pure TypeScript cost engine]
    C[Versioned pricing and quality catalog] --> E
    E --> S[Report service]
    S --> P[(Neon PostgreSQL)]
    A --> S
    A --> R
    A --> D[Lead and email service]
    D --> P
    D --> M[Resend Email API]
    P --> V[Public-safe report and OG image]
    V --> U
```

## 2. Stack and rationale

- Next.js App Router and TypeScript: one codebase and deployment, server-rendered landing/report pages and typed API boundaries.
- Tailwind and selected shadcn/ui primitives: custom responsive design, accessible controls, no prebuilt dashboard template.
- Zustand with localStorage: reload-safe editable workload drafts. Persist only structured workload data, not raw prompts, email or secrets.
- Zod: validate untrusted input and LLM output at server boundaries; share schemas with UI where appropriate.
- Neon PostgreSQL and Drizzle: durable reports and leads, explicit migrations and typed queries. Pricing is maintained as reviewed, version-controlled data instead of editable database tables for the MVP.
- Upstash Redis: distributed atomic request limits and budget reservations across server instances. Fail closed on AI endpoint if the limiter is unavailable.
- Resend Email API: transactional report delivery over HTTPS using a server-only, sending-only API key and a verified sender domain. [Resend Email API](https://resend.com/docs/api-reference/emails/send-email)
- Vitest, Playwright and GitHub Actions: independent engine tests, schema tests and key end-to-end flows. CI runs lint, type-check and tests on pushes to main.
- Vercel: managed Next.js hosting. Validate runtime limits, quotas and account access before deployment.
- AI provider adapter: Gemini 3.5 Flash-Lite uses the Interactions API's standard tier for one stateless structured-output call. The calculation catalog and the intake provider have independent configuration. [Intake prompt and verification](PROMPTS.md)

## 3. Data flow

The Milestone 10 landing and calculator entry are static Server Components in a common root layout. Tailwind tokens and a locally served Geist font define the shared interface. The landing example prices synthetic inputs through the existing optimizer during prerendering. Report rendering still reads the stored snapshot on the server.

1. Visitor enters one or more manual workload lines or submits a bounded plain-English description.
2. Intake route validates request size, applies per-IP rate limits, reserves maximum plausible AI cost, then calls the configured model with a constrained JSON schema, fixed output limit and timeout. No tools or external actions are available to the model.
3. Validate the returned draft against Zod and the model catalog. Unknown fields remain unresolved; inferred values are explicitly labeled. Failure returns a recoverable manual-entry state. Do not calculate before confirmation.
4. The visitor reviews and confirms the structured workloads. The browser submits only validated workload inputs, never trusted prices or savings.
5. The server loads the pinned catalog and engine version. For an opt-in request it matches a server-owned approval against the catalog and the full ordered set of workload inputs. It passes only the applicable model identities and reviewed routing split to the existing optimizer, then snapshots the computed result and public evidence. Manual mode uses no LLM.
6. Persist the public-safe snapshot and return an opaque randomly generated slug. Public pages and OG images read only that snapshot. Show a disclosure before generation that workload volumes and costs appear on a public-by-link report.
7. Optional lead capture validates consent and stores a private lead with the selected intent. A `save_report` submission schedules one claimable email, while call and price-alert intents record interest. Delivery failures leave the lead and report available.

## 4. API surface

| Method | Endpoint | Responsibility |
|---|---|---|
| GET | /api/models | Public catalog, sources and version |
| POST | /api/intake | Bounded text to validated draft or manual fallback |
| POST | /api/reports | Validate confirmed workloads, calculate with the current catalog, and save or replay a report |
| GET | /api/reports/[slug] | Read a versioned public snapshot by slug |
| POST | /api/leads | Rate-limited consent and lead capture with a uniform acknowledgment |
| GET | /report/[slug] | Saved report summary with link to data and social metadata |
| GET | /report/[slug]/opengraph-image | Dynamic share image (framework route convention) |

Return stable error codes for validation failures, rate limits, unavailable AI and missing reports. Bound workload count, token counts, requests and payload bytes. Do not accept client-supplied pricing or savings. The server-rendered report may access the report service directly instead of making an internal HTTP call.

## 5. Data storage

- Reports store an internal UUID and unique fingerprint, a unique public slug, catalog, engine and schema versions, JSONB workload and result snapshots, and the creation time. The app role can select and insert reports. The public queries select only fields covered by the versioned response contract.
- Leads are private and use the existing unique tuple of report ID, normalized email and intent. The app records the original consent time and optional lead fields. A dedicated Neon role reads report identity columns and manages lead delivery state. Public report and preview queries use the report role.
- Redis keys: scoped IP limits, per-day AI spend counters and unique reservation records with appropriate expiration. Redis is not the canonical report or lead store.

Use parameterized ORM queries, server-only credentials and migrations in version control. Do not store raw intake text in logs. Define retention/deletion and consent behavior before launch. Public-by-link is not private; use random non-sequential slugs and noindex metadata to discourage indexing.

The report repository uses Drizzle over Neon HTTP. PostgreSQL's unique constraints resolve simultaneous fingerprint and slug conflicts. Each conflict lookup runs as a separate statement so it can see the committed row. Both routes disable response caching and log only the route operation, stable error code and server-generated request ID on service failures. [Drizzle insert API](https://orm.drizzle.team/docs/insert)

Reviewed scenario evidence occupies an optional field of the existing result JSONB. This keeps earlier snapshots readable without a migration. The report fingerprint includes the matched approval for those reports so a revised evaluation cannot replay to a row with older evidence. Intake, report and lead limits apply as before. [Approval configuration](README.md#reviewed-optimization-scenarios)

### Report email and previews

The lead endpoint returns `202` with the public report path for every valid saved submission, including duplicates. A Next.js `after` callback performs delivery without revealing provider timing or prior delivery state in the response. It claims `pending` as `sending` in one conditional update before contacting Resend. Concurrent callbacks can claim the row once. Recipient limits are keyed by a hash of the normalized address, separately from the per-IP submission limit. The Resend idempotency key is derived from the private lead ID. [Next.js `after` lifecycle](https://nextjs.org/docs/app/api-reference/functions/after) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

Redis atomically reserves one slot per outbound attempt across app instances. The app allows 100 attempts per UTC calendar day, 3,000 per rolling 31 days, and ten per rolling second. Failed and ambiguous attempts keep their slots until the window expires. Use one shared Redis database for all instances on the same Resend team. Resend also enforces team-wide limits that include other senders and inbound messages. [Resend pricing](https://resend.com/pricing) · [Usage limits](https://resend.com/docs/api-reference/rate-limit)

Resend acceptance records `accepted` and the provider email ID. A definite rejection records `failed`. A documented Resend quota or rate rejection leaves delivery `pending` for a later submission. Timeouts, server errors, and idempotency conflicts record `unknown`. A process interruption or database write failure after claiming leaves a fenced `sending` row. Reconcile the provider outcome before releasing an ambiguous or stranded claim. Resend retains idempotency keys for 24 hours. [Resend errors](https://resend.com/docs/api-reference/errors) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

The user receives the canonical report link built from the configured `APP_URL`. The report page serves a summary and declares a large Twitter/X card. Next.js generates a 1200 × 630 PNG from the stored monthly and annual technical savings. The image and page read the same public snapshot. Image responses disable caching and indexing.

## 6. Deterministic cost engine

Separate modules for catalog, eligibility, baseline pricing, traffic segments, candidate evaluation and savings attribution. Use decimal arithmetic or explicitly scaled integer units with a documented rounding policy. Round only for display.

For each workload, baseline monthly cost = monthly requests × (input tokens × input rate + output tokens × output rate) / 1,000,000. Baseline is an estimate at stated list-price assumptions, not an invoice. Make existing discounts, reasoning-token assumptions and excluded charges explicit. Annual estimates assume unchanged monthly demand and rates.

Candidate eligibility checks task-specific quality tier, context length, output limit and known capability constraints. The quality matrix is separate from model size or marketing tier; placements must have public evidence in MODEL_TIERS.md. Unverified models are not recommended as equivalent. A cheaper model still needs evaluation on real prompts before migration.

Compare baseline, eligible full replacement and routing alternatives. Routing keeps the current model for the harder share and uses an eligible smaller model for the easy share, with a clearly stated task-specific split; zero routing where unsupported. Evaluate each scenario using disjoint synchronous and batch segments; apply cached reads, cache writes, misses and storage charges using each model's documented behavior. Enforce cacheable-prefix minimums, cache/batch compatibility, availability, context-based price brackets and time-based price schedules. Use conservative assumptions for unknown hit rate, existing discounts and traffic timing; expose them to users. Do not assume all repeated tokens are cache hits.

Choose the lowest valid estimated cost including baseline as a candidate. Attribute savings by successive valid marginal changes on the selected scenario; model replacement and routing are alternatives, not automatically cumulative. Use a fixed documented lever order and ensure the breakdown sums exactly to baseline minus optimized cost. Show top three eligible model options where available; disclose if fewer exist. Meterline's hypothetical 20% discount is displayed as a separate incremental scenario on eligible remaining list-price spend; do not claim a real commercial offer or assume stacking with other discounts without stating it.

### Milestone 4 routing engine

`computeRouting(line, input)` takes a caller-supplied `RoutingInput` for the workload ID and catalog version. The two finite decimal shares, `routableShare` and `retainedShare`, must be within [0, 1] and sum to exactly 1. The caller supplies evaluation references for the proposed subset, bound to the exact provider, model, task and quality requirement. The engine validates that scope and uses the shared catalog eligibility rules for optimization support, task tier, context window and output limit. The caller is responsible for verifying evaluation results and representative token limits for the subset.

The scenario uses one destination with a strictly lower catalog provider tier. Provider tier is a size proxy and task tier independently enforces the workload’s quality floor, including frontier-only requirements. The allocator floors the number of routable requests using Decimal.js. It retains the exact remainder on the current model and requires both segments to contain at least one request.

The baseline engine prices both segments at their respective standard rates using the same per-request token averages. The engine ranks by unrounded combined cost and breaks equal-cost ties by ascending provider ID and then model ID. Routing must save money at eight-decimal USD precision. The result includes the requested distribution, applied request counts, catalog version, assumptions, candidate decisions and pricing failures. Selected destinations include catalog source IDs and the caller’s evaluation reference. Keep results preserve the original request count and cost. If the current model cannot be priced, the engine returns the baseline pricing error.

`computeModelOptimization(line, { routing, replacementModels })` compares standalone standard-rate estimates against the same baseline. The caller supplies the provider and model identities approved for the entire workload via `replacementModels`. These candidates pass the shared eligibility filter, and subset evaluations apply only to routing. The selector returns the cheaper scenario’s savings once and retains both estimates for inspection. Full replacement wins a tie with a saving route, keeping the selected scenario on a single model.

### Unified optimization

`optimizeWorkloads(lines, { byWorkload, committedCapacityModels })` returns a validated `ResultSnapshot`, catalog version, annual costs and per-workload decision traces. For each workload ID, `byWorkload` supplies the same optional routing and full-replacement approvals as the standalone model comparison. The optimizer evaluates the current model and every approved, eligible, priceable model strategy, including candidates whose standard prices alone produce no savings. Replacement and routing each form their own plan. Strategy ties prefer the current model, then full replacement, then routing, followed by ascending provider and model IDs.

Each plan partitions the monthly requests into model legs and then into batch-eligible and remaining cohorts. Batch eligibility is rounded down once at the workload level. With (B) batch-eligible requests across all traffic, a routing leg receives `max(0, B - requests on the other leg)` as its guaranteed batch overlap. Requests with uncertain overlap use synchronous pricing. Each cohort uses the least expensive compatible rate and may choose synchronous service even when batch-eligible.

The cache calculation uses the workload's repeated prefix share and the standalone prefix-hit estimate for each priced cache segment. Batch-plus-cache requires batch input and output prices, an explicit batch cache read rate and, for inclusive writes or surcharges, an explicit batch write rate within the same model and price band. Inclusive writes cover prefix misses once. Implicit misses use the cohort's ordinary input rate. Storage-priced caches require duration, and baseline-only catalog entries use standard rates.

The engine ranks unrounded scenario totals and requires a saving at eight-decimal report precision. Published line totals and marginal stages round to eight decimal places. Attribution follows model strategy, batch, then cache. A positive intermediate price premium consumes later savings before a lever receives credit. Report totals sum displayed line amounts, so each line and the aggregate reconcile exactly. Annual totals multiply the reported monthly values by 12.

The optimizer selects the technical plan before applying Meterline's hypothetical 20% discount. The caller lists the eligible model identities, and the eligible base contains the selected plan's standard uncached spend on those models. The report carries this discount in its committed-capacity fields. Pricing source IDs and candidate failures remain available in the engine trace, alongside the exact modeled request counts and routing evaluation references.

## 7. Provider-specific feasibility and unresolved requirements

Official documentation reviewed on 2026-12-18:

- OpenAI: https://platform.openai.com/pricing/ — service-tier and model-specific token rates.
- Anthropic: https://platform.claude.com/docs/en/about-claude/pricing and https://platform.claude.com/docs/en/build-with-claude/batch-processing — cache reads/writes and documented stacking with batches.
- Gemini: https://ai.google.dev/gemini-api/docs/pricing — model-specific caching, batch prices and billing considerations, including upcoming changes.
- Mistral: https://docs.mistral.ai/inference/pricing — model-specific rates.
- DeepSeek: https://api-docs.deepseek.com/quick_start/pricing/ — peak/off-peak pricing, cache hit/miss and two distinct direct API models currently listed. Do not count retired aliases as distinct models. Investigate legitimately available hosted DeepSeek variants; if no third current model can be verified, disclose the catalog exception and rationale in BUILD_LOG.md and PRICING_SOURCES.md.
- Groq: https://console.groq.com/docs/models and https://console.groq.com/docs/batch — model pricing availability and explicit prohibition on stacking batch and caching discounts. Some models have contact-sales pricing, so evaluate whether Together or another hosted provider has three publicly priced eligible models.

This is a preliminary mechanics review, not the final verified rate catalog or benchmark matrix. Record every actual rate, URL, effective date and checked date in PRICING_SOURCES.md. Pin catalog versions; never scrape prices on the main request path.

## 8. Keeping LLM cost and latency bounded

Intake uses a dedicated server-side key and a fixed model. It accepts up to 4,000 characters per description and 10 workload lines. The distributed rate limit is 5 requests per trusted IP per hour, with a shared quota where no trusted IP is configured. The provider call has a 10-second deadline and a hard output limit covering visible and thinking tokens. Reservation uses the model's input ceiling, which covers prompt and schema overhead. The call has no automatic retries.

Before any call, Redis atomically reserves the maximum exposure against the global $5 UTC daily cap. A durable hash stores integer nanodollar spend and pending reservations. Unresolved amounts carry into the next day and continue counting against admission. Complete provider usage settles a reservation once. If accounting is unavailable, intake returns a manual-entry fallback. The report API remains independent of the AI ledger. [Intake setup](README.md)

## 9. Scaling to 10,000 reports/day

10,000 reports/day is approximately 0.116 reports/second on average; bursts matter more than average. Keep stateless API instances, use pooled database connections, index report slugs and lead foreign keys, cache immutable public reports/OG images and serve static catalog data via CDN. Add an outbox/worker for email retries and idempotency if volume warrants it. Keep manual reporting independent from AI quota. Introduce structured latency/error/budget monitoring without logging private content. Measure peak load and database query plans before adding services. The $5/day assignment cap remains independent of traffic; a future production AI budget change requires explicit approval and a revised business model. These are scaling plans, not load-test results.

## 10. Verification status and operational limits

The backend verification run and its evidence are recorded in [TESTS.md](TESTS.md). The automated suite, type-check, lint, production build, restricted Neon role checks, public report path, AI extraction, and social preview were verified. A live transactional email was not sent because the configured sender domain was unverified and `APP_URL` pointed to loopback. The active Resend key was also observed with full access; replace it with a domain-scoped sending-only key before enabling delivery. These findings are configuration blockers, not successful email verification.

Delivery currently runs through a Next.js `after` callback. It is best-effort and is not a durable queue: process interruption can leave a claimed lead in `sending`. A worker/outbox and operational reconciliation are future reliability work. Likewise, the 10,000 reports/day figure above is a sizing target; no load test, deployed Lighthouse run, or production-scale benchmark was performed.
