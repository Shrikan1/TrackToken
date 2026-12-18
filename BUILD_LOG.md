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

---

Repeat the required format for each of the six days, including days off (0 hours and reason).

