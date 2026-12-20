# TrackToken build log

Complete this daily using actual work, hours, problems and learning. Do not commit placeholders as completed entries, and do not backdate commits.

## Day 1 — 2026-12-18

**Hours worked:** ~3  
**Shipped today:**  
- Pricing catalog (`src/lib/catalog/catalog.ts`): 18 models across 6 providers (OpenAI, Anthropic, Google, Mistral, DeepSeek, Together AI). Data sourced from official pricing pages per PRICING_SOURCES.md. Null used for all unsupported/unverified features; never zero.  
- Catalog lookup module (`src/lib/catalog/index.ts`): `getCatalog`, `getModel`, `getModelsByProvider`, `validateWorkloadAgainstCatalog`, `selectPriceBand`. Catalog validated against Zod schema at module load.  
- Cost engine types (`src/lib/engine/types.ts`): `LineBaseCost`, `WorkloadCosts`, `EngineError`, `CostResult<T>`.  
- Baseline cost engine (`src/lib/engine/baseline.ts`): `computeLineCost`, `computeWorkloadCosts`. Pure functions, Decimal.js arithmetic, typed errors (never throws for recoverable inputs).  
- Engine public index (`src/lib/engine/index.ts`).  
- API route (`src/app/api/models/route.ts`): `GET /api/models` serving the catalog.  
- Added `export type ModelCatalogEntry` to `contracts.ts` (the Zod schema existed but the inferred type was not exported).  
- 32 new tests (16 catalog integrity + 16 engine); all 40 tests pass.  
- Type-check: 0 errors. Lint: 0 warnings. Production build: clean.

**Learned:**  
- `cacheComponents: true` in `next.config.ts` conflicts with `export const dynamic = 'force-static'` in route handlers; removed the route-level config and let the framework decide.  
- Zod `export const Foo = z.object(...)` does not auto-generate a type export; `export type Foo = z.infer<typeof Foo>` must be added manually.  
- Decimal.js regex for "positive decimal string" must handle `"0.10"` — leading-zero fractional values are valid.

**Stuck on:** Nothing blocking.  
**Tomorrow:** Workload form state (Zustand), AI intake route stub, or caching/batch lever engine — confirm priority with plan.

## Day 2 — 2026-12-18

**Hours worked:** ~2.5
**Shipped today:**
- `src/lib/engine/eligibility.ts`: `filterEligibleCandidates` — applies 6 eligibility gates (optimization support, task quality evidence, tier satisfaction, context window, output limit, current-model exclusion) against the full catalog. Cross-provider substitution is intentional and correct.
- `src/lib/engine/replacement.ts`: `computeReplacement` — prices every eligible candidate via the existing baseline engine, filters to strictly cheaper only, sorts cheapest-first with model-ID tie-breaking, returns top 3 options and both `eligibleCount` / `cheaperCount` to distinguish "no alternatives exist" from "alternatives exist but none save money".
- `src/lib/engine/types.ts`: Added `QualityEntry`, `EligibleCandidate`, `CandidateOption`, `ReplacementResult`.
- `src/lib/engine/index.ts`: Added `filterEligibleCandidates`, `computeReplacement` and all new type exports.
- `src/lib/validation/contracts.ts`: Added `export type TaskType`, `QualityTier`, `QualityRequirement` (Zod schema values existed but inferred types were not exported).
- 42 new tests (18 eligibility + 24 replacement); all 82 tests pass.
- Type-check: 0 errors. Lint: 0 warnings. Build: clean.

**Learned:**
- `Decimal.isPositive()` in Decimal.js returns `true` for zero (treats zero as non-negative). Used `greaterThan(0)` explicitly for the strict-positive check in savings filtering. The zero-baseline test caught this bug before it could reach production.
- Catalog data assumptions must be verified against actual rates before writing test assertions — `qwen3.5-9b` ($0.17/$0.25) is cheaper than `gpt-6-luna` ($0.10/$0.50) at certain token ratios because output rates dominate.
- Stale `.next/types/validator.ts` from a previous build can cause spurious TypeScript errors; removing `.next/` before `tsc --noEmit` is the fix.

**Stuck on:** Nothing blocking.
**Tomorrow:** Caching and batch optimization levers, or the `POST /api/reports` route — confirm priority.

---

## Day 3 — 2026-12-18

- Implemented standalone prompt caching and batch pricing estimators with tests.
- Reviewed published cache billing and corrected double-counted miss charges. Catalog v1.1.0 records inclusive, surcharge, and implicit write billing. Unsupported cache estimates use `cache: null`.
- Corrected the documented OpenAI and Claude Haiku long-context boundaries and the Claude and Gemini minimum prefix lengths. Verified the Gemini 3.5 Flash-Lite storage fee and retained baseline pricing for its caching estimate because storage duration is unavailable.
- Kept the configurable 80% default hit rate and documented the assumptions. Batch splits floor the decimal request volume and preserve the full request count.
- Shared Decimal cost arithmetic and pricing resolution across the engine. Preserved typed failures for standalone estimates and replacement candidates.
- Added independent pricing fixtures for inclusive writes, storage-priced caching, a true write surcharge, decimal boundaries, and failed pricing.
- Verified 171 tests across 10 files, TypeScript, ESLint, the production build, and the prerendered `/api/models` catalog response.

## Day 4 — 2026-12-19

- Confirmed that the cache engine, regression fixtures, and pricing docs charge inclusive prefix writes once at the full write rate.
- Added deterministic routing for explicitly supplied traffic shares and caller-verified quality evidence scoped to the routable subset. The engine preserves the workload’s task-tier floor and uses catalog provider tier as a size proxy.
- Priced both segments at standard uncached rates with shared Decimal.js arithmetic, recorded candidate decisions and pricing failures, and preserved the baseline when the split was invalid or uneconomical.
- Compared routing and independently approved full replacement scenarios against the same baseline. The selected scenario contributes its savings once.
- Verified 206 tests across 11 files, including 350 generated cases, plus TypeScript, ESLint, and the production build.

### Unified optimizer

- Evaluated complete current-model, replacement and routing scenarios using unrounded cohort prices. For routed workloads, only the batch overlap guaranteed by the supplied traffic shares is priced as batch.
- Reused the cache billing rules within each cohort. Verified inclusive writes, implicit batch misses, and the fallback to disjoint batch and synchronous cache traffic when a combined rate is missing.
- Added exact monthly and annual reconciliation, a validated report snapshot, decision traces, and a separate 20% hypothetical Meterline scenario on approved standard uncached spend.
- Verified 220 tests across 12 files, including 150 new generated cases, plus TypeScript, ESLint, and the production build.

## Day 5 — 2026-12-19

**Hours worked:** not recorded
**Shipped today:**
- Hardened Neon HTTP queries against redirects and added a regression test so connection credentials cannot be forwarded by a redirect.
- Added a PostgreSQL integration check for the report role's least-privilege grants.
- Simplified the Gemini structured-output schema while retaining strict local Zod bounds and validation. One live synthetic extraction then succeeded with grounded explicit, inferred, and unknown values.
- Verified automated tests (284 across 17 files), ESLint, TypeScript, and the production build.
- Rechecked live Neon report/lead roles, Upstash, report creation/replay/retrieval, a consented synthetic lead, and the 1200 × 630 social image. Results and simulation boundaries are in TESTS.md.
- Documented the pending Resend blockers: unverified sender domain, loopback `APP_URL`, and a full-access key. No email was sent; the approved one-recipient verification remains pending corrected configuration.

**Security findings and limitations:**
- The report role cannot mutate snapshots or read leads. The lead role is separate. Public report DTOs omit the internal fingerprint and private lead data.
- The unresolved reservation from an earlier Gemini HTTP 400 remains conservatively held in the $5 daily ledger. No manual accounting adjustment was made.
- Email delivery uses a best-effort Next.js `after` callback, not a durable worker. A process interruption can leave a claim in `sending`; provider reconciliation is required before any manual retry.
- No load test, deployed Lighthouse run, inbox placement test, or production-scale verification was performed.

## Milestone 12 — 2026-12-21

Added the calculator's AI intake form, response validation, and an explicit preview before adding or replacing workloads. Imported fields carry structured provenance. The report flow requires confirmation of inferred values and completion of missing inputs. Raw descriptions and explanation text stay out of draft storage.

The key integration decision was to keep preview data out of the editor until the user applies it. Cancellation invalidates the in-flight browser response, and a manual edit invalidates a pending replace confirmation. The existing intake route still controls AI admission and billing.

Lint, type-check, the production build, and 313 unit and integration tests passed. Local Chrome verified review and confirmation, cancellation with manual editing, and service-error fallback using intercepted API responses. [Verification](TESTS.md#milestone-12-verification)

