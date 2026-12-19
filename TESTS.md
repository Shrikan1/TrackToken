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
