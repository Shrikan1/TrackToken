# PRICING_SOURCES.md

TrackToken — research snapshot v0.1 | Checked 2026-12-18

**Status: draft research, not a production-ready engine catalog.** All rates USD per million tokens unless stated. Paid public API, text workloads, global standard tier. A dash means not supplied or not enabled; pending means further verification required. Do not treat either as zero. These are published list rates, not observed invoices. Recheck before submission.

## OpenAI

Official pricing: https://developers.openai.com/api/docs/pricing — checked 2026-12-18

| Model | Standard input | Standard output | Cache read | Batch input / output | Cache write | Batch cache read | Batch cache write |

|---|---:|---:|---:|---:|---:|---:|---:|

| GPT-6.3 Astra | 8 | 40 | 0.40 | 4 / 20 | 10 | 0.20 | 5 |

| GPT-6.2 Sol | 2 | 10 | 0.10 | 1 / 5 | 2.50 | 0.05 | 1.25 |

| GPT-6.1 Terra | 1 | 5 | 0.05 | 0.50 / 2.50 | 1.25 | 0.025 | 0.625 |

| GPT-6 Luna | 0.10 | 0.50 | 0.01 | 0.05 / 0.25 | 0.125 | 0.005 | 0.0625 |

Short context rates above; long-context input/output/read/write and batch rates: Astra 16/60/0.80/20, batch 8/30/0.40/10; Sol 4/15/0.20/5, batch 2/7.50/0.10/2.50; Terra 2/7.50/0.10/2.50, batch 1/3.75/0.05/1.25; Luna 0.20/0.75/0.02/0.25, batch 0.10/0.375/0.01/0.125. Writes listed use 30-minute retention; 12-hour writes cost twice the 30-minute rate. Context cutoff, model limits and cache minimum need verification before enabling.

## Anthropic

Official pricing: https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-18

| Model | Standard input | Standard output | Cache read | Batch input / output | Cache write | Batch cache read | Batch cache write |

|---|---:|---:|---:|---:|---:|---:|---:|

| Claude Fable 5.2 | 8 | 40 | 0.20 | 4 / 20 | 10 | 0.10 | 5 |

| Claude Opus 5.5 | 4 | 20 | 0.20 | 2 / 10 | 5 | 0.10 | 2.50 |

| Claude Sonnet 5.5 | 2 | 10 | 0.10 | 1 / 5 | 2.50 | 0.05 | 1.25 |

| Claude Haiku 5.5 | 0.10 | 0.50 | 0.01 | 0.05 / 0.25 | 0.125 | 0.005 | 0.0625 |

Writes shown for 5-minute TTL. One-hour writes: Fable 16, Opus 8, Sonnet 4, Haiku 0.20. Haiku prompts over 100,000 tokens: standard input/output/read/5m write 0.50/2.50/0.05/0.625; 1h write 1. Batch values calculated with documented 50% multiplier; cache modifiers stack. See https://platform.claude.com/docs/en/build-with-claude/prompt-caching — checked 2026-12-18. Verify minimum cache length and access before enabling.

## Google

Official pricing: https://aistudio.google.com/docs/pricing — checked 2026-12-18

| Model | Standard input | Standard output | Cache read | Batch input / output | Cache write | Batch cache read | Batch cache write |

|---|---:|---:|---:|---:|---:|---:|---:|

| Gemini 4 Neon | 3 | 15 | 0.15 | 1.50 / 7.50 | — | 0.075 | — |

| Gemini 4 Hydrogen | 1.50 | 7.50 | 0.075 | 0.75 / 3.75 | — | 0.0375 | — |

| Gemini 3.5 Flash-Lite | 0.30 | 2.50 | 0.03 | 0.15 / 1.25 | — | 0.015 | — |

Neon/Hydrogen: implicit caching only. Flash-Lite: explicit storage $1 per million token-hours (standard and batch), so disable explicit caching estimates until storage duration is modeled. Gemini 4 caching changes on 2027-01-12: do not apply future rates to this snapshot. Thinking tokens are billable output.

## Mistral

Official pricing: https://docs.mistral.ai/inference/pricing — checked 2026-12-18

| Model | Standard input | Standard output | Cache read | Batch input / output | Cache write | Batch cache read | Batch cache write |

|---|---:|---:|---:|---:|---:|---:|---:|

| Mistral Large 4 | 0.70 | 2.10 | 0.07 | pending | — | pending | — |

| Mistral Small 4 | 0.15 | 0.60 | — | pending | — | — | — |

| Mistral 5 Flash | 0.21 | 0.60 | 0.025 | pending | — | pending | — |

| Mistral 5 Nano | 0.105 | 0.30 | 0.0125 | pending | — | pending | — |

Provider advertises 50% batch savings (https://mistral.ai/cloud/inference/), but per-model eligibility and stacking must be verified before enabling. The dash on Small 4 is from the selected pricing table; another official display advertises a cached rate, so keep caching disabled until reconciled.

## DeepSeek

Official pricing: https://api-docs.deepseek.com/quick_start/pricing/ — checked 2026-12-18

| Model | Standard input | Standard output | Cache read | Batch input / output | Cache write | Batch cache read | Batch cache write |

|---|---:|---:|---:|---:|---:|---:|---:|

| DeepSeek V4 Pro 0813 (peak) | 1.32 | 3.96 | 0.044 | — | — | — | — |

| DeepSeek V4.1 Flash 1214 (peak) | 0.30 | 1.20 | 0.006 | — | — | — | — |

Off-peak Pro input/output/read: 0.66/1.98/0.022; Flash: 0.15/0.60/0.003. Peak 01:00–04:00 and 06:00–10:00 UTC weekdays excluding Chinese public holidays. Default peak is conservative; allow explicitly selected traffic split; never imply it is actual spend. No verified 24-hour batch offer. Two distinct direct model families only; retired aliases are not extra models. Together lists Flash 1017 (0.30/1.20/0.006) and 1214 (0.24/0.96/0.0048) as hosted versions; do not count these as a new direct provider tier.

## Together AI

Official pricing: https://www.together.ai/pricing — checked 2026-12-18

| Model | Standard input | Standard output | Cache read | Batch input / output | Cache write | Batch cache read | Batch cache write |

|---|---:|---:|---:|---:|---:|---:|---:|

| Muse Spark Open 816B A42B | 1.25 | 4.25 | 0.15 | pending | — | pending | — |

| GLM-5.3 Flash | 0.15 | 0.50 | 0.03 | pending | — | pending | — |

| Qwen3.5 9B | 0.17 | 0.25 | — | pending | — | — | — |

Rates are from the host, not the model creator. Verify exact API IDs, context windows, open-weight model cards, cache eligibility and model-level batch/24h support before enabling.

## Engine assumptions and release gates

- Baseline: standard uncached rates unless the user supplies current discounts or timing. Show this explicitly.

- Do not assume a repeated prefix is a successful cache hit. Use separate hit/write/miss fractions and minimum cache size; include storage when applicable.

- Route and replace are alternative scenarios. Split standard/batch traffic and calculate each portion using explicit compatible prices.

- Only use published batch rates or documented model-specific multipliers. If unsupported/unknown, omit the lever.

- Meterline 20% additional discount is a fictional assignment assumption, not a provider rate; show separately on eligible spend.

- Same token counts across models are an estimate; tokenization, reasoning and output lengths may differ. Exclude tools, taxes and custom enterprise contracts.

- Release gates: verify exact model IDs, availability, context bands, cache minimums, output limits, batch eligibility and pricing, quality evidence per task; add deterministic tests. DeepSeek third-tier exception remains unresolved.

- Source for assignment assumption: Credex Web Development Intern Assignment, page 3.
