# TrackToken — Software Requirements Specification

**Version:** 0.1 — proposed baseline  
**Date:** 2026-12-18  
**Product:** TrackToken | **Assignment:** Meterline LLM Cost Optimizer, Round 1  
**Tagline:** Track your tokens. Optimize your spend.  
**Source:** Web Dev Assignment 2026 Credex.pdf, pages 1–8.

## 1. Purpose and scope

TrackToken is a free web application that estimates existing LLM API expenditure and identifies defensible ways to reduce it. It provides actionable, shareable reports and generates qualified leads for fictional company Meterline. It does not execute or proxy production workloads, promise equivalent output quality, or require authentication. Initial customer hypothesis: CTOs and engineering leads at seed-to-Series A AI startups, with developers as hands-on users; validate through actual conversations.

Priority: P0 = assignment-required outcome; P1 = proposed quality improvement; P2 = optional bonus. Implementation choices are proposals, not additional assignment mandates. All prices and quality-tier placements remain unverified until researched during the submission week.

## 2. Functional requirements and acceptance criteria

| ID | Priority | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-01 | P0 | Public entry and product identity | Visitor understands value, can start without login or email; product has a name. Landing copy meets required length and FAQ rules. |
| FR-02 | P0 | Model catalog | Current models from OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek and at least one hosted open-weight provider. Each provider covers flagship, mid-tier and smallest model; every price traces to an official page and checked date. Document any provider-specific ambiguity. |
| FR-03 | P0 | Multi-line workload form | Add, edit and remove lines; each line captures provider/model, monthly requests, average input/output tokens, task type, quality requirement, repeated-prefix share and batch-eligible share. Reject invalid values and unknown models. |
| FR-04 | P0 | Form persistence | Refresh restores draft workloads; user can reset them (P1). No email or sensitive intake text need be persisted locally. |
| FR-05 | P0 | Plain-English intake | Server-side LLM returns structured JSON; schema validates model IDs, fields, ranges and provenance. Show extracted fields and mark inferred values, allowing editing before calculation. Missing required information must be resolved by the user or explicitly accepted as a labeled assumption. |
| FR-06 | P0 | Graceful fallback | AI disabled, timeout, malformed output, budget exhausted, or provider failure all leave manual entry operational with a clear message. Full prompts and schema appear in PROMPTS.md. |
| FR-07 | P0 | Baseline cost | For every confirmed line calculate published input/output cost per month and aggregate across lines. Annualization uses 12 months at unchanged usage and pricing. No LLM is used. |
| FR-08 | P0 | Model downgrade | Filter candidates by task-specific quality requirement and known capability constraints, then compute and rank cost. Tier placements have public evidence in MODEL_TIERS.md. Never claim benchmark parity guarantees workload quality. |
| FR-09 | P0 | Prompt caching | Estimate savings using repeated prefix, provider-specific cache read/write rates, and documented eligibility, lifetime and hit assumptions. Unsupported or unknown combinations are not credited as savings. |
| FR-10 | P0 | Batch processing | Apply published batch pricing only to eligible traffic on supported models. Do not assume caching and batch stack unless documented. |
| FR-11 | P0 | Routing | Evaluate a split of easy requests to an eligible smaller model, with the remainder on the current model. Document the assumed split and rationale. Do not route a frontier-only workload to a lower tier. |
| FR-12 | P0 | Committed capacity | Show Meterline's hypothetical additional 20% discount on eligible post-optimization spend; disclose assumption and stacking policy. |
| FR-13 | P0 | Non-overlapping savings | Evaluate valid alternatives and compatible combinations; show order, marginal contributions and rationale. Total contributions reconcile to baseline minus optimized spend, never counting savings on abandoned models. Baseline remains a valid fallback. |
| FR-14 | P0 | Results dashboard | Show current monthly spend, optimized monthly spend, annual savings, per-line current model/cost → change → savings and one-sentence reason; compare top three eligible model options per line (or explain insufficient candidates); chart downgrade, caching, batch and routing contributions. Show assumptions and price sources. |
| FR-15 | P0 | Conditional CTA | Savings above $1,000/month prominently surface Meterline and a call CTA; savings below $50/month or already-efficient setups display honest guidance and price-drop signup. Proposed threshold basis: technical savings before hypothetical committed-capacity discount. |
| FR-16 | P0 | Lead capture | After results, collect valid email and optionally company name, role and monthly LLM spend band. Store in real backend; handle errors; distinguish report email, price-alert interest and call intent. No login. |
| FR-17 | P0 | Transactional email | Send an email containing a working report link via an email service. Report remains accessible if sending fails; clearly indicate failure and avoid duplicate spam on retry. |
| FR-18 | P0 | Public report | Each generated report has a unique public URL accessible without login; show models, volumes and savings. Never expose email, company name, raw intake, private lead metadata, or secrets. Clearly disclose public nature before sharing. |
| FR-19 | P0 | Rich preview | Generate report-specific Open Graph image containing savings and Twitter/X card metadata. Unauthenticated metadata and image requests work. |
| FR-20 | P0 | Abuse protection | Per-IP limits on lead and AI endpoints; input length bounds; global LLM budget never exceeds $5/day under controlled application traffic. Document limit behavior and manual fallback. |
| FR-21 | P1 | Reproducible reports | Save immutable normalized workloads, results, pricing/catalog version and assumptions; old links retain original calculation. |
| FR-22 | P1 | Product instrumentation | Track anonymized funnel events (report generated, share, signup, call CTA) without storing raw prompts or personal details in analytics. |
| FR-23 | P2 | Bonuses | Live spot-check, usage CSV import, automated price-change alerts, embeddable widget, launch post. Implement only if P0 is complete. |

## 3. Workload data contract

| Field | Proposed validation |
|---|---|
| Workload name | Optional user-friendly label; excluded from public reports by default if free text |
| Provider/model | Known catalog identifiers; model belongs to provider |
| Requests/month | Non-negative safe integer, with documented upper bound |
| Avg input/output tokens | Non-negative finite numbers, with at least one positive for nonempty workload; validate model limits where known |
| Task type | chat; classification/extraction; summarisation; code generation; RAG/Q&A; agentic/multi-step |
| Quality requirement | must stay frontier; good enough is fine; cheapest that works |
| Repeated prefix | Percentage 0–100 |
| Batch eligible | Percentage 0–100 |
| Field provenance | AI-extracted, inferred or user-confirmed; visible for inferred fields |

Proposed quality mapping: frontier-only requires frontier tier; good-enough requires at least mid-tier for the relevant task; cheapest-that-works permits smaller tiers only when task eligibility is supported. These are product heuristics to validate and document, not a guarantee of output quality. Context window, modalities and specialized capabilities may affect eligibility; where inputs cannot establish compatibility, label assumptions and recommend validation on real workloads.

## 4. Cost engine rules

Baseline monthly cost = requests × (average input tokens × input price + average output tokens × output price) / 1,000,000. Prices in USD per million tokens. This estimates list-price text-token spend; actual existing discounts, reasoning tokens, tool charges, taxes and other billing items are not included unless explicitly modeled. State these limitations.

Evaluate current-model, eligible full-replacement, and current-model-plus-small-model routing scenarios. For each scenario apply provider-supported batch/cache rules to the selected model and traffic segment. Use a documented, conservative overlap policy when batch eligibility and cache eligibility are not independently known; do not assume independence or stack unsupported discounts. Cache writes, reads and uncached input must partition traffic correctly. Evaluate eligible Meterline discount separately. Show standalone lever opportunities where helpful, but only the selected compatible plan contributes to total savings. Use precise decimal arithmetic or explicit numeric tolerances; round for display at the end. Do not calculate or recommend using an LLM.

Proposed routing assumption: configurable, conservative easy-request fraction (initial example 20%); zero if no eligible smaller model. Do not claim to measure actual easy-request fraction. The 20% routing example is separate from the required 20% Meterline discount. Proposed headline: technical optimized spend and annual technical savings, with additional hypothetical committed-capacity savings clearly separated; show combined scenario as well. Validate these choices with customer feedback.

Invariants: all final costs non-negative; selected optimized spend <= baseline; total marginal savings = baseline minus selected spend within rounding tolerance; no unsupported discounts; no recommendation that violates the chosen minimum quality tier; reports are reproducible against a versioned catalog.

## 5. Non-functional requirements

| ID | Priority | Requirement / acceptance |
|---|---|---|
| NFR-01 | P0 | Deployed mobile Lighthouse: Performance >=85, Accessibility >=90, Best Practices >=90. Record actual measured results. |
| NFR-02 | P0 | No secrets in repository/client bundle; LLM requests only server-side; validate all inputs. |
| NFR-03 | P0 | $5 global daily LLM spend cap, per-IP intake and lead limits, max request length. Reserve worst-case request cost atomically before calling; cap output, disable untracked retries, reconcile actual usage, retain reservation on ambiguous failures, fail closed if budget service unavailable. Use dedicated API key and account for all billable usage. UTC budget day is proposed and must be documented. |
| NFR-04 | P0 | Public deployment reachable; no dependence on localhost; email link and sharing work. |
| NFR-05 | P0 | At least eight automated tests, including at least five cost-engine tests (one proving no double-counting) and two AI output validation tests. CI runs lint, type-check and tests on each main push; latest commit green. |
| NFR-06 | P0 | Typed, readable, modular code preferred; stack rationale and scale plan documented. No website builders, prebuilt dashboard templates, private dependencies or closed-source libraries. |
| NFR-07 | P1 | Keyboard accessible controls, semantic labels, focus states, accessible chart alternative, mobile-first responsive layouts, useful loading/error/empty states. |
| NFR-08 | P1 | AI request timeout (proposed 15 seconds); manual path unaffected. Measure deterministic calculation and page performance rather than claiming untested targets. |
| NFR-09 | P1 | Data minimization: lead PII private, server-generated unguessable public IDs, validated DTOs, no prompt logging, limited analytics, clear public report disclosure. |

Proposed initial configurable controls: 5 intake calls/IP/hour, 5 lead submissions/IP/hour, 4,000 input characters, bounded number of workload lines and output tokens. Tune after testing. These values do not replace the global dollar cap.

## 6. Suggested implementation surface

Pages: `/` landing, `/calculator` intake and review, `/report/[slug]` public results. No mandatory admin panel or auth.

API contracts (proposed): `GET /api/models` catalog; `POST /api/intake` validated draft or recoverable manual fallback; `POST /api/reports` validate confirmed workloads, calculate server-side and persist public-safe snapshot; `GET /api/reports/[slug]` sanitized public result; `POST /api/leads` capture email and intent, send report link; dynamic report OG image route. Never trust client-computed savings or client-supplied prices. Proposed stack: Next.js, TypeScript, Tailwind, accessible primitives, Zod, Neon/Postgres, Redis, email service, Vitest, GitHub Actions and public hosting. Final library choices belong in architecture decision records.

Data: versioned model/pricing/tier catalog (version-controlled files or database), reports (immutable snapshot), leads (private data and report reference), distributed rate/budget state. Do not require storing raw plain-English text. An external booking link or call-request capture is sufficient for the proposed CTA, subject to available booking details; Meterline is fictional, so do not imply a real consultation is scheduled.

## 7. Verification plan

Test baseline math, zero usage, invalid values, task eligibility, cache read/write and minimum eligibility, batch unsupported case, valid routing split, incompatible lever overlap, committed discount, aggregation and rounding. Test AI valid/invalid output and unknown model IDs, timeout/manual fallback, concurrent budget enforcement, fail-closed behavior, public PII exclusion, and report/email flow. Capture actual CI, browser, mobile Lighthouse and deployment evidence. Never fabricate results.

## 8. Submission and process requirements

Source pages 5–8 require public GitHub URL, deployed URL and Google Form submission. Required files:

- README.md: 2–3 sentence overview, 3+ screenshots, demo video link, quick start/deployment/env vars, 5 trade-offs, deployed link.
- ARCHITECTURE.md: Mermaid/ASCII diagram, data flow, stack rationale, cost/latency bounds, scaling to 10,000 reports/day.
- BUILD_LOG.md: one genuine entry per day for 6 days with exact heading and fields: `## Day 1 — YYYY-MM-DD`, `**Hours worked:**`, `**Shipped today:**`, `**Learned:**`, `**Stuck on:**`, `**Tomorrow:**`; record zero-hour days honestly.
- RETRO.md: five required questions, 150–400 words each (hardest bug, reversed decision, prompt evolution, AI-tool usage/error caught, five-category self-rating).
- TESTS.md: list every automated test, coverage and run instructions; minimum test split above.
- .github/workflows/ci.yml: lint, type-check, tests on every main push.
- PRICING_SOURCES.md: every price, official URL and date checked, including cache rates.
- MODEL_TIERS.md: task-specific tier placements, public evidence and judgment notes.
- PROMPTS.md: full prompts and output schema, rationale and failed approaches.
- GTM.md: 300–700 words; exact target, trigger/search, specific communities, first 100 users in 30 days without paid budget, unique Meterline channel, week-1 numbers.
- UNIT_ECONOMICS.md: 300–700 words; contract value/margin, channel CAC, funnel conversion requirements and $1M ARR in 18 months, show math.
- CUSTOMER_CONVERSATIONS.md: 3 real conversations, 10–15 minutes each, 150–300 words each, name/initials, role, company stage, approximate spend, 3+ direct quotes, surprise and product change.
- LANDING_COPY.md: headline <=10 words, subheadline <=25 words, primary CTA, labeled mock social proof if used, 5 FAQs including "Is my data stored?" and "How accurate is this?".
- METRICS.md: 200–500 words; North Star, 3 input metrics, first instrumentation, pivot threshold. Do not use DAU as North Star.

Commits on at least 5 distinct calendar days in the 6-day window; meaningful Conventional Commits preferred. No fabricated commits, interviews, build logs or reflection. AI coding tools allowed, but disclose actual use and validate output. Bonus work only after MVP. If shared on Dec 18, deadline is Dec 24, 11:59 PM IST; verify actual receipt date. Plan six working dates Dec 18–23 with Dec 24 as buffer. The brief has differing Round 2 timing descriptions; do not rely on either for submission planning.

## 9. Open decisions and risks

- Product name/domain/trademark availability not checked.
- Current model catalog, official provider pricing, caching/batch eligibility and benchmark evidence not yet collected.
- Existing-discount/actual-bill reconciliation not specified by assignment; baseline list-price assumption disclosed.
- Quality-tier mappings, routing fraction, cache-hit assumptions, overlap and discount eligibility need documented decisions and tests.
- Booking mechanism and email sender identity/domain not selected; no false claims about fictional Meterline.
- Real customer interviews must be scheduled immediately; actual observations will change the SRS as appropriate.
- Confirm exact submission deadline and form link from original assignment delivery.

## 10. Definition of done

All six MVP features work end-to-end, manual and AI intake paths tested, current sourced catalog and tier evidence complete, public report and email privacy verified, cap/rate limiting tested, required test/CI/Lighthouse thresholds achieved, all 13 required Markdown files and CI workflow present, real interviews and daily logs complete, live URL and repository reachable, README evidence complete and submission delivered before verified deadline.

This SRS is an additional planning artifact, not one of the 13 mandatory Markdown files. Update it as real discoveries and decisions occur; do not treat suggested implementation choices as requirements from the employer.
