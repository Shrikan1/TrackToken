/**
 * TrackToken versioned pricing catalog — v1.0.0
 *
 * Data sourced from official provider pricing pages (checked 2026-12-18).
 * See PRICING_SOURCES.md for per-rate citations, MODEL_TIERS.md for quality evidence.
 *
 * Rules:
 *  - null means "unsupported or unverified" — never use 0 as a stand-in.
 *  - Rates are USD per million tokens (strings to avoid floating-point drift).
 *  - providerTier is the provider's own marketing tier, NOT quality for a task.
 *  - Quality tiers per task come from MODEL_TIERS.md evidence; "?" entries are omitted.
 *  - Price bands: minInputTokens/maxInputTokens are inclusive token-count thresholds
 *    for the band. maxInputTokens: null means unbounded.
 *
 * Do NOT edit rates without updating the version, adding a sourceId, and re-running tests.
 */

import type { PricingCatalog } from '../validation/contracts';

export const CATALOG_VERSION = '1.0.0';

export const RAW_CATALOG: PricingCatalog = {
  version: CATALOG_VERSION,

  sources: [
    // OpenAI
    {
      id: 'openai-pricing-2026-12-18',
      url: 'https://developers.openai.com/api/docs/pricing',
      checkedOn: '2026-12-18',
    },
    // Anthropic
    {
      id: 'anthropic-pricing-2026-12-18',
      url: 'https://platform.claude.com/docs/en/about-claude/pricing',
      checkedOn: '2026-12-18',
    },
    {
      id: 'anthropic-batch-2026-12-18',
      url: 'https://platform.claude.com/docs/en/build-with-claude/batch-processing',
      checkedOn: '2026-12-18',
    },
    {
      id: 'anthropic-cache-2026-12-18',
      url: 'https://platform.claude.com/docs/en/build-with-claude/prompt-caching',
      checkedOn: '2026-12-18',
    },
    // Google
    {
      id: 'google-pricing-2026-12-18',
      url: 'https://aistudio.google.com/docs/pricing',
      checkedOn: '2026-12-18',
    },
    // Mistral
    {
      id: 'mistral-pricing-2026-12-18',
      url: 'https://docs.mistral.ai/inference/pricing',
      checkedOn: '2026-12-18',
    },
    // DeepSeek
    {
      id: 'deepseek-pricing-2026-12-18',
      url: 'https://api-docs.deepseek.com/quick_start/pricing/',
      checkedOn: '2026-12-18',
    },
    // Together AI
    {
      id: 'together-pricing-2026-12-18',
      url: 'https://www.together.ai/pricing',
      checkedOn: '2026-12-18',
    },
  ],

  models: [
    // ─────────────────────────────────────────────────────────────
    // OpenAI  (provider id: "openai")
    // Short-context band: 0–127,999 input tokens
    // Long-context band: 128,000+ input tokens
    // Cache: 30-minute retention at listed write rates
    // Batch: 50% discount applied per published rates
    // Stacking: batch + cache read supported (batchReadUsdPerMillion)
    // ─────────────────────────────────────────────────────────────
    {
      id: 'gpt-6.3-astra',
      providerId: 'openai',
      displayName: 'GPT-6.3 Astra',
      providerTier: 'flagship',
      maxContextTokens: 1000000,
      maxOutputTokens: 100000,
      priceBands: [
        {
          // Short context: 0 – 127,999 input tokens
          minInputTokens: 0,
          maxInputTokens: 127999,
          standard: { inputUsdPerMillion: '8', outputUsdPerMillion: '40' },
          batch: { inputUsdPerMillion: '4', outputUsdPerMillion: '20' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.40',
            writeUsdPerMillion: '10',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.20',
            batchWriteUsdPerMillion: '5',
          },
          sourceIds: ['openai-pricing-2026-12-18'],
        },
        {
          // Long context: 128,000+ input tokens
          minInputTokens: 128000,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '16', outputUsdPerMillion: '60' },
          batch: { inputUsdPerMillion: '8', outputUsdPerMillion: '30' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.80',
            writeUsdPerMillion: '20',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.40',
            batchWriteUsdPerMillion: '10',
          },
          sourceIds: ['openai-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'frontier', sourceIds: ['openai-pricing-2026-12-18'], note: 'Flagship complex reasoning.' },
        { taskType: 'classification_extraction', tier: 'frontier', sourceIds: ['openai-pricing-2026-12-18'], note: 'Flagship; simple tasks not separately benchmarked.' },
        { taskType: 'summarization', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'Simple tasks not separately benchmarked.' },
        { taskType: 'code_generation', tier: 'frontier', sourceIds: ['openai-pricing-2026-12-18'], note: 'Flagship complex reasoning and coding.' },
        { taskType: 'rag_qa', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'Simple tasks not separately benchmarked.' },
        { taskType: 'agentic_multi_step', tier: 'frontier', sourceIds: ['openai-pricing-2026-12-18'], note: 'Flagship complex reasoning.' },
      ],
      pricingNotes: [
        'Cache write retention: 30 minutes. 12-hour writes cost 2× the 30-minute rate.',
        'Long-context band activates at 128,000 input tokens.',
        'Batch and cache read can stack per published documentation.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'gpt-6.2-sol',
      providerId: 'openai',
      displayName: 'GPT-6.2 Sol',
      providerTier: 'mid',
      maxContextTokens: 200000,
      maxOutputTokens: 16384,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: 127999,
          standard: { inputUsdPerMillion: '2', outputUsdPerMillion: '10' },
          batch: { inputUsdPerMillion: '1', outputUsdPerMillion: '5' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.10',
            writeUsdPerMillion: '2.50',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.05',
            batchWriteUsdPerMillion: '1.25',
          },
          sourceIds: ['openai-pricing-2026-12-18'],
        },
        {
          minInputTokens: 128000,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '4', outputUsdPerMillion: '15' },
          batch: { inputUsdPerMillion: '2', outputUsdPerMillion: '7.50' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.20',
            writeUsdPerMillion: '5',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.10',
            batchWriteUsdPerMillion: '2.50',
          },
          sourceIds: ['openai-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'General work.' },
        { taskType: 'classification_extraction', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'General work.' },
        { taskType: 'summarization', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'General work.' },
        { taskType: 'code_generation', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'General coding; provisional.' },
        { taskType: 'rag_qa', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'General work; provisional.' },
        { taskType: 'agentic_multi_step', tier: 'mid', sourceIds: ['openai-pricing-2026-12-18'], note: 'General agents; provisional.' },
      ],
      pricingNotes: [
        'Cache write retention: 30 minutes.',
        'Long-context band activates at 128,000 input tokens.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'gpt-6-luna',
      providerId: 'openai',
      displayName: 'GPT-6 Luna',
      providerTier: 'small',
      maxContextTokens: 128000,
      maxOutputTokens: 4096,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: 127999,
          standard: { inputUsdPerMillion: '0.10', outputUsdPerMillion: '0.50' },
          batch: { inputUsdPerMillion: '0.05', outputUsdPerMillion: '0.25' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.01',
            writeUsdPerMillion: '0.125',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.005',
            batchWriteUsdPerMillion: '0.0625',
          },
          sourceIds: ['openai-pricing-2026-12-18'],
        },
        {
          minInputTokens: 128000,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.20', outputUsdPerMillion: '0.75' },
          batch: { inputUsdPerMillion: '0.10', outputUsdPerMillion: '0.375' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.02',
            writeUsdPerMillion: '0.25',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.01',
            batchWriteUsdPerMillion: '0.125',
          },
          sourceIds: ['openai-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'small', sourceIds: ['openai-pricing-2026-12-18'], note: 'Focused high-volume tasks.' },
        { taskType: 'classification_extraction', tier: 'small', sourceIds: ['openai-pricing-2026-12-18'], note: 'Explicit extraction; test before production use.' },
      ],
      pricingNotes: [
        'Cache write retention: 30 minutes.',
        'Long-context band activates at 128,000 input tokens.',
      ],
      optimizationSupport: 'supported',
    },

    // ─────────────────────────────────────────────────────────────
    // Anthropic  (provider id: "anthropic")
    // Cache write TTL 5 minutes at listed rates; 1-hour TTL costs 2×.
    // Batch = 50% of standard (documented multiplier, not per-token table).
    // Cache and batch stack per documentation.
    // Haiku 5.5 has a separate price band above 100,000 input tokens.
    // ─────────────────────────────────────────────────────────────
    {
      id: 'claude-fable-5.2',
      providerId: 'anthropic',
      displayName: 'Claude Fable 5.2',
      providerTier: 'flagship',
      maxContextTokens: 2000000,
      maxOutputTokens: 32000,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '8', outputUsdPerMillion: '40' },
          batch: { inputUsdPerMillion: '4', outputUsdPerMillion: '20' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.20',
            writeUsdPerMillion: '10',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.10',
            batchWriteUsdPerMillion: '5',
          },
          sourceIds: ['anthropic-pricing-2026-12-18', 'anthropic-batch-2026-12-18', 'anthropic-cache-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'frontier', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Complex reasoning flagship.' },
        { taskType: 'classification_extraction', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'summarization', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'code_generation', tier: 'frontier', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Complex reasoning and coding flagship.' },
        { taskType: 'rag_qa', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'agentic_multi_step', tier: 'frontier', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Long-horizon agents.' },
      ],
      pricingNotes: [
        'Cache write TTL: 5 minutes. 1-hour TTL write rate: $16/M.',
        'Batch pricing is 50% of standard per Anthropic documentation.',
        'Batch and cache modifiers stack per documentation.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'claude-sonnet-5.5',
      providerId: 'anthropic',
      displayName: 'Claude Sonnet 5.5',
      providerTier: 'mid',
      maxContextTokens: 200000,
      maxOutputTokens: 16000,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '2', outputUsdPerMillion: '10' },
          batch: { inputUsdPerMillion: '1', outputUsdPerMillion: '5' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.10',
            writeUsdPerMillion: '2.50',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.05',
            batchWriteUsdPerMillion: '1.25',
          },
          sourceIds: ['anthropic-pricing-2026-12-18', 'anthropic-batch-2026-12-18', 'anthropic-cache-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Provider comparison supports relative strength.' },
        { taskType: 'classification_extraction', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Provider comparison.' },
        { taskType: 'summarization', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Provider comparison.' },
        { taskType: 'code_generation', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'General coding tasks.' },
        { taskType: 'rag_qa', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'General work.' },
        { taskType: 'agentic_multi_step', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'General agents.' },
      ],
      pricingNotes: [
        'Cache write TTL: 5 minutes. 1-hour TTL write rate: $4/M.',
        'Batch pricing is 50% of standard.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'claude-haiku-5.5',
      providerId: 'anthropic',
      displayName: 'Claude Haiku 5.5',
      providerTier: 'small',
      maxContextTokens: 200000,
      maxOutputTokens: 8192,
      priceBands: [
        {
          // Standard band: 0 – 99,999 input tokens
          minInputTokens: 0,
          maxInputTokens: 99999,
          standard: { inputUsdPerMillion: '0.10', outputUsdPerMillion: '0.50' },
          batch: { inputUsdPerMillion: '0.05', outputUsdPerMillion: '0.25' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.01',
            writeUsdPerMillion: '0.125',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.005',
            batchWriteUsdPerMillion: '0.0625',
          },
          sourceIds: ['anthropic-pricing-2026-12-18', 'anthropic-cache-2026-12-18'],
        },
        {
          // Long-prompt band: 100,000+ input tokens
          minInputTokens: 100000,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.50', outputUsdPerMillion: '2.50' },
          batch: { inputUsdPerMillion: '0.25', outputUsdPerMillion: '1.25' },
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.05',
            writeUsdPerMillion: '0.625',
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,  // Not documented for combined scenario
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['anthropic-pricing-2026-12-18', 'anthropic-cache-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'small', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Focused high-volume tasks.' },
        { taskType: 'classification_extraction', tier: 'mid', sourceIds: ['anthropic-pricing-2026-12-18'], note: 'Explicit extraction/classification positioning.' },
      ],
      pricingNotes: [
        'Long-prompt band activates at 100,000 input tokens.',
        'Cache write TTL: 5 minutes. 1-hour TTL above 100k: $1/M.',
        'Batch + cache stacking above 100k not documented; set to null.',
      ],
      optimizationSupport: 'supported',
    },

    // ─────────────────────────────────────────────────────────────
    // Google  (provider id: "google")
    // Neon/Hydrogen: implicit caching only (no write surcharge).
    // Flash-Lite: explicit storage $1/M token-hour; disabled in baseline.
    // Batch: 50% of standard per published rates.
    // Cache write: null = implicit caching (no write surcharge model).
    // Pricing change note: Gemini 4 rates change 2027-01-12; use current rates only.
    // ─────────────────────────────────────────────────────────────
    {
      id: 'gemini-4-neon',
      providerId: 'google',
      displayName: 'Gemini 4 Neon',
      providerTier: 'flagship',
      maxContextTokens: 1000000,
      maxOutputTokens: 65536,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '3', outputUsdPerMillion: '15' },
          batch: { inputUsdPerMillion: '1.50', outputUsdPerMillion: '7.50' },
          cache: {
            minPrefixTokens: 32768,
            readUsdPerMillion: '0.15',
            writeUsdPerMillion: null,          // Implicit caching — no write surcharge
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.075',
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['google-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Complex software and knowledge workflows.' },
        { taskType: 'classification_extraction', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'summarization', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'code_generation', tier: 'frontier', sourceIds: ['google-pricing-2026-12-18'], note: 'Complex software workflows.' },
        { taskType: 'rag_qa', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Knowledge workflows.' },
        { taskType: 'agentic_multi_step', tier: 'frontier', sourceIds: ['google-pricing-2026-12-18'], note: 'Complex software workflows.' },
      ],
      pricingNotes: [
        'Implicit caching only — no write surcharge. Cache read is automatic when eligible.',
        'Pricing changes on 2027-01-12; this catalog uses pre-change rates.',
        'Thinking tokens are billed as output tokens.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'gemini-4-hydrogen',
      providerId: 'google',
      displayName: 'Gemini 4 Hydrogen',
      providerTier: 'mid',
      maxContextTokens: 1000000,
      maxOutputTokens: 32768,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '1.50', outputUsdPerMillion: '7.50' },
          batch: { inputUsdPerMillion: '0.75', outputUsdPerMillion: '3.75' },
          cache: {
            minPrefixTokens: 32768,
            readUsdPerMillion: '0.075',
            writeUsdPerMillion: null,          // Implicit caching
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: '0.0375',
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['google-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Everyday coding and agents.' },
        { taskType: 'classification_extraction', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'summarization', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Engineering judgment.' },
        { taskType: 'code_generation', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Everyday coding.' },
        { taskType: 'agentic_multi_step', tier: 'mid', sourceIds: ['google-pricing-2026-12-18'], note: 'Everyday agents.' },
      ],
      pricingNotes: [
        'Implicit caching only — no write surcharge.',
        'RAG/Q&A quality unverified; not listed in quality matrix.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'gemini-3.5-flash-lite',
      providerId: 'google',
      displayName: 'Gemini 3.5 Flash-Lite',
      providerTier: 'small',
      maxContextTokens: 1000000,
      maxOutputTokens: 8192,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.30', outputUsdPerMillion: '2.50' },
          batch: { inputUsdPerMillion: '0.15', outputUsdPerMillion: '1.25' },
          // Explicit caching requires storage at $1/M token-hour.
          // Storage duration is unmodeled in this engine version; disable cache estimates.
          cache: null,
          sourceIds: ['google-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'small', sourceIds: ['google-pricing-2026-12-18'], note: 'Simple data processing and high-volume tasks.' },
        { taskType: 'classification_extraction', tier: 'small', sourceIds: ['google-pricing-2026-12-18'], note: 'Simple data processing.' },
        { taskType: 'summarization', tier: 'small', sourceIds: ['google-pricing-2026-12-18'], note: 'Simple data processing.' },
        { taskType: 'agentic_multi_step', tier: 'small', sourceIds: ['google-pricing-2026-12-18'], note: 'Simple high-volume agents only.' },
      ],
      pricingNotes: [
        'Explicit caching requires storage at $1/M token-hour; duration unmodeled — cache disabled.',
        'Batch rate uses standard × 50% per published documentation.',
      ],
      optimizationSupport: 'supported',
    },

    // ─────────────────────────────────────────────────────────────
    // Mistral  (provider id: "mistral")
    // Batch: per-model eligibility unverified — set to null.
    // Small 4 caching: conflicting official tables — disabled (null).
    // ─────────────────────────────────────────────────────────────
    {
      id: 'mistral-large-4',
      providerId: 'mistral',
      displayName: 'Mistral Large 4',
      providerTier: 'flagship',
      maxContextTokens: 131072,
      maxOutputTokens: 16384,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.70', outputUsdPerMillion: '2.10' },
          batch: null,     // Per-model eligibility unverified
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.07',
            writeUsdPerMillion: null,          // Implicit caching — no write surcharge documented
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,      // Batch eligibility unverified
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['mistral-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['mistral-pricing-2026-12-18'], note: 'General tasks.' },
        { taskType: 'code_generation', tier: 'mid', sourceIds: ['mistral-pricing-2026-12-18'], note: 'General coding.' },
        { taskType: 'agentic_multi_step', tier: 'mid', sourceIds: ['mistral-pricing-2026-12-18'], note: 'General agents.' },
      ],
      pricingNotes: [
        'Batch pricing: 50% advertised but per-model eligibility unverified — disabled.',
        'Caching: implicit read-only; no write surcharge documented.',
        'Classification, summarization and RAG quality unverified; omitted from quality matrix.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'mistral-5-flash',
      providerId: 'mistral',
      displayName: 'Mistral 5 Flash',
      providerTier: 'mid',
      maxContextTokens: 131072,
      maxOutputTokens: 16384,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.21', outputUsdPerMillion: '0.60' },
          batch: null,     // Per-model eligibility unverified
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.025',
            writeUsdPerMillion: null,          // Implicit caching
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['mistral-pricing-2026-12-18'],
        },
      ],
      quality: [
        // Task evidence pending — no quality entries; model is baseline_only for quality filtering
      ],
      pricingNotes: [
        'Pricing confirmed; task quality evidence pending — model excluded from quality-filtered recommendations.',
        'Batch eligibility unverified — disabled.',
      ],
      optimizationSupport: 'baseline_only',
    },

    {
      id: 'mistral-small-4',
      providerId: 'mistral',
      displayName: 'Mistral Small 4',
      providerTier: 'small',
      maxContextTokens: 131072,
      maxOutputTokens: 16384,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.15', outputUsdPerMillion: '0.60' },
          batch: null,     // Per-model eligibility unverified
          // Conflicting official tables for cache; disabled until reconciled.
          cache: null,
          sourceIds: ['mistral-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'small', sourceIds: ['mistral-pricing-2026-12-18'], note: 'Cost-sensitive tasks; limited evidence.' },
      ],
      pricingNotes: [
        'Caching: conflicting official tables — disabled until reconciled.',
        'Batch eligibility unverified — disabled.',
      ],
      optimizationSupport: 'supported',
    },

    // ─────────────────────────────────────────────────────────────
    // DeepSeek  (provider id: "deepseek")
    // Peak pricing is the conservative default (applied here).
    // Off-peak: Pro input 0.66, output 1.98, read 0.022;
    //            Flash input 0.15, output 0.60, read 0.003.
    // Batch: no verified 24-hour batch offer — null.
    // Only two distinct direct API model families; documented in PRICING_SOURCES.md.
    // ─────────────────────────────────────────────────────────────
    {
      id: 'deepseek-v4-pro-0813',
      providerId: 'deepseek',
      displayName: 'DeepSeek V4 Pro 0813',
      providerTier: 'flagship',
      maxContextTokens: 131072,
      maxOutputTokens: 8192,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          // Peak rates (conservative default; see pricingNotes for off-peak)
          standard: { inputUsdPerMillion: '1.32', outputUsdPerMillion: '3.96' },
          batch: null,       // No verified batch offer
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.044',
            writeUsdPerMillion: null,          // Not documented
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['deepseek-pricing-2026-12-18'],
        },
      ],
      quality: [
        // Composite leaderboard score lower than V4.1 Flash; task-specific evidence insufficient
      ],
      pricingNotes: [
        'Peak rates applied (conservative). Off-peak: input $0.66, output $1.98, cache read $0.022.',
        'Peak hours: 01:00–04:00 and 06:00–10:00 UTC weekdays (excl. Chinese public holidays).',
        'No verified 24-hour batch offer — batch disabled.',
        'Task quality evidence insufficient; model is baseline_only.',
      ],
      optimizationSupport: 'baseline_only',
    },

    {
      id: 'deepseek-v4.1-flash-1214',
      providerId: 'deepseek',
      displayName: 'DeepSeek V4.1 Flash 1214',
      providerTier: 'mid',
      maxContextTokens: 131072,
      maxOutputTokens: 8192,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          // Peak rates (conservative default)
          standard: { inputUsdPerMillion: '0.30', outputUsdPerMillion: '1.20' },
          batch: null,       // No verified batch offer
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.006',
            writeUsdPerMillion: null,
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['deepseek-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['deepseek-pricing-2026-12-18'], note: 'General composite evidence; task-specific validation required.' },
      ],
      pricingNotes: [
        'Peak rates applied (conservative). Off-peak: input $0.15, output $0.60, cache read $0.003.',
        'No verified batch offer — batch disabled.',
      ],
      optimizationSupport: 'supported',
    },

    // ─────────────────────────────────────────────────────────────
    // Together AI  (provider id: "together")
    // Hosted open-weight models; rates are from Together, not model creators.
    // Batch: per-model 24-hour support pending verification — null.
    // ─────────────────────────────────────────────────────────────
    {
      id: 'muse-spark-open-816b-a42b',
      providerId: 'together',
      displayName: 'Muse Spark Open 816B A42B',
      providerTier: 'flagship',
      maxContextTokens: 131072,
      maxOutputTokens: 16384,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '1.25', outputUsdPerMillion: '4.25' },
          batch: null,       // 24-hour batch support unverified
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.15',
            writeUsdPerMillion: null,          // Not documented
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['together-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'mid', sourceIds: ['together-pricing-2026-12-18'], note: 'General comparative evidence; exact host fidelity not verified.' },
      ],
      pricingNotes: [
        'Rates from Together AI host; open-weight model card compatibility not fully verified.',
        'Batch: 24-hour support unverified — disabled.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'glm-5.3-flash',
      providerId: 'together',
      displayName: 'GLM-5.3 Flash',
      providerTier: 'small',
      maxContextTokens: 131072,
      maxOutputTokens: 8192,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.15', outputUsdPerMillion: '0.50' },
          batch: null,
          cache: {
            minPrefixTokens: 1024,
            readUsdPerMillion: '0.03',
            writeUsdPerMillion: null,
            storageUsdPerMillionTokenHour: null,
            batchReadUsdPerMillion: null,
            batchWriteUsdPerMillion: null,
          },
          sourceIds: ['together-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'small', sourceIds: ['together-pricing-2026-12-18'], note: 'General comparison; task validation pending.' },
      ],
      pricingNotes: [
        'Batch: 24-hour support unverified — disabled.',
        'Task quality evidence limited to general benchmark comparison.',
      ],
      optimizationSupport: 'supported',
    },

    {
      id: 'qwen3.5-9b',
      providerId: 'together',
      displayName: 'Qwen3.5 9B',
      providerTier: 'small',
      maxContextTokens: 131072,
      maxOutputTokens: 8192,
      priceBands: [
        {
          minInputTokens: 0,
          maxInputTokens: null,
          standard: { inputUsdPerMillion: '0.17', outputUsdPerMillion: '0.25' },
          batch: null,
          cache: null,       // No cache eligibility documented
          sourceIds: ['together-pricing-2026-12-18'],
        },
      ],
      quality: [
        { taskType: 'chat', tier: 'small', sourceIds: ['together-pricing-2026-12-18'], note: 'Small-model evaluations are proxies; validate on actual workload.' },
      ],
      pricingNotes: [
        'No caching documented — cache disabled.',
        'Batch: 24-hour support unverified — disabled.',
      ],
      optimizationSupport: 'supported',
    },
  ],
};
