/* /support — was the Plasmic page "Support" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { SectionPage } from '../features/section-page';
import { SupportReport } from '../features/support-report';
import sty from './Support.module.css';

export default function SupportScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const now = new Date();
  const period = `${now.toLocaleString('en-US', { month: 'short', year: 'numeric' })}·Day ${now.getDate()} of ${new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()}`;
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__h4CN}`}>
          <SectionPage
            className={sty.sectionPage}
            contentPadding={false}
            onBack={() => router.push('/')}
            period={period}
            showBack
            stat1Label=""
            stat1Tone="default"
            stat1Value=""
            stat2Label=""
            stat2Tone="red"
            stat2Value=""
            sticky
            stickyTop={0}
            title="Support"
          >
            <div className={`all ${sty.freeBox___5RR00}`}>
              <SupportReport className={sty.supportReport} token={getToken()} url={ERP_GRAPHQL_URL} />
            </div>
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
