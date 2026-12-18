# MODEL_TIERS.md

TrackToken — draft quality research v0.1 | 2026-12-18

**Not a validated recommendation catalog.** The cells below are conservative proposed engineering judgments, not measured task performance. A question mark indicates insufficient evidence, not poor quality. All entries require task-level review before shipping; the linked documents establish the starting evidence, not a guarantee for every cell.

## Tier policy

F = frontier candidate; M = mid/strong general-purpose candidate; S = small/basic candidate; ? = unassigned. Provider marketing tiers are separate. `must_stay_frontier` permits F only, `good_enough` permits F/M, `cheapest_that_works` permits F/M/S only if task evidence and capabilities pass. Missing evidence never passes. If no replacement qualifies, preserve the current model and offer supported pricing levers.

## Proposed research matrix

| Model | Chat | Classification / extraction | Summarization | Code | RAG/Q&A | Agentic | Evidence (checked 2026-12-18) | Rationale / limitation |

|---|---|---|---|---|---|---|---|---|

| GPT-6.3 Astra | F | F | M | F | M | F | [Source](https://developers.openai.com/api/docs/models/gpt-6.3-astra) | Flagship complex reasoning and coding; simple tasks not separately benchmarked. |

| GPT-6.2 Sol | M | M | M | M | M | M | [Source](https://developers.openai.com/api/docs/models/all) | General work, coding and agents; other tasks are provisional. |

| GPT-6.1 Terra | M | M | M | ? | ? | ? | [Source](https://developers.openai.com/api/docs/models/all) | Efficient general writing; complex tasks need evidence. |

| GPT-6 Luna | S | S | ? | ? | ? | ? | [Source](https://developers.openai.com/api/docs/models/gpt-6-luna) | Focused high-volume tasks; test extraction. |

| Claude Fable 5.2 | F | M | M | F | M | F | [Source](https://platform.claude.com/docs/en/about-claude/pricing) | Complex reasoning and long-horizon agents; other tasks judgment. |

| Claude Opus 5.5 | M | M | M | F | M | F | [Source](https://platform.claude.com/docs/en/about-claude/pricing) | Agentic coding and knowledge work. |

| Claude Sonnet 5.5 | M | M | M | M | M | M | [Source](https://www.anthropic.com/claude-haiku-5-5) | Provider comparison supports relative coding strength; general tasks need testing. |

| Claude Haiku 5.5 | S | M | S | ? | ? | ? | [Source](https://www.anthropic.com/claude-haiku-5-5) | Explicit extraction/classification positioning; complex code not assumed. |

| Gemini 4 Neon | M | M | M | F | M | F | [Source](https://aistudio.google.com/docs/pricing#gemini-4-neon) | Complex software and knowledge workflows. |

| Gemini 4 Hydrogen | M | M | M | M | ? | M | [Source](https://aistudio.google.com/docs/pricing#gemini-4-hydrogen) | Everyday coding and agents; RAG unverified. |

| Gemini 3.5 Flash-Lite | S | S | S | ? | ? | S | [Source](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) | Simple data processing and high-volume agents; do not assume complex workflows. |

| Mistral Large 4 | M | ? | ? | M | ? | M | [Source](https://mistral.ai/pricing/) | General tasks and coding; comparative strength is not proof of frontier quality. |

| Mistral Small 4 | S | ? | ? | ? | ? | ? | [Source](https://mistral.ai/pricing/) | Cost-sensitive product positioning, limited task evidence. |

| Mistral 5 Flash | ? | ? | ? | ? | ? | ? | [Source](https://docs.mistral.ai/inference/pricing) | Pricing confirmed; task evidence pending. |

| Mistral 5 Nano | S | ? | ? | ? | ? | ? | [Source](https://artificialanalysis.ai/models/comparisons/mistral-5-0-nano-vs-gpt-6-luna) | General benchmark comparison; task validation required. |

| DeepSeek V4 Pro 0813 | ? | ? | ? | ? | ? | ? | [Source](https://artificialanalysis.ai/embed/llm-performance-leaderboard) | Current release has lower composite score than newer Flash; do not assume Pro is stronger. |

| DeepSeek V4.1 Flash 1214 | M | ? | ? | ? | ? | ? | [Source](https://artificialanalysis.ai/embed/llm-performance-leaderboard) | General composite evidence, not task-specific. |

| Muse Spark Open 816B A42B | M | ? | ? | ? | ? | ? | [Source](https://artificialanalysis.ai/models/comparisons/muse-spark-open-vs-glm-5-3-flash) | General comparative evidence; exact host fidelity not verified. |

| GLM-5.3 Flash | S | ? | ? | ? | ? | ? | [Source](https://artificialanalysis.ai/models/comparisons/muse-spark-open-vs-glm-5-3-flash) | General comparison; task validation pending. |

| Qwen3.5 9B | S | ? | ? | ? | ? | ? | [Source](https://artificialanalysis.ai/articles/qwen3-5-small-models) | Small-model evaluations are proxies, not workload guarantees. |

## Task evidence rubric (to complete before production)

| Task | Evidence to inspect | User validation |

|---|---|---|

| Chat | instruction following and preference tests | representative conversations, refusal and factual error checks |

| Classification/extraction | structured output and extraction benchmarks | labeled examples, field-level accuracy and JSON validity |

| Summarization | long-context and factual consistency evaluations | reference summaries, omissions and hallucination checks |

| Code generation | FrontierCode, SWE-bench or Terminal-Bench | repository tests and correctness |

| RAG/Q&A | long-context reasoning and grounded QA | retrieval-aware answers, citations and abstention |

| Agentic | AutomationBench, tool-call or agentic benchmarks | success rate, step count and retry costs |

Primary comparison starting point: https://artificialanalysis.ai/models/releases and https://artificialanalysis.ai/leaderboards/models (checked 2026-12-18). Composite scores are not task-specific scores. Compare exact revisions, effort settings, benchmark versions and serving endpoints. Record model, task, benchmark, score or provider claim, date, judgment and limitations for each promoted cell.

## Recommendation safety

- Filter by context/output limits, required capabilities and task quality before price.

- Routing requires an explicit traffic split and a caller-verified evaluation for the proposed subset and exact provider, model, task and quality requirement. The engine also enforces the workload’s catalog task-tier floor. Frontier-only workloads retain the frontier requirement on the routed subset.

- Recommend evaluation on actual workload before migration. Show trade-offs and confidence.

- Do not fabricate missing evaluations. The matrix is a research queue, not a completed assignment deliverable.

## Outstanding work

Confirm model availability, exact API IDs, per-task sources for all proposed placements and evidence for three distinct tiers per provider. DeepSeek direct API currently has only two distinct models; document this and investigate alternative hosts.
