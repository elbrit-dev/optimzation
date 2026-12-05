/* /review-report — was the Plasmic page "ReviewReport" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { SectionPage } from '../features/section-page';
import { ReviewReport } from '../../share/src/app/review-report/components/ReviewReport';
import sty from './ReviewReport.module.css';

export default function ReviewReportScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__deirg}`}>
          <SectionPage
            className={sty.sectionPage}
            contentPadding={false}
            onBack={() => router.push('/')}
            period={""}
            showBack
            stat1Label=""
            stat1Tone="default"
            stat1Value=""
            stat2Label=""
            stat2Tone="red"
            stat2Value=""
            sticky
            stickyTop={0}
            title="Review Report"
          >
            <div className={`all ${sty.freeBox__rbmid}`}>
              <ReviewReport
                className={sty.monthlyReviewReport}
                gqlEnvironment="ERP"
                gqlToken={getToken()}
                includeDrafts={false}
                showMockSheets={false}
                title="Monthly review"
              />
            </div>
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
