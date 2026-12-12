/* /secondary — was the Plasmic page "Secondary" (v100.0.1).

   SmartDataProvider (report "Test-Sec") publishes the report as ctx.data.
   Cards view (12 Dec 2026): SalesOverview -- summary band, the BE's Mine vs HQ
   strip, team table. Table view: the SmartDataTable. */

import { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { SectionPage } from '../features/section-page';
import { SalesOverview } from '../features/sales-overview';
import LoginHelpForm from '../LoginHelpForm';
import { SmartDataProvider } from '../../share/src/components/SmartDataTable/SmartDataProvider';
import { LabelTagContext, SmartDataTable } from '../../share/src/components/SmartDataTable/SmartDataTable';
import { OwnHqSplit, StockistTag, useOwnStockists } from '../features/own-stockists';
import { ViewSwitcher } from '../../share/src/components/ViewSwitcher';
import { useDataCtx } from '../../share/src/lib/dataCtx';
import { getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { openTeamDrawers } from './reportCards';
import sty from './Secondary.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-bars' },
];

function lastMonthFilters() {
  const now = new Date();
  return {
    from_date: new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString('en-CA'),
    to_date: new Date(now.getFullYear(), now.getMonth(), 0).toLocaleDateString('en-CA'),
  };
}

function SecondaryContent({ view, onSummary }) {
  const isMine = useOwnStockists();
  const ctx = useDataCtx();
  const main = ctx?.data?.views?.main;
  const data = main?.data;
  // the picked period, for the BE's Mine vs HQ strip
  const range = main?.state?.controls?.dateRange;
  const period = range?.start ? { from: range.start, to: range.end || range.start } : { from: lastMonthFilters().from_date, to: lastMonthFilters().to_date };

  return (
    <div className={sty.content}>
      {/* "report it" only when the report failed to load */}
      {data?.loading == false && data?.status == 'error' && (
        <LoginHelpForm
          className={sty.helpReportForm}
          accentColor="#2563eb"
          captureConsole
          designationsEndpoint="/api/hr/designations"
          showNoteField
          submitEndpoint="/api/hr/login-help"
          ticketStatusEndpoint="/api/hr/ticket-status"
          variant="in-app"
        />
      )}
      {view === 'table' ? (
        <div className={`all ${sty.freeBox__evOaj}`}>
          <SmartDataTable className={sty.elbritSmartDataTable} loadingMessage="Fetching Department + HQ..." view="Department + HQ" viewId="main" />
        </div>
      ) : (
        <SalesOverview
          kind="secondary"
          onSummary={onSummary}
          view={main}
          extra={<OwnHqSplit isMine={isMine} fromDate={period.from} toDate={period.to} />}
          onOpen={(department, hq) => openTeamDrawers(main, department, hq)}
        />
      )}
    </div>
  );
}

/* A BE sees every stockist of their HQ and team (ERP permission query,
   12 Dec 2026); Customer rows in the table and its drawers say Mine / HQ.
   Inside AppShell: the session (the viewer's seat) is provided there. */
function MineTags({ children }) {
  const isMine = useOwnStockists();
  const labelTag = useMemo(
    () => (isMine ? (level, text) => (level === 'Customer' && text ? <StockistTag mine={isMine(text)} /> : null) : null),
    [isMine],
  );
  return <LabelTagContext.Provider value={labelTag}>{children}</LabelTagContext.Provider>;
}

export default function SecondaryScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [view, setView] = useState('cards');
  const [summary, setSummary] = useState(null);
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__xfVxY}`}>
          <SectionPage
            className={sty.sectionPage}
            contentPadding={false}
            onBack={() => router.push('/')}
            period={summary?.period || ''}
            showBack
            stats={summary?.stats}
            sticky
            stickyTop={0}
            title="Secondary"
          >
            <div className={`all ${sty.freeBox__xjmR5}`}>
              <MineTags>
              <SmartDataProvider
                config="Test-Sec"
                overrides={{ dateLimit: 'currentFY', api: { token: getToken(), variables: { filters: lastMonthFilters() } } }}
                toolbarExtra={
                  <div className={`all ${sty.freeBox__vwQov}`}>
                    <ViewSwitcher
                      className={`h-9 sm:h-8 ${sty.secondaryViewSwitcher}`}
                      defaultValue="cards"
                      height=""
                      value={view}
                      onChange={setView}
                      views={VIEWS}
                    />
                  </div>
                }
              >
                <SecondaryContent view={view} onSummary={setSummary} />
              </SmartDataProvider>
              </MineTags>
            </div>
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
