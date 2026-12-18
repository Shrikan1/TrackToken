/**
 * GET /api/models
 *
 * Returns the validated pricing catalog — model IDs, provider info, pricing bands,
 * quality tiers and official sources. The frontend model selector consumes this.
 *
 * Security:
 *  - No request body or query parameters accepted.
 *  - No secrets, database queries or external network calls.
 *  - The catalog is validated at module load; this handler only serializes it.
 *
 * Response shape: { data: PricingCatalog }
 * Error shape:    { error: { code: string; message: string } }
 */

import { NextResponse } from 'next/server';
import { getCatalog } from '@/lib/catalog/index';

export function GET(): NextResponse {
  try {
    const catalog = getCatalog();
    return NextResponse.json({ data: catalog }, { status: 200 });
  } catch (err) {
    // getCatalog() only throws if the catalog fails schema validation at startup.
    // Log server-side; never expose internal error details to the client.
    console.error('[GET /api/models] Catalog unavailable:', err);
    return NextResponse.json(
      { error: { code: 'CATALOG_UNAVAILABLE', message: 'Model catalog is temporarily unavailable.' } },
      { status: 503 },
    );
  }
}
