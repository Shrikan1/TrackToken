# Automated tests

Run all tests: `npm test`
Run type-check: `npm run type-check`
Run lint: `npm run lint`

## Test files

### `tests/unit/contracts.test.ts` — Zod contract validation (8 tests)

Validates structural correctness of the shared Zod schemas.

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

### `tests/unit/catalog.test.ts` — Catalog integrity (16 tests)

Verifies that the pricing data file is internally consistent and schema-valid.

| Group | Tests |
|---|---|
| Schema compliance | Passes `PricingCatalog` Zod validation; version string matches catalog field |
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
| Price band selection | Long-context band activates at correct threshold (GPT Sol 128k; Haiku 100k) |
| Error handling | UNKNOWN_MODEL, provider mismatch, INVALID_INPUT, ZERO_TOKEN_USAGE |
| Multi-line aggregation | Conservation invariant (no double-counting); correct multi-line total; fail-fast |

---

### `tests/unit/eligibility.test.ts` — Model eligibility filter (18 tests)

| Group | Tests |
|---|---|
| Quality requirement filtering | `cheapest_that_works` allows all verified tiers; `must_stay_frontier` rejects mid/small; `good_enough` rejects small but allows frontier |
| Optimization support gate | `baseline_only` models (`mistral-5-flash`, `deepseek-v4-pro-0813`) always excluded |
| Task quality evidence gate | Missing task entry excluded; different-task entry excluded; returned candidates carry correct evidence |
| Current model exclusion | Same provider + model ID excluded; cross-provider candidate with matching ID allowed |
| Capability checks | Context window too small excluded; output limit too small excluded; exact boundary included; one token over excluded |
| Edge cases | Empty result when no model passes; no duplicate candidates returned |

---

### `tests/unit/replacement.test.ts` — Model replacement engine (24 tests)

| Group | Tests |
|---|---|
| Keep strategy | No candidates → keep; topOptions empty on keep; optimizedCost = baseline on keep; all-frontier/no-cheaper → keep; zero baseline → keep (zero is not strictly positive savings); empty candidates → eligibleCount = 0 |
| Replace strategy | Cheaper candidate → replace + correct savings; savings = baseline − optimized exactly; ≤ 3 options; sorted cheapest-first; eligibleCount = total candidates passed; cheaperCount ≤ eligibleCount |
| Cost comparison correctness | Equal-cost excluded; more-expensive excluded; every topOption has savings > 0 |
| Cross-provider substitution | Google model replacing Anthropic priced correctly with exact decimal check |
| Evidence and metadata | tradeoff contains display name; tradeoff contains quality note; sourceIds match quality entry |
| Deterministic tie-breaking | Same inputs → same order; equal-cost tie-broken alphabetically by model ID |
| Failed candidate pricing | Unpriceable candidate skipped without failing result; eligibleCount still counts it |
| Single candidate edge cases | Single cheaper candidate → topOptions has 1 entry; workloadId matches input |

---

## Engine bug fixed (Milestone 2)

**`Decimal.isPositive()` returns `true` for zero** in Decimal.js — zero is considered non-negative,
not strictly positive. The replacement engine used `!savings.isPositive()` to filter out
non-positive savings, which incorrectly admitted zero-savings candidates as "cheaper" options.
Fixed to `!savings.greaterThan(0)` in `replacement.ts`. This was caught by the zero-baseline test.

---

## Results (last run)

```
Test Files  5 passed (5)
Tests       82 passed (82)
Duration    ~1.7s
```

Type-check: 0 errors
Lint: 0 warnings
Build: clean (static `/api/models` route pre-rendered)

---

## Remaining to add (future milestones)

- Caching lever tests (read/write rates, hit-rate assumptions, min-prefix enforcement)
- Batch lever tests (eligible vs ineligible, stacking policy)
- Routing scenario tests (easy-fraction split, frontier guard)
- Meterline discount tests (separate attribution, stacking disclosure)
- AI intake validation tests (≥ 2 required by SRS)
- Full report savings conservation test across multiple levers
