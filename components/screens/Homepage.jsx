/* / — was the Plasmic page "Homepage" (v100.0.1). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import RingNav from '../../share/src/app/ring-nav/components/RingNav';
import { HomeOverview } from '../features/home-overview';
import { useOwnStockists } from '../features/own-stockists';
import { RxWidget } from '../features/rx-orbit';
import { SurveyUpdates } from '../../share/src/app/survey/components/MySurveys';
import { createSurveyApi } from '../../share/src/app/survey/api';
import { useMemo } from 'react';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import { useLayoutData } from '../../lib/session/useSession';
import sty from './Homepage.module.css';

const REVIEW_DEPARTMENTS = ['IT - ELPL', 'MIS - ELPL', 'Marketing - ELPL'];
const REVIEW_DESIGNATIONS = ['general manager', 'chief executive officer', 'sales manager', 'regional business manager'];

function canSeeReview(me) {
  const department = String(me?.department__name ?? '').trim();
  const designation = String(me?.designation__name ?? '').trim().toLowerCase();
  return REVIEW_DEPARTMENTS.includes(department) || REVIEW_DESIGNATIONS.some((d) => designation.includes(d));
}

function Home() {
  const router = useRouter();
  const me = useLayoutData();
  // A BE sees their whole HQ's secondary; their own stockists are tagged.
  const isMineStockist = useOwnStockists();
  /* 11 Dec 2026 · Survey updates (artifact first): issues, what changed, the open surveys — under the strip */
  const token = getToken();
  const surveyApi = useMemo(() => (token ? createSurveyApi({ source: 'erp', gqlEnvironment: 'ERP', gqlToken: token }) : null), [token]);
  return (
    <>
      <RingNav
        className={sty.elbritRingNav}
        ariaLabel="Shortcuts"
        gqlEnvironment="ERP"
        gqlToken={getToken()}
        inset
        stickyBar={false}
        surveyHref="/survey"
        surveys
      />
      <div className={`all ${sty.freeBox}`}>
        <HomeOverview
          className={sty.homeOverview}
          claimsPath="/claims"
          widgets={token ? ({ pad, desk }) => [
            surveyApi ? <SurveyUpdates key="survey" api={surveyApi} variant="widget" pad={pad} desk={desk} /> : null,
            /* 19 Dec 2026 · RxOrbit: the team's doctor capture, RBM and above (nothing for anyone else) */
            <RxWidget key="rx" token={token} pad={pad} />,
          ] : null}
          isMineStockist={isMineStockist}
          onOpenClaims={() => router.push('/claims')}
          onOpenPrimary={() => router.push('/primary')}
          onOpenSecondary={() => router.push('/secondary')}
          onOpenSupport={() => router.push('/support')}
          onOpenVisit={() => router.push('/visit')}
          primaryPath="/primary"
          reviewPath="/review-report"
          sampleData
          secondaryPath="/secondary"
          showClaims
          showReview={canSeeReview(me)}
          supportPath="/support"
          token={getToken()}
          url={ERP_GRAPHQL_URL}
          userName={me.employee_name}
          viewport="auto"
          visitPath="/visit"
        />
      </div>
    </>
  );
}

export default function HomepageScreen() {
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.mainLayout}>
        <Home />
      </AppShell>
    </PageRoot>
  );
}
