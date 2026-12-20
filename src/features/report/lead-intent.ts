import Decimal from 'decimal.js';
import type { z } from 'zod';
import type { LeadIntent } from '@/lib/validation/contracts';

export type ReportLeadIntent = z.infer<typeof LeadIntent>;

export function primaryLeadIntent(technicalMonthlySavingsUsd: string): ReportLeadIntent {
  const savings = new Decimal(technicalMonthlySavingsUsd);
  if (savings.gt(1000)) return 'request_call';
  if (savings.lt(50)) return 'price_alert';
  return 'save_report';
}
