/* /visit — was the Plasmic page "Visit" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { SectionPage } from '../features/section-page';
import { VisitReport } from '../../share/src/app/visit/components/VisitReport';
import sty from './Visit.module.css';

export default function VisitScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const now = new Date();
  const period = `${now.toLocaleString('en-US', { month: 'short', year: 'numeric' })}·Day ${now.getDate()} of ${new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()}`;
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__j5Vc}`}>
          <VisitReport className={sty.visitReport} gqlEnvironment="ERP" gqlToken={getToken()} />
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
            title="Visit"
          >
            <div className={`all ${sty.freeBox__eWsM}`} />
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
