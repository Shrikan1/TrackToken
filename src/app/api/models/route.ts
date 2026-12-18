import { NextResponse } from 'next/server';
import { getCatalog } from '@/lib/catalog/index';

export function GET(): NextResponse {
  try {
    const catalog = getCatalog();
    return NextResponse.json({ data: catalog }, { status: 200 });
  } catch (err) {
    console.error('[GET /api/models] Catalog unavailable:', err);
    return NextResponse.json(
      { error: { code: 'CATALOG_UNAVAILABLE', message: 'Model catalog is temporarily unavailable.' } },
      { status: 503 },
    );
  }
}
