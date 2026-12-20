import Decimal from 'decimal.js';
import type { ResultSnapshot } from '@/lib/validation/contracts';

const integerFormat = new Intl.NumberFormat('en-US');

export function snapshotUsd(value: string) {
  const [dollars, fraction = ''] = value.split('.');
  return `$${integerFormat.format(BigInt(dollars))}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
}

export function hasSpend(value: string) {
  return /[1-9]/.test(value);
}

export function percentOf(amount: string, total: string) {
  return hasSpend(total) ? new Decimal(amount).div(total).times(100) : null;
}

export function savingsPercentage(savings: string, baseline: string) {
  const percent = percentOf(savings, baseline);
  if (!percent) return null;
  if (percent.gt(0) && percent.lt('0.01')) return '<0.01%';
  if (percent.lt(100) && percent.gt('99.99')) return '>99.99%';
  return `${percent.toDecimalPlaces(2).toFixed()}%`;
}

export function barWidth(amount: string, total: string) {
  const percent = percentOf(amount, total);
  return `${percent ? Decimal.min(100, percent).toNumber() : 0}%`;
}

export const savingsLevers = [
  { key: 'downgradeUsd', label: 'Model replacement' },
  { key: 'cachingUsd', label: 'Prompt caching' },
  { key: 'batchUsd', label: 'Batching' },
  { key: 'routingUsd', label: 'Routing' },
] as const satisfies readonly { key: keyof ResultSnapshot['levers']; label: string }[];
