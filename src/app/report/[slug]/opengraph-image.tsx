import { ImageResponse } from 'next/og';
import { apiResponse } from '@/lib/api/responses';
import { formatReportUsd } from '@/lib/reports/format';
import { REPORT_PREVIEW_ALT } from '@/lib/reports/links';
import { getPublicReport } from '@/lib/reports/service';

export const alt = REPORT_PREVIEW_ALT;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function ReportImage({ params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await params;
  return apiResponse('preview', async () => {
    const { result } = await getPublicReport(slug);
    const image = new ImageResponse(
      (
        <div style={{
          display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
          width: '100%', height: '100%', padding: '62px 76px', backgroundColor: '#101b22', color: '#f1f6f4',
        }}>
          <div style={{ display: 'flex', color: '#7fdec4', fontSize: 32, fontWeight: 700 }}>TrackToken</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 34, color: '#c0ceca' }}>Estimated monthly LLM savings</div>
            <div style={{ display: 'flex', fontSize: 112, fontWeight: 700 }}>
              {formatReportUsd(result.monthlySavingsUsd, true)}
            </div>
          </div>
          <div style={{ display: 'flex', borderTop: '1px solid #40534f', paddingTop: 26, fontSize: 34 }}>
            {`${formatReportUsd(result.annualSavingsUsd, true)} estimated annual savings`}
          </div>
        </div>
      ),
      size,
    );

    return new Response(await image.arrayBuffer(), { headers: { 'Content-Type': contentType } });
  });
}
