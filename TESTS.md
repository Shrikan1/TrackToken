# Automated tests

Run all tests: `npm test`
Run type-check: `npm run type-check`
Run lint: `npm run lint`

## Test files

### `tests/unit/contracts.test.ts` — Zod contract validation (8 tests)

| Test | What it checks |
|---|---|
| accepts a structurally valid workload | Valid `WorkloadLine` passes |
| rejects negative request volume | `monthlyRequests: -1` rejected |
| rejects shares above one | `repeatedPrefixShare: 1.1` rejected |
| rejects duplicate workload ids | Duplicate UUIDs in `Workloads` rejected |
| accepts an incomplete draft with explicit unknowns | `LLMOutput` with all-unknown fields passes |
| rejects inferred fields without a reason | `origin: 'inferred'` without `reason` rejected |
| rejects values incorrectly labeled unknown | `value: 100, origin: 'unknown'` rejected |
| rejects oversized intake descriptions | `description` > 4000 chars rejected |

---

### `tests/unit/catalog.test.ts` — Catalog integrity (21 tests)

| Group | Tests |
|---|---|
| Schema compliance | Passes `PricingCatalog` Zod validation; version matches |
| Provider coverage | All 6 providers present; ≥ 2 models each |
| Model identity | No duplicate IDs; every band has ≥ 1 source ID; all source IDs resolve |
| Price band sanity | Standard rates are positive decimal strings; band min ≤ max |
| Lookup functions | `getCatalog`, `getModel` (hit / miss / provider mismatch), `getModelsByProvider` |

---

### `tests/unit/engine.test.ts` — Baseline cost engine (16 tests)

| Group | Tests |
|---|---|
| Single-line accuracy | Exact input/output/total; zero output tokens; zero input tokens; zero requests → $0 |
| Decimal precision | No IEEE 754 drift on fractional rates; total = input + output exactly |
| Price band selection | Long-context band activates at correct threshold (GPT Sol above 272k and Haiku above 100k) |
| Error handling | UNKNOWN_MODEL, provider mismatch, INVALID_INPUT, ZERO_TOKEN_USAGE |
| Multi-line aggregation | Conservation invariant (no double-counting); correct multi-line total; fail-fast |

---

### `tests/unit/eligibility.test.ts` — Model eligibility filter (18 tests)

| Group | Tests |
|---|---|
| Quality requirement | `cheapest_that_works` allows all verified tiers; `must_stay_frontier` rejects mid/small; `good_enough` rejects small but allows frontier |
| Optimization support | `baseline_only` models always excluded |
| Task quality evidence | Missing task entry excluded; different-task entry excluded; returned candidates carry correct evidence |
| Current model exclusion | Same provider + model ID excluded; cross-provider candidate allowed |
| Capability checks | Context window too small excluded; output limit too small excluded; exact boundary included; one token over excluded |
| Edge cases | Empty result when no model passes; no duplicate candidates returned |

---

### `tests/unit/replacement.test.ts` — Model replacement engine (24 tests)

| Group | Tests |
|---|---|
| Keep strategy | No candidates → keep; topOptions empty on keep; zero baseline → keep; all-frontier/no-cheaper → keep |
| Replace strategy | Cheaper candidate → replace; savings conservation invariant; ≤ 3 options; sorted cheapest-first |
| Cost comparison | Equal-cost excluded; more-expensive excluded; every topOption has savings > 0 |
| Cross-provider | Google model replacing Anthropic priced correctly |
| Evidence | tradeoff contains display name + quality note; sourceIds match quality entry |
| Tie-breaking | Same inputs → same order; equal-cost tie-broken by model ID alphabetically |
| Failed pricing | Returns model and provider identifiers plus the underlying error for failed pricing |
| Edge cases | workloadId matches input |

---

## Milestone 3 regression coverage

| Suite | Main checks |
|---|---|
| `caching.test.ts` | Inclusive and implicit totals, exact prefix eligibility, baseline fallback, zero output, and fractional rates |
| `caching_regression.test.ts` | Independent input-token conservation and billing examples, OpenAI and Claude input-price bands, and hit-rate defaults, overrides, and validation |
| `batch.test.ts` and `batch_regression.test.ts` | Standard and batch input/output rates, whole-request rounding, split conservation, unsupported batch pricing, and savings conservation |
| `pricing_regression.test.ts` | A separate write surcharge, storage fees with unknown duration, unknown models and price-band gaps, replacement candidate diagnostics, high-volume precision, and rounding after summation |

### Engine behavior

- `computeCaching(line, baselineCostUsd, hitRate?)` defaults to `DEFAULT_HIT_RATE` (80%). `repeatedPrefixShare` supplies the stable portion of input. The hit rate applies to that portion and appears in the assumptions when pricing is evaluated. Finite overrides are clamped to `[0, 1]`. Non-finite values produce an `INVALID_INPUT` pricing diagnostic.
- `hit tokens + missed prefix tokens + non-prefix tokens = total input tokens`. Inclusive write rates cover the entire charge for the miss segment. A surcharge adds a separately priced write fee to the standard miss charge. Implicit rates charge misses at standard input rates and report zero write cost. See [pricing sources](PRICING_SOURCES.md) for provider evidence and storage eligibility.
- `computeBatch` uses `floor(monthlyRequests × batchEligibleShare)` in decimal arithmetic. Standard volume takes the exact remainder. For 100 requests with a batch share of 0.29, the split is 29 batch and 71 standard.
- The engine prices segments with Decimal arithmetic and rounds totals to eight USD decimal places after adding segments. Individually displayed breakdown amounts can differ from the displayed total by rounding. Displayed savings equal the displayed baseline minus the displayed optimized cost.
- Standalone estimates expose `pricingError` when workload pricing fails. Replacement results collect `pricingFailures` with provider, model, and the original error code, workload ID, and message. Priceable candidates remain eligible for ranking.

## Milestone 4 routing coverage

| Suite | Main checks |
|---|---|
| `routing.test.ts` | Invalid and absent splits, exact request allocation, zero usage, capability and quality gates, evidence scope, cross-provider pricing, stable ties, and exclusive savings for the selected scenario |
| `routing.test.ts` property tests | Seeded generated checks for request and savings conservation against an independent integer pricing oracle, deterministic output, and baseline fallback for overcommitted or incomplete distributions |
| `pricing_regression.test.ts` routing cases | Candidate price-band failures, continued ranking of priceable candidates, unrounded cost ranking, sum-then-round totals, and baseline fallback at displayed precision |

## Unified optimization coverage

| Suite | Main checks |
|---|---|
| `optimizer.test.ts` | Complete scenario ranking, compatible and incompatible cache and batch rates, conservative routing overlap, price premiums, request and savings conservation, report validation, pricing diagnostics, zero usage and multi-workload Meterline totals |
| `optimizer.test.ts` property test | 150 seeded workloads exercise request allocation, batch-volume bounds, exact technical savings attribution and separate committed-capacity reconciliation |
| `pricing_regression.test.ts` | The unified optimizer retains baseline when the raw improvement disappears at eight-decimal report precision |

## Verification

Run `npm test`, `npm run type-check`, `npm run lint`, and `npm run build`.

The Milestone 3 review passed all 171 tests across 10 files, type-checking, lint, and the production build. The prerendered `/api/models` response contained catalog v1.1.0 and the expected cache billing metadata.

The Milestone 4 review passed all 206 tests across 11 files, including 350 generated cases, along with type-checking, lint, and the production build.

The unified optimizer review passed all 220 tests across 12 files, including 150 new generated cases, along with type-checking, lint, and the production build.

## Reports API integration

`tests/integration/reports.test.ts` runs real report route handlers, engine calls, Drizzle queries and both migrations against PostgreSQL via PGlite. The Redis REST layer is simulated. Coverage includes concurrent and sequential duplicate creation, versioned snapshots, strict input and size limits, stale catalog and unknown slugs, redacted database failures, rate-limit failures, and protection against private fields in stored data. `npm test` includes this suite without Neon or Redis credentials.

The report API review passed all 238 tests across 13 files, including 18 integration cases, along with type-checking, lint, and the production build.

## AI intake integration

`tests/integration/intake.test.ts` exercises the route with simulated Gemini responses and executes the production Lua scripts in an embedded Lua runtime with Redis command fixtures. The suite covers grounded and unknown values, malformed drafts, unsupported models, provider failure and timeout, redaction, incomplete usage, reconciliation failure, per-IP rate limiting, concurrent admission at the $5 cap, and the UTC rollover. It needs no live credentials.

The intake review passed all 252 tests across 14 files, including 14 intake cases, along with type-checking, lint, and the production build.

## Leads and sharing integration

`tests/integration/leads-and-sharing.test.ts` exercises the lead route and report image generator against PostgreSQL via PGlite. It simulates Redis and the Resend HTTP endpoint, waits for scheduled delivery callbacks, and renders real PNGs. The suite covers consent, concurrent deduplication, idempotency keys, provider quota responses, ambiguous delivery, private fields, and report-specific previews.

`tests/integration/email-quota.test.ts` executes the production Lua script using Redis command fixtures. It checks concurrent admission against the one-second, UTC-day and rolling 31-day limits, including midnight and reservation expiration. Live Resend delivery is unverified.

The Resend migration passed all 281 tests across 16 files, including 29 lead, sharing, and email quota cases.

## Final backend integration and security verification — 2026-12-19

### Automated and simulated checks

- `npm test`: **284 tests passed across 17 files**. This includes PGlite/PostgreSQL route tests, Lua budget and quota simulations, mocked provider responses, and the restricted report-role workflow. These tests do not contact Neon, Upstash, Gemini, or Resend.
- `npm run lint`: passed.
- `npm run type-check`: passed.
- `npm run build`: passed with Next.js 16.5.3; report, intake, lead, retrieval, and Open Graph routes were emitted.
- Added a test that creates a PostgreSQL report role with only schema usage and report `SELECT`/`INSERT`, creates and replays a report, reads it, and confirms that lead reads and report updates are denied. Added a unit test that verifies Neon HTTP queries reject redirects so connection credentials are not forwarded.
- Reduced the generated Gemini JSON Schema by keeping field bounds in local Zod validation. The live request below confirmed that this provider request shape is accepted; all output still passes strict local schemas and quote grounding.

### Live service checks

These checks used the credentials from the ignored `.env.local`, the configured Neon branch and Upstash database, synthetic workload values, and a random report fixture. No existing rows were changed or deleted. Synthetic verification rows and the budget accounting record were retained.

| Service or flow | Observed result |
|---|---|
| Neon report role | Connected after the connection URL was refreshed. The role can select and insert reports, but cannot update or delete them or access leads. |
| Neon lead role | Connected on the same branch with the separately restricted lead privileges; report identity lookup and lead capture were exercised. |
| Report API | A synthetic report was created with `201`, replayed to the same slug with `200`, and retrieved with `200`. The returned DTO contained only approved snapshot fields; the fingerprint and private lead email were absent. |
| Upstash and rate limits | Authenticated `PING` succeeded. The fresh AI ledger was initialized with authorization. `REPORT_CLIENT_IP_HEADER` is unset, so rate limits use the documented shared quota rather than per-IP buckets. One live Gemini request settled at measured usage; a pending conservative reservation from an earlier Gemini HTTP 400 remains held rather than being guessed away. |
| Gemini intake | One synthetic `POST /api/intake` returned `200`, catalog v1.1.0, and one validated line. The fields were labeled explicit, inferred, and unknown (3, 1, and 5 respectively). No raw description was logged. |
| Lead capture | One isolated synthetic lead with consent was saved under a non-email intent and returned the uniform `202` response. This did not trigger email delivery. |
| Social preview | The page returned `200` with Open Graph and Twitter metadata; the first request rendered its temporary-unavailable fallback after a database read failure. One immediate retry returned the report summary with noindex metadata. The image returned `200 image/png` at 1200 × 630. The transient read failure was not diagnosable from sanitized logs. |
| Resend account/quota | Read-only authentication and quota checks succeeded. Free-plan limits were observed as 100 sends per day and 3,000 per month. |
| Resend delivery | **Not sent.** At the last configuration check, the sender domain was unverified, `APP_URL` was `http://localhost`, and the API key had full access. The approved one-recipient send remains pending a verified sender, public HTTPS URL, and sending-only key. |

The successful live checks above are distinct from the automated simulations. They do not constitute load testing, deliverability verification, inbox placement testing, or production deployment validation. Do not enable transactional delivery until the Resend configuration findings are corrected and the single approved send is completed.

## Milestone 10 verification — 2026-12-20

- `npm test` passed all **288 tests across 17 files**. Four new cases in `tests/integration/reports.test.ts` exercise the production report handlers with PGlite and mocked Redis. The cases verify exact and non-overlapping replacement, routing and committed-capacity amounts, immutable saved evidence and replay, rejection of unknown, stale or mismatched approvals and client-supplied evidence, preservation of the quality floor, and fail-closed handling of malformed profiles. The evaluation records in those tests are synthetic.
- `npm run lint`, `npm run type-check`, and `npm run build` passed with Next.js 16.5.3. The landing and calculator entry prerender as static pages. Public report and social image routes are present in the build.
- Local Chrome via Playwright checked the production landing at 360, 390, 768, 1,024 and 1,440 px. All widths fit without horizontal overflow and the primary control measured 48 px high. Checks also covered the local font, six catalog providers, five FAQ controls, keyboard skip link and FAQ activation, the calculator handoff and example link, and a 404 from the public report API for a malformed slug.
- Production scenario approvals require reviewed evaluation records from the operator. This verification used the test fixtures and local production build. Deployed Lighthouse and live transactional email verification remain pending.

## Milestone 11 verification

- `npm test` passed **305 tests across 19 files**. The 10 tests in `tests/unit/manual-workload.test.ts` cover the catalog projection, normalized counts and percentages, explicit zero, model pairing, and token and rate-band limits. The seven tests in `tests/unit/workload-draft.test.ts` cover deferred hydration, stable IDs, filtered persistence, invalid saved data, unavailable storage, and the workload cap.
- `npm run lint`, `npm run type-check`, and `npm run build` passed with Next.js 16.5.3. The production build prerenders the calculator shell.
- `npm run test:browser` passed **four Playwright tests** against the production build in local Chrome. The tests exercised add, duplicate, remove, clear confirmation and reload, invalid-field and consent focus, duplicate-submit protection, server-rejection retry with the same draft, catalog refresh and renewed consent, rate-limit recovery, and malformed storage. Responsive checks found no horizontal overflow at 360, 390, 768, 1,024, and 1,440 px and verified the provider control was at least 44 px high.
- The browser tests use intercepted API responses and a mock report destination. The existing integration suite exercises the production report handlers against PGlite with mocked Redis.

## Milestone 12 verification

- `npm test` passed **313 tests across 20 files**. Seven new tests in `tests/unit/intake-preview.test.ts` cover response validation, normalization, supported catalog models, duplicate IDs, and inference review after draft reload and duplication. A new case in `tests/integration/intake.test.ts` hands an actual intake route response to the calculator using the suite's Gemini and Redis fixtures.
- `npm run test:browser` passed **seven Playwright tests** in local Chrome against the production build. The three AI tests in `tests/browser/ai-intake.spec.ts` cover the mobile preview, explicit replacement, required inputs and confirmation after reload, cancellation and late responses, duplicate request prevention, and fallback for malformed responses, timeout, rate limiting, budget exhaustion, and service unavailability. Browser tests intercept the intake and report requests.
- `npm run lint`, `npm run type-check`, and `npm run build` passed with Next.js 16.5.3. Provider behavior in this milestone was verified with fixtures.

## Milestone 13 verification

- The full `npm test` rerun passed **323 tests across 21 files**. Ten tests in `tests/unit/report-dashboard.test.ts` exercise exact USD display, percentages and zero-spend charts, reconciliation against engine totals, snapshot-specific evidence, scenario matching, unavailable recommendations, and safe source URLs. An earlier run had a catalog import failure in the existing eligibility suite that did not recur.
- `npm run test:browser` passed **10 Playwright tests** against the local production build. The three tests in `tests/browser/report-dashboard.spec.ts` verify the financial summaries, separated Meterline discount, keyboard access to evidence, responsive reflow at 360, 768 and 1,440 px, historical and zero-spend displays, and recovery for missing, unavailable, and invalid snapshots. The report pages used synthetic rows at the Neon HTTP boundary.
- `npm run lint`, `npm run type-check`, and `npm run build` passed with Next.js 16.5.3.

## Milestone 14 verification

- `npm test` passed **334 tests across 22 files**. Ten tests in `tests/unit/report-conversion.test.ts` verify exact threshold boundaries, normalization, consent, matching receipt acknowledgment, rate limits, and network failure handling. The added lead integration case captures private contact details through the real route and checks that the public report API excludes them.
- `npm run test:browser` passed **15 Playwright tests** against the local production build. Five new browser cases cover responsive CTA placement at 360 px, exact boundary decisions including the hypothetical-discount exclusion, consent per intent, duplicate submissions, keyboard focus after receipt, retry and rate limits, contact data exclusion from browser storage, clipboard fallback, and crawler-visible metadata.
- Local verification fetched the public report and confirmed both social cards serve the same 1200 × 630 PNG for a slug. A second report produced a different image. Browser lead requests used fixtures, and the integration suite simulated Resend. Live delivery, call scheduling, and alert activation were outside this verification.

## Pre-production audit

- A clean `npm ci` install, `npm run lint`, `npm run type-check`, and `npm run build` passed under Node.js 22.18.0 and Next.js 16.5.3. `npm test` passed **334 tests across 22 files** after updating Vitest to 5.1.2.
- `npm run test:browser -- --workers=4` passed **18 tests** in local Chrome 159 against the production build. `tests/browser/customer-journey.spec.ts` covers report creation from manual and AI-reviewed workloads, independently calculated report totals, consent and lead submission, clipboard and anonymous report access, keyboard skip navigation, and layout and link checks from 320 to 1,440 px. The Playwright server runs application routes and uses isolated PGlite, Redis command, Gemini and Resend fixtures. It does not use live provider credentials.
- `npm run test:browser -- --workers=3 --grep 'customer journey|primary pages fit|publishes public report'` passed **four tests** in local Edge 159 before the chart markup correction, including report metadata that suppresses outbound referrers. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to the locally installed browser when a managed Playwright browser is unavailable.
- `npm run test:browser -- --workers=2 --grep 'renders saved technical|publishes public report'` passed **two final Edge tests** covering report charts and social metadata after the markup correction.
- A local Chrome scan with axe 4.14.1 found two chart markup rules failing before the fix. The final scan found zero automated violations on the landing page, calculator with AI intake expanded, and a reviewed report at 390 and 1,440 px. The scanner flagged the decorative landing CTA arrow for manual contrast review. Its white foreground on the primary background measures 16.61:1.
- `npm audit --json` and `npm audit --omit=dev --json` both returned zero findings after the dependency update. Read-only checks against configured Neon, Upstash and GitHub are recorded in the [pre-production audit](docs/PRE_PRODUCTION_AUDIT.md). Deployed Lighthouse and live email delivery are open release gates.
- `npm run lint`, `npm run type-check`, and `npm run build` passed with Next.js 16.5.3.
