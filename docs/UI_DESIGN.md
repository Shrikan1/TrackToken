# TrackToken — UI/UX design specification

The shared shell, landing page, manual and AI-assisted calculator, and optimization report dashboard are implemented. Local browser checks are recorded in [TESTS.md](../TESTS.md). The design derives from the Web Development Intern Assignment, pages 2–4 and 7, and TrackToken-SRS.md v0.1.

## Product and design goals

Primary user hypothesis: engineering lead or CTO at a seed-to-Series A AI startup, with developers as hands-on users. Users need to understand their spend, assess quality trade-offs and make practical changes. Build trust before requesting email. Never promise equivalent quality solely from benchmarks. Display USD estimates, assumptions, pricing source/date and the distinction between technical savings and the hypothetical Meterline offer. Validate these hypotheses through the required real interviews.

## Visual system

| Token | Value / behavior |
|---|---|
| Canvas | #F8FAFC |
| Surface | #FFFFFF |
| Primary / text | #101F32 |
| Accent / savings | #087F5B |
| Secondary text | #475569 |
| Muted text | #64748B |
| Border | #DCE3EA (use stronger borders for controls when required) |
| Warning text | #92400E on a pale amber background |
| Error text | #B91C1C on a pale red background |
| Focus | 2px visible outline, offset 2px; verify contrast on every background |
| Typeface | Geist; Geist Mono or tabular numerals for metrics |
| Type scale | 40–48 hero desktop; 30–36 mobile; 28–32 page titles; 20 section headings; 14–16 body; 12–13 captions |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64 px |
| Radius | 6–10px; pill only for small status badges |
| Container | max 1200px; 24–32px desktop gutters; 16px mobile |
| Controls | 44px recommended minimum touch target, clear focus and errors |

Use a single restrained accent, fine separators, concise labels and alignment. Avoid dashboard-template aesthetics, excessive nested cards, gradient hero text, glass effects and invented testimonials. Use icons alongside labels, not as substitutes. Ensure readable contrast and distinguish states by text as well as color. Respect reduced-motion preferences. Numbers align right in comparison tables, and show currency and period. All colors are proposed tokens; verify actual contrast during implementation.

## Information architecture

- `/`: landing, how it works, provider coverage, privacy and FAQ.
- `/calculator`: AI/manual intake, multi-line workload editing, review and calculation.
- `/report/[slug]`: public results, comparisons, sources, assumptions, save/share and relevant CTA.
- `/privacy` optional supporting page or accessible inline policy; do not make unsupported legal/privacy claims.

No login, admin panel, payment flow or live routing dashboard in MVP. Shared report is a public, read-only snapshot; an edit action copies the structured workload to the calculator and generates a new report instead of mutating the old snapshot.

## Landing page

Desktop: slim header, split hero (copy + illustrative savings report), provider names, three-step explanation, trust and methodology section, FAQ and footer. Mobile: single column with CTA before preview. Real provider coverage must reflect the deployed catalog. Preview is clearly labeled illustrative and not a customer result. Copy in LANDING_COPY.md. Do not use mock logos as customer endorsements. Primary CTA opens calculator; secondary action can jump to how it works. No email gate.

```text
+-------------------------------------------------------------+
| TrackToken                 How it works  FAQ   Analyze spend |
+-------------------------------------------------------------+
| Reduce your LLM API costs.       | Example report            |
| Clear headline + explanation    | Current     Optimized     |
| [Analyze my workload]           | $1,000      $650          |
| No account required             | $4,200 annual savings     |
|                                 | Illustrative estimate    |
+-------------------------------------------------------------+
| Supported providers (actual deployed catalog)                |
| Describe workload -> Review inputs -> Explore savings        |
| Methodology and trust | FAQ | Footer                         |
+-------------------------------------------------------------+
```

## Workload calculator

The manual editor supports one to ten workloads, model-specific field errors, and one review panel. The review sits beside the editor on wide screens and follows it on mobile. Report sharing requires an explicit checkbox. A catalog refresh preserves entered fields, flags models that became unavailable, and asks the user to review and confirm again.

Provide AI and manual paths as equally accessible choices. AI text input includes an example prompt and length counter; never request API keys or proprietary raw prompts. AI extraction is an explicit action, not an automatic request on every keystroke. Show loading, cancel/escape to manual, timeout, invalid response, rate-limit and budget-exhausted states. Keep valid existing manual inputs if AI fails. Do not overwrite edited workloads without user confirmation.

Desktop: main editor (approximately 2/3 width) plus a compact sticky review/summary panel (1/3). Mobile: editor first, summary in normal flow, primary button near end (optional sticky action if it does not obscure fields or keyboard). Input labels include units, descriptive help and keyboard-accessible validation. Allow add/remove/duplicate workload (duplicate is optional) and explicit clear/reset with confirmation. Persist validated draft state locally; raw AI descriptions are not persisted by default. Show an explicit edit/review state with inferred and unknown values, and require user review before calculations. Unknown required values block submission. Persist corrections across reloads. Validate with shared schema, then revalidate on server.

```text
+------------------------------------------------------------+
| TrackToken / Calculator               Step: Input and review|
| [Describe with AI] [Enter manually]                        |
| Describe your workload...                                  |
| [Extract workloads]                                        |
+--------------------------------------+---------------------+
| Workload 1                  [Remove] | Review               |
| Provider [select] Model [select]     | 1 workload          |
| Requests / month [          ]        | Missing fields: 0   |
| Input tokens [ ] Output tokens [ ]   | Pricing basis: USD  |
| Task [select] Quality [select]       |                     |
| Repeated prefix [%] Batch-ready [%]  | [Calculate savings] |
| [Add workload]                       | Public report notice|
+--------------------------------------+---------------------+
```

Repeated prefix and batch-ready share must be editable as percentages, with fractions in the shared contract. Explain prefix reuse does not guarantee cache hits. Show current selected model's limits or pricing status. Provide actionable errors and focus the first invalid input after submission. Before report creation, explain anyone with the generated link can see model names, volumes and savings; raw descriptions and private lead info are excluded. Avoid showing actual cost calculation from inferred data before explicit review.

## Report page

The dashboard renders the saved public snapshot on the server. It preserves stored USD precision, pairs each visual bar with a labeled amount, and shows the hypothetical Meterline scenario separately. For historical reports it uses retained evidence and only consults current catalog metadata when the catalog version matches. When the snapshot lacks a source or detailed rejection reason, the dashboard states the available evidence and describes the applicable eligibility requirements.

Milestone 14 adds the share link near the report heading and an optional contact section below the results. The server selects the primary invitation from exact technical monthly savings. Contact options reuse one form and require fresh consent when the intent changes. A successful submission acknowledges receipt. Clipboard failure shows a selectable public URL.

1. Report header: creation date, catalog version/check date, share/copy link, edit workload.
2. Three KPI cards: current monthly cost, optimized monthly cost (technical savings only), annual technical savings; display monthly savings and percent, with zero-spend case defined as not applicable.
3. Savings attribution chart: horizontal bar chart or waterfall with labels and equivalent text/table. Applied contributions reconcile with current minus optimized spend. Show unavailable or zero-saving levers honestly. Show routing versus replacement as competing scenarios when relevant; never sum mutually exclusive savings.
4. Per-workload cards/table: current model/cost, recommended strategy/model, optimized cost, savings and one-sentence reason. Expand to inspect top three eligible options (or all if fewer), price, task quality evidence, cost, limitations and trade-offs. Do not fabricate third options.
5. Assumptions and methodology: expandable but visible summary, official prices with dates, quality citations, cache assumptions, batch rules, routing split, token equivalence and annual projection. No quality guarantee. Encourage representative workload testing before migration.
6. Meterline scenario: separate additional hypothetical 20% discount and final combined estimate, labeled fictional scenario. Do not mix with technical chart totals. Trigger prominent call-interest CTA when technical monthly savings > $1,000 (proposed threshold basis). Below $50 or already efficient, say so and show price-drop interest signup. At exactly $50 or $1,000, use ordinary report-save flow unless an already-efficient rule applies. No live scheduling or monitoring claims.
7. Save report: email required only after results; optional company, role and spend band. Explain email purpose and consent; do not silently enroll users in alerts. Use separate intents for report, call and price alerts. Handle success, delivery error and retry safely; report remains accessible. No fake delivery confirmation.

```text
+------------------------------------------------------------+
| Optimization report                       [Edit] [Share]   |
| Estimated using catalog version / date                     |
| Current monthly   Optimized monthly   Annual savings       |
| $1,000            $650                $4,200               |
|                         Illustrative sample numbers        |
+------------------------------------------------------------+
| Savings breakdown (technical)                              |
| Model change  $200  |################|                     |
| Cache         $100  |########|                             |
| Batch          $50  |####|                                 |
| Routing         $0  |                                      |
+------------------------------------------------------------+
| Workloads / top model options / evidence / trade-offs       |
| Methodology and assumptions                                |
| Additional hypothetical Meterline discount                 |
| [Email report]                                             |
+------------------------------------------------------------+
```

## Social sharing

Generate dynamic OG image (1200 x 630 proposed) with TrackToken wordmark, annual or monthly savings with period, and 'Estimated savings' label. Do not include raw descriptions, email, company, role, spend band or private identifiers. Twitter/X card metadata. Public report accessible without login; unguessable slug and noindex are proposed to reduce accidental discovery, not access controls. Copy link with an accessible success notification. Confirm sharing/public data disclosure. Test on deployed URL with metadata and OG requests.

## State checklist

| Surface | States |
|---|---|
| Calculator | empty, populated, editing, invalid, extraction pending, review, AI unavailable, rate limited, budget exhausted, calculate pending, server error |
| Reports | loading, available, no savings, high savings, insufficient eligible alternatives, not found, transient failure |
| Email | idle, invalid, submitting, sent, failed, duplicate/retry, rate limited |
| Share | copy success, copy failure with selectable URL |

## Acceptance criteria

- All six MVP features discoverable and usable on mobile and desktop; manual path always available when AI fails.
- No email or account gate before results. No PII or raw free-text in public reports/OG metadata.
- Numeric labels, units and chart alternative are clear; benchmark-based quality is never represented as guaranteed.
- Keyboard-only flow, visible focus, meaningful headings, accessible field labels and error summaries, screen-reader status for asynchronous actions.
- Check widths 360, 390, 768, 1024 and 1440px; avoid unintended overflow, especially comparison tables (use a responsive layout or labeled scroll region).
- Validate high/low/zero-savings, missing data, unsupported pricing and email failure flows.
- Measure deployed mobile Lighthouse performance >=85, accessibility >=90, best practices >=90. These are targets, not achieved scores.

## Build order

First implement tokens and basic components, then landing, calculator/review, report, and lead/share flows. Prefer server-rendered landing and public report shell; load only required client interactions. Avoid heavy motion and unnecessary chart libraries in landing. Defer visual polish until functional paths work. Document real screenshots in README and update this design after actual interviews and implementation.
