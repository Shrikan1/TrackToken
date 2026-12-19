import 'server-only';

import { z } from 'zod';
import { ApiError } from '../api/responses';
import type { PricingCatalog } from '../validation/contracts';
import { extractionJsonSchema, intakeSystemInstruction } from './prompts';

export const INTAKE_MODEL = 'gemini-3.5-flash-lite';
const MAX_INPUT_TOKENS = 1_048_576;
const MAX_OUTPUT_TOKENS = 4_096;
const INPUT_NANODOLLARS_PER_TOKEN = 300;
const OUTPUT_NANODOLLARS_PER_TOKEN = 2_500;
const MAX_PROVIDER_REQUEST_BYTES = 48 * 1024;
const PROVIDER_TIMEOUT_MS = 10_000;
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

function tokenCost(input: number, output: number): number {
  return input * INPUT_NANODOLLARS_PER_TOKEN + output * OUTPUT_NANODOLLARS_PER_TOKEN;
}

// Reserve the model's whole input window, including schema and service framing.
export const MAX_INTAKE_COST = tokenCost(MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS);

const TokenCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const ProviderUsage = z.object({
  total_input_tokens: TokenCount.positive(),
  total_output_tokens: TokenCount,
  total_thought_tokens: TokenCount.optional().default(0),
  total_tool_use_tokens: TokenCount.optional().default(0),
  total_cached_tokens: TokenCount.optional().default(0),
  total_tokens: TokenCount,
  grounding_tool_count: z.array(z.unknown()).optional().default([]),
});
const Interaction = z.object({
  model: z.string(),
  status: z.string(),
  service_tier: z.string().optional(),
  usage: z.unknown(),
  steps: z.unknown(),
});
const Steps = z.array(z.discriminatedUnion('type', [
  z.object({ type: z.literal('thought') }),
  z.object({ type: z.literal('model_output'), content: z.array(z.object({
    type: z.literal('text'),
    text: z.string().max(32_768),
  })).min(1).max(32) }),
])).max(32);

type IntakeCompletion = { draftJson: string | null; usage: number | 'unknown' | 'unpriced' };

function readCompletion(payload: unknown): IntakeCompletion {
  const response = Interaction.safeParse(payload);
  if (!response.success) return { draftJson: null, usage: 'unknown' };
  const { model, status, service_tier: tier, usage, steps } = response.data;
  if (model !== INTAKE_MODEL || (tier !== undefined && tier !== 'standard')) {
    return { draftJson: null, usage: 'unpriced' };
  }

  const measured = ProviderUsage.safeParse(usage);
  if (!measured.success || (status !== 'completed' && status !== 'incomplete')) {
    return { draftJson: null, usage: 'unknown' };
  }
  const counts = measured.data;
  const input = counts.total_input_tokens;
  const output = counts.total_output_tokens + counts.total_thought_tokens;
  if (input > MAX_INPUT_TOKENS || output > MAX_OUTPUT_TOKENS || counts.total_tool_use_tokens ||
      counts.grounding_tool_count.length) {
    return { draftJson: null, usage: 'unpriced' };
  }
  if (counts.total_tokens !== input + output || counts.total_cached_tokens > input) {
    return { draftJson: null, usage: 'unknown' };
  }

  const parsedSteps = Steps.safeParse(steps);
  const outputs = parsedSteps.data?.filter(step => step.type === 'model_output');
  if (outputs?.some(step => step.content.some(part => part.text)) && counts.total_output_tokens === 0) {
    return { draftJson: null, usage: 'unknown' };
  }
  const draftJson = status === 'completed' && outputs?.length === 1
    ? outputs[0].content.map(part => part.text).join('')
    : null;
  return { draftJson, usage: tokenCost(input, output) };
}

export function prepareIntakeCall(description: string, catalog: PricingCatalog): () => Promise<IntakeCompletion> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.AI_INTAKE_MODEL?.trim() || INTAKE_MODEL;
  if (!key || model !== INTAKE_MODEL) throw new ApiError('INTAKE_UNAVAILABLE');

  const body = JSON.stringify({
    model,
    system_instruction: intakeSystemInstruction(catalog),
    input: description,
    store: false,
    background: false,
    stream: false,
    service_tier: 'standard',
    cache_control: 'off',
    generation_config: {
      max_output_tokens: MAX_OUTPUT_TOKENS,
      thinking_level: 'minimal',
      thinking_summaries: 'none',
      tool_choice: 'none',
    },
    response_format: { type: 'text', mime_type: 'application/json', schema: extractionJsonSchema },
  });
  if (Buffer.byteLength(body) > MAX_PROVIDER_REQUEST_BYTES) throw new ApiError('INTAKE_UNAVAILABLE');

  return async () => {
    const signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
    try {
      const response = await fetch(INTERACTIONS_URL, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Api-Revision': '2026-05-20', 'Content-Type': 'application/json' },
        body,
        cache: 'no-store',
        redirect: 'error',
        signal,
      });
      if (!response.ok) throw new Error('Intake provider request failed.');
      return readCompletion(await response.json());
    } catch {
      throw new ApiError(signal.aborted ? 'INTAKE_TIMEOUT' : 'INTAKE_UNAVAILABLE');
    }
  };
}
