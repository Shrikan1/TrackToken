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

Verifies that the pricing data file is internally consistent and schema-valid. A failure blocks CI before bad rates reach production.

| Group | Tests |
|---|---|
| Schema compliance | Passes `PricingCatalog` Zod validation; version string matches catalog field |
| Provider coverage | All 6 providers present (openai, anthropic, google, mistral, deepseek, together); ≥ 2 models each |
| Model identity | No duplicate model IDs; every model has ≥ 1 price band; every band has ≥ 1 source ID; all source IDs resolve to the sources array |
| Price band sanity | Standard rates are positive decimal strings; band min ≤ max |
| Lookup functions | `getCatalog`, `getModel` (hit / miss / provider mismatch), `getModelsByProvider` (hit / miss) |

---

### `tests/unit/engine.test.ts` — Cost engine (16 tests)

Covers the SRS NFR-05 requirement: ≥ 5 cost-engine tests, one proving no double-counting.

| Group | Tests |
|---|---|
| Single-line accuracy | Exact input/output/total; zero output tokens; zero input tokens; zero requests → $0 |
| Decimal precision | No IEEE 754 drift on fractional rates; total = input + output exactly |
| Price band selection | Long-context band activates at correct threshold (GPT Sol 128k; Haiku 100k) |
| Error handling | UNKNOWN_MODEL for missing model; UNKNOWN_MODEL for provider mismatch; INVALID_INPUT for negative requests/tokens; ZERO_TOKEN_USAGE for requests > 0 with zero tokens |
| Multi-line aggregation | Conservation invariant (sum of lines = aggregate, proves no double-counting); correct multi-line total; fail-fast on first bad line |

---

## Results (last run)

```
Test Files  3 passed (3)
Tests       40 passed (40)
Duration    ~1.2s
```

Type-check: 0 errors  
Lint: 0 warnings  
Build: clean (static `/api/models` route pre-rendered)

## Remaining to add (future milestones)

- Caching lever tests (cache read/write, hit-rate assumptions, min-prefix enforcement)
- Batch lever tests (eligible vs ineligible, stacking policy)
- Routing scenario tests (easy-fraction split, frontier guard)
- Meterline discount tests (separate attribution, stacking disclosure)
- AI intake validation tests (≥ 2 required by SRS)
- Savings conservation test across a full multi-lever report
