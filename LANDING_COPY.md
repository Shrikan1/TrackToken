# TrackToken — Landing copy

Landing copy used in Milestone 10. Validate the workflow and copy with customer conversations before submission.

## Hero headline (6 words)

Spend less on your LLM APIs.

## Subheadline (20 words)

Compare models, uncover caching and batch savings, and get a clear optimization plan for your AI workloads. No account required.

## Primary CTA

Analyze my workload

Supporting text: Free to use. See your results before sharing your email.

## Social proof block

**Example cost report · Mock workload · USD**

The example uses 100,000 Claude Sonnet 5.5 requests per month, with 2,000 input and 300 output tokens per request. It assumes a 60% repeated prefix share and 50% batch eligibility. The landing page shows the deterministic engine's estimate for these inputs and links to the catalog's pricing source. [Example workload and report](src/features/landing/example-report.tsx)

## How it works

1. Describe your workload in plain English or enter the details manually.
2. Review your inputs, including any AI-inferred values.
3. Explore model alternatives, pricing strategies and estimated savings with sources and assumptions.

## FAQ

### Is my data stored?

Your structured workload and results are stored to create a shareable report. Anyone with the report link can see model names, request volumes and savings. We do not include email, company name or raw intake text in public reports. Email and optional lead details are stored privately only when submitted. Raw AI descriptions are sent to our AI intake provider when you use that feature; avoid sensitive or proprietary content. This copy describes the intended implementation and must be checked against deployed behavior and provider retention policies before launch.

### How accurate is this?

Estimates use published model pricing and the workload inputs you confirm. Actual bills can differ because of tokenization, cache hits, context thresholds, usage changes and contract terms. Reports show assumptions and source dates. Validate a recommended model on representative tasks before switching.

### Do I need an API key or an account?

No. You can use the manual calculator or optional AI-assisted intake without supplying an API key or creating an account. Email is requested only after results if you want to save the report or express interest in follow-up.

### Will a cheaper model match my current model's quality?

Not necessarily. TrackToken filters alternatives using task-specific quality evidence and your stated requirement. Benchmarks are directional, not guarantees of performance on your own workload. Test representative cases before migrating.

### What if my workload is already optimized?

We'll show that honestly instead of inventing savings. You can register interest in future price-drop notifications. The MVP signup records interest; it does not promise an automated price-monitoring service unless that bonus feature is actually implemented.
