type TokenBand = { minInputTokens: number; maxInputTokens: number | null };

export function selectPriceBand<Band extends TokenBand>(
  model: { priceBands: readonly Band[] },
  inputTokens: number,
): Band | null {
  return model.priceBands.find(band =>
    inputTokens >= band.minInputTokens && (band.maxInputTokens === null || inputTokens <= band.maxInputTokens),
  ) ?? null;
}
