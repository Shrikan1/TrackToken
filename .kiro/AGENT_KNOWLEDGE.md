# TrackToken — Agent Knowledge Base

> Internal reference for Kiro. Synthesises the assignment PDF, SRS, ARCHITECTURE, PRICING_SOURCES, MODEL_TIERS, UI_DESIGN, DATA_DESIGN, contracts, and all other planning docs.  
> Last updated: session start (read all planning files before making changes).

---

## 1. What we are building

**TrackToken** is a free, no-login web application that estimates a team's current LLM API spend and surfaces concrete, defensible ways to reduce it. It is simultaneously a genuinely useful tool for engineers/founders and a lead-generation asset for fictional company **Meterline**, which sells committed-use API capacity at a discount.

**Core user journey:**
1. Visitor arrives cold (tweet, HN, newsletter) — no login, no email gate.
2. Describes their LLM workload (plain English via AI intake) OR fills in a structured form manually.
3. Gets an instant cost breakdown: current spend → optimised spend → annual savings, with per-lever attribution.
4. Can save the report by entering email (asked *after* results only).
5. Gets a shareable public URL with a rich Open Graph image.

---

## 2. The six required MVP features

| # | Feature | Key rules |
|---|---|---|
| 1 | **Workload input form** | ≥6 providers: OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, + 1 open-weight hosted (e.g. Llama on Groq/Together). Flagship + mid + small per provider. Multi-line workloads. 8 fields per line (see §4). Form state persists across reloads. |
| 2 | **Plain-English intake (AI feature)** | LLM converts free-text → structured JSON validated against Zod schema. Show extracted fields, mark inferred values, require user review before calculation. Full graceful fallback to manual form. Full prompts in PROMPTS.md. |
| 3 | **Cost engine** | Deterministic TypeScript. Calculates: baseline, model downgrade, prompt caching, batch pricing, routing (small-model split), Meterline 20% committed discount. Levers must not double-count. Order levers and explain why. |
| 4 | **Results page** | Headline KPIs, per-line breakdown, top-3 model comparison per line, lever attribution chart. Honest zero/low-savings messaging. ≥$1k/month savings → surface Meterline CTA prominently. <$50/month → price-drop signup instead. |
| 5 | **Lead capture + abuse protection** | Email (+ optional company/role/spend band) stored in real backend (Neon/Postgres). Transactional email via Resend/Postmark/SES with report link. Rate limiting per IP, max input length, $5/day hard cap on LLM key. |
| 6 | **Shareable result URL** | Unique public slug per report. Email/company stripped from public version. Dynamic OG image with savings figure. Twitter/X card tags. |

---

## 3. What we must NOT do (hard rules from the assignment)

- **No login before results.** Email is asked only after the user has seen their report.
- **No invented savings.** If a workload is already efficient, say so honestly.
- **No LLM in cost calculation or recommendations.** Cost engine and model recommendations are deterministic code only. AI is used *only* for the plain-English intake feature.
- **No double-counting.** Caching savings on a model you've recommended replacing are not real savings. Apply levers in a documented order.
- **No secrets in the repo or client bundle.** LLM calls go through a server/serverless function.
- **No website builders** (Wix, Webflow, Framer, Bubble) and no prebuilt dashboard templates.
- **No unverified prices or tier placements.** Every price traces to an official pricing page in PRICING_SOURCES.md. Every model tier placement traces to a public benchmark/leaderboard/provider doc in MODEL_TIERS.md. "Model X is better" is not a reason.
- **No hardcoded secrets, private dependencies, or closed-source libraries.**
- **No fabricated customer conversations.** Invented interviews are instant rejection.
- **No fabricated build log entries or backdated commits.**
- **No question during the week.** Handle ambiguity by making a reasonable assumption, writing it in BUILD_LOG.md, and moving on.
- **Cost safety:** A visitor must not be able to spend more than $5/day on the LLM key.
- **Lighthouse mobile scores (deployed URL):** Performance ≥ 85, Accessibility ≥ 90, Best Practices ≥ 90.
- **No Meterline fictional discount stacked with provider discounts** unless explicitly documented. Show the 20% committed-capacity scenario *separately* from technical savings.

---

## 4. Workload line fields (Zod schema in `src/lib/validation/contracts.ts`)

| Field | Type | Validation |
|---|---|---|
| providerId | string | Known catalog ID |
| modelId | string | Known catalog ID, belongs to provider |
| monthlyRequests | int | 0–1,000,000,000 |
| avgInputTokens | int | 0–10,000,000 |
| avgOutputTokens | int | 0–10,000,000 |
| taskType | enum | chat, classification_extraction, summarization, code_generation, rag_qa, agentic_multi_step |
| qualityRequirement | enum | must_stay_frontier, good_enough, cheapest_that_works |
| repeatedPrefixShare | float | 0–1 (fraction, not %) |
| batchEligibleShare | float | 0–1 (fraction, not %) |

**Rules:** nonempty workload must have positive combined token count. Max 10 lines. IDs must be unique within a request.

---

## 5. Cost engine rules (non-negotiable)

**Lever application order** (document and justify in code/comments):
1. Baseline (current model, standard rates)
2. Model downgrade (cheapest model that meets quality tier for the task)
3. Prompt caching (using provider-specific real cache read/write rates, only on the *selected* model)
4. Batch pricing (only on batch-eligible traffic share, only on models that support it)
5. Routing (easy-request split to small model; document assumed split and why; zero if no eligible smaller model)
6. Meterline 20% committed discount (shown *separately*, labeled as a fictional assumption)

**Invariants (enforced by tests):**
- All costs ≥ 0
- Optimised spend ≤ baseline
- Sum of lever savings = baseline − optimised spend (within rounding tolerance)
- No savings attributed to a model that was replaced in a prior step
- Annual savings = monthly savings × 12

**Decimal arithmetic:** Use `decimal.js` or equivalent. Serialise as USD decimal strings. Round only for display.

---

## 6. Required markdown files at repo root

All must exist at submission. Filenames are exact (checked automatically).

| File | Status in starter | Notes |
|---|---|---|
| README.md | Scaffold placeholder | Write from actual work. 2–3 sentence overview, 3+ screenshots, demo video, quick start, 5 trade-offs, deployed URL. |
| ARCHITECTURE.md | ✅ Draft exists | Update as decisions are made. Contains Mermaid diagram, stack rationale, data flow, cost/latency bounds, 10k scale plan. |
| BUILD_LOG.md | ✅ Template exists | Fill daily. One entry per day, all 6 days. Use exact format. |
| RETRO.md | Missing | 5 questions, 150–400 words each. Write from actual work. |
| TESTS.md | ✅ Template exists | List every automated test, file, coverage, run command. Min 8 tests. |
| .github/workflows/ci.yml | ✅ Exists | Runs lint, type-check, tests on main push. Must be green. |
| PRICING_SOURCES.md | ✅ Draft exists | Every price, official URL, checked date. Update as implemented. |
| MODEL_TIERS.md | ✅ Draft exists | Quality tiers per task type, with public evidence per cell. Update as researched. |
| PROMPTS.md | Missing | Full LLM prompt(s), output schema, rationale, what didn't work. |
| GTM.md | Missing | 300–700 words. Exact target user, trigger moment, communities, 100 users in 30 days, Meterline-only channel, week-1 metrics. |
| UNIT_ECONOMICS.md | Missing | 300–700 words. Contract value, CAC, funnel conversion, $1M ARR math. |
| CUSTOMER_CONVERSATIONS.md | Missing | 3 real conversations (not fabricated), 150–300 words each. |
| LANDING_COPY.md | ✅ Draft exists | Headline ≤10 words, subheadline ≤25 words, CTA, mock social proof (labeled), 5 FAQs. |
| METRICS.md | Missing | 200–500 words. North Star, 3 input metrics, first instrumentation, pivot threshold. NOT daily active users. |

---

## 7. Technical stack (chosen/proposed)

- **Framework:** Next.js (App Router) + TypeScript
- **Styling:** Tailwind + selected shadcn/ui primitives (no prebuilt dashboard templates)
- **State/persistence:** Zustand + localStorage (workload drafts only; no PII/secrets persisted locally)
- **Validation:** Zod (shared schemas between client and server; server validates all untrusted input)
- **Database:** Neon PostgreSQL + Drizzle ORM (reports table, leads table)
- **Rate limiting / budget:** Upstash Redis (atomic IP limits + daily LLM budget reservation)
- **Email:** Resend (transactional; verify sender domain)
- **Cost engine:** Pure TypeScript + decimal.js (no LLM)
- **AI intake:** Server-side only, via serverless route handler; never expose API key to client
- **Testing:** Vitest (unit), Playwright (E2E optional)
- **CI:** GitHub Actions (.github/workflows/ci.yml)
- **Deployment:** Vercel

---

## 8. Data model (Neon/Postgres)

```sql
-- reports: immutable public-safe snapshots
reports(id UUID PK, public_slug UNIQUE, catalog_version, engine_version, schema_version INT,
        workload_snapshot JSONB, result_snapshot JSONB, created_at TIMESTAMPTZ)

-- leads: private; never exposed to public report
leads(id UUID PK, report_id FK, email, company?, role?, spend_band?, intent, consent_at,
      email_status, email_provider_id?, created_at, updated_at)
```

**Privacy rules:**
- Public report slug is a 22-char base64url token (16 random bytes).
- Public snapshots contain: model names, volumes, savings, assumptions. NEVER: email, company, role, raw intake text, spend band, private lead metadata.
- noindex metadata on report pages.
- Strip PII from all public API responses at write time (not just read time).

---

## 9. API surface

| Method | Path | Purpose |
|---|---|---|
| GET | /api/models | Public model catalog + version |
| POST | /api/intake | Bounded text → validated draft (AI, server-side only) or manual fallback |
| POST | /api/reports | Validate confirmed workloads, run engine, persist snapshot → return slug |
| GET | /api/reports/[slug] | Public-safe report DTO |
| POST | /api/leads | Email capture, rate-limited |
| GET | /report/[slug]/opengraph-image | Dynamic OG image |

**Rules:** Never trust client-supplied prices or savings. Validate everything with Zod on the server. Rate limit intake and lead endpoints per IP. Return stable error codes (400, 404, 409, 429, 503, 504).

---

## 10. Abuse protection and cost safety

- Per-IP rate limits on AI intake and lead endpoints (proposed: 5/IP/hour).
- Max intake description: 4,000 characters.
- Max output tokens per AI call: bounded and enforced.
- Global daily LLM spend cap: **$5/day** (UTC day boundary, atomic Redis reservation).
- Reserve worst-case cost *before* calling the LLM. Fail closed if Redis unavailable.
- Never release a reservation on timeout or client disconnect — reconcile against actual billing.
- Dedicated restricted LLM API key; never expose to client.
- LLM provider-side spending cap if available (belt-and-suspenders, not the primary control).

---

## 11. Git and submission requirements

- Commits on **at least 5 distinct calendar days** within the 6-day window.
- Use **Conventional Commits**: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.
- Meaningful commit messages (e.g. `fix: fall back to manual form when intake JSON fails schema`).
- BUILD_LOG.md must have one genuine entry per day; zero-hour days need a reason.
- Latest commit on `main` must have green CI checks.
- Submit via Google Form: public GitHub repo URL + live deployed URL.
- Late submissions are not reviewed.

---

## 12. Test requirements

Minimum **8 automated tests**, specifically:
- ≥ 5 on the cost engine:
  - Baseline calculation correctness
  - Zero-usage line
  - Quality tier filtering (task eligibility)
  - Lever ordering (no double-counting — this test is explicitly required)
  - Cache/batch interaction
- ≥ 2 on AI output validation:
  - Valid LLM output passes Zod schema
  - Invalid/unknown model ID fails validation

Listed in TESTS.md with file name, coverage description, and run command. CI must run them on every push to main.

---

## 13. Evaluation rubric (100 points)

| Dimension | Weight | What matters |
|---|---|---|
| Entrepreneurial thinking | 25 | GTM, unit economics, real customer conversations, landing copy, metrics |
| Engineering skills | 15 | Clean git history, green CI, 8+ tests, working deployment, accessibility |
| Thinking | 15 | ARCHITECTURE depth, specific RETRO answers, non-trivial Decisions section |
| Programming skills | 15 | Readable, typed, testable code, sensible abstractions |
| AI judgment | 10 | Reliable intake with schema validation, graceful fallback, bounded cost, AI kept out of math |
| Cost engine quality | 10 | Defensible reasoning, correct lever math, an LLM budget engineer would agree |
| Discipline and effort | 10 | 6 build-log entries, commits on 5+ days, all 6 MVP features polished |

**Entrepreneurial thinking is the largest category (25 pts).** Don't under-invest in GTM.md, UNIT_ECONOMICS.md, CUSTOMER_CONVERSATIONS.md, LANDING_COPY.md, and METRICS.md.

---

## 14. Pages and routing

| Route | Purpose |
|---|---|
| `/` | Landing: value prop, how it works, provider list, FAQ. No login. |
| `/calculator` | AI/manual intake, multi-line workload form, review (inferred fields labeled), calculate. |
| `/report/[slug]` | Public results: KPIs, lever chart, per-line breakdown, model comparison, Meterline CTA, lead capture. |

---

## 15. Providers and model catalog (draft state)

Models are version-controlled in code (not live-scraped). Each model entry in the catalog has:
- `id`, `providerId`, `displayName`, `providerTier` (flagship/mid/small)
- `maxContextTokens`, `maxOutputTokens`
- `priceBands[]` (may vary by context length)
- `quality[]` — per-task quality tier with source IDs
- `optimizationSupport`: `supported` or `baseline_only`

**Current draft coverage (all require verification before enabling recommendations):**

| Provider | Flagship | Mid | Small |
|---|---|---|---|
| OpenAI | GPT-6.3 Astra | GPT-6.2 Sol / GPT-6.1 Terra | GPT-6 Luna |
| Anthropic | Claude Fable 5.2 | Claude Opus 5.5 / Sonnet 5.5 | Claude Haiku 5.5 |
| Google | Gemini 4 Neon | Gemini 4 Hydrogen | Gemini 3.5 Flash-Lite |
| Mistral | Mistral Large 4 | Mistral 5 Flash | Mistral 5 Nano / Small 4 |
| DeepSeek | DeepSeek V4 Pro 0813 | DeepSeek V4.1 Flash 1214 | (only 2 direct models; document exception) |
| Together (open-weight) | Muse Spark Open 816B | GLM-5.3 Flash | Qwen3.5 9B |

**All prices and tier placements in PRICING_SOURCES.md and MODEL_TIERS.md are draft/proposed. Recheck and update with current official prices before enabling recommendations.**

---

## 16. Starter overlay — what already exists vs what needs to be built

**Already in the repo (starter files, not production-ready):**
- `src/lib/validation/contracts.ts` — full Zod schemas for all contracts
- `ARCHITECTURE.md` — proposed design
- `PRICING_SOURCES.md` — draft prices (verify before use)
- `MODEL_TIERS.md` — draft tier matrix (incomplete task evidence)
- `LANDING_COPY.md` — draft copy
- `BUILD_LOG.md` — template (needs real entries)
- `TESTS.md` — template (needs real tests)
- `docs/DATA_DESIGN.md` — DB design and API contracts
- `docs/UI_DESIGN.md` — visual system and wireframes
- `db/migrations/0001_initial.sql` — reference SQL (not executed; reconcile with Drizzle)
- `.github/workflows/ci.yml` — CI workflow (untested until `npm run` scripts exist)
- `vitest.config.ts` — test runner config
- `TrackToken-SRS.md` — full software requirements spec

**Still needs to be created from actual work:**
- `README.md` (replace Next.js scaffold)
- `RETRO.md`
- `PROMPTS.md`
- `GTM.md`
- `UNIT_ECONOMICS.md`
- `CUSTOMER_CONVERSATIONS.md`
- `METRICS.md`
- Entire Next.js application (create via `npx create-next-app@latest`, then overlay this archive)

**Setup steps (from START_HERE.md):**
```
npx create-next-app@latest tracktoken --typescript --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*"
npm install zod zustand decimal.js lucide-react
npm install -D vitest @playwright/test
npx shadcn@latest init
# then extract this archive into project root
npm pkg set 'scripts.type-check=tsc --noEmit' 'scripts.test=vitest run' 'scripts.test:watch=vitest' 'scripts.lint=eslint .'
```

---

## 17. Key design decisions already made

1. **AI only for intake parsing.** Cost engine and all recommendations are deterministic. This is explicitly tested.
2. **Levers are ordered, not independent.** Replacement and routing are alternatives; caching/batch apply to the selected model, not both scenarios simultaneously.
3. **No email before results.** Email capture is post-results only.
4. **Public reports are link-based, not searchable.** noindex, random 22-char slugs.
5. **Pricing catalog is version-controlled code, not a database table.** Prevents live scraping on request path and enables reproducibility.
6. **Redis for budget reservation only.** PostgreSQL is canonical for reports and leads.
7. **Conservative defaults for routing split (20%) and cache-hit assumptions.** Document and expose these to users.
8. **Meterline's 20% discount is a separate hypothetical scenario**, never blended into the technical savings chart.
9. **Report snapshots are immutable.** Old slugs always show original calculation.
10. **Fail closed on AI.** If Redis (rate limit/budget) is unavailable, AI intake is disabled; manual path always works.

---

## 18. Things to watch out for / common traps

- Don't treat `repeatedPrefixShare` as a confirmed cache-hit rate. It's input for math, not measured behavior.
- Don't stack caching and batch discounts unless the specific provider + model explicitly supports it (e.g., Groq prohibits it; check each provider).
- DeepSeek only has 2 distinct direct API models; the third "tier" may need to come from a hosted provider. Document this exception.
- Don't apply future pricing (e.g., Gemini 4 caching changes 2027-01-12) to the current snapshot.
- Don't claim a real Meterline call will be scheduled. Use a booking link or "express interest" CTA; Meterline is fictional.
- Don't fabricate customer conversations. They're one of the strongest evaluation signals and invented ones are "easy to spot."
- Don't use `git reset --hard` or force-push; the commit history is evaluated.
- Don't generate README/RETRO/etc. as placeholder text — write them from actual work.
- Don't use daily active users as your North Star metric in METRICS.md.
- Bonus features (live spot-check, CSV import, price alerts, widget, launch post) only after all 6 MVP features work end-to-end.
