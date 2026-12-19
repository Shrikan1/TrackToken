const fullUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 2,
});

export function formatReportUsd(value: string, compact = false): string {
  const amount = Number(value);
  if (compact && amount >= 1e15) return `$${amount.toExponential(2)}`;
  return compact && amount >= 1_000 ? compactUsd.format(amount) : fullUsd.format(amount);
}
