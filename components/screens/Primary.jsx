/* /primary — was the Plasmic page "Primary" (v100.0.1).

   SmartDataProvider (report "UAT v2", this month) publishes ctx.data. Cards
   view (12 Dec 2026): SalesOverview -- summary band, Today strip (this month
   only, read against the target still needed per day), team table. Table
   view: the three report tables. */

import { useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { SectionPage } from '../features/section-page';
import { SalesOverview } from '../features/sales-overview';
import LoginHelpForm from '../LoginHelpForm';
import { SmartDataProvider } from '../../share/src/components/SmartDataTable/SmartDataProvider';
import { SmartDataTable } from '../../share/src/components/SmartDataTable/SmartDataTable';
import { ViewSwitcher } from '../../share/src/components/ViewSwitcher';
import { useDataCtx } from '../../share/src/lib/dataCtx';
import { getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { monthPeriod, primaryDrawers } from './reportCards';
import sty from './Primary.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-bars' },
];

function thisMonthFilters() {
  const now = new Date();
  return {
    from_date: new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('en-CA'),
    to_date: new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString('en-CA'),
  };
}

/* Today only while the picked range is this month (LOCAL month: toISOString
   is still last month before 05:30 IST on the 1st). */
function rangeIsThisMonth(main) {
  const range = main?.state?.controls?.dateRange;
  if (!range?.start) return true;
  const d = new Date();
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return range.start.slice(0, 7) === month && (range.end || range.start).slice(0, 7) === month;
}

function PrimaryContent({ view, onSummary }) {
  const ctx = useDataCtx();
  const main = ctx?.data?.views?.main;
  const data = main?.data;
  const showHelp = data && data.loading == false && data.status == 'error';

  return (
    <div className={sty.content}>
      {showHelp && (
        <LoginHelpForm
          className={sty.helpReportForm__olMlQ}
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
        <div className={`all ${sty.freeBox__uXLs}`}>
          <SmartDataTable className={sty.elbritSmartDataTable__i1RgT} loadingMessage="Fetching Department + HQ..." view="Department + HQ" viewId="main" />
          <SmartDataTable className={sty.elbritSmartDataTable__dod4A} loadingMessage="Fetching Customer + Invoice..." view="Customer + Invoice" viewId="main2" />
          <SmartDataTable className={sty.elbritSmartDataTable___4Ru2Q} loadingMessage="Fetching invoice + Item..." view="invoice + Item" viewId="main3" />
        </div>
      ) : (
        <SalesOverview
          kind="primary"
          onSummary={onSummary}
          view={main}
          showToday={rangeIsThisMonth(main)}
          onOpen={(department, hq, section) => (primaryDrawers[section] || primaryDrawers.sales)(main, department, hq)}
        />
      )}
    </div>
  );
}

export default function PrimaryScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [view, setView] = useState('cards');
  const [summary, setSummary] = useState(null);
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__xetjR}`}>
          <SectionPage
            className={sty.sectionPage}
            contentPadding={false}
            onBack={() => router.push('/')}
            period={monthPeriod()}
            showBack
            stats={summary?.stats}
            sticky
            stickyTop={0}
            title="Primary"
          >
            <div className={`all ${sty.freeBox___8AiW2}`}>
              <SmartDataProvider
                config="UAT v2"
                overrides={{ api: { token: getToken(), variables: { filters: thisMonthFilters() } } }}
                toolbarExtra={
                  <div className={`all ${sty.freeBox___2VfDc}`}>
                    <ViewSwitcher
                      className={`h-9 sm:h-8 ${sty.primaryViewSwitcher}`}
                      defaultValue="cards"
                      height=""
                      value={view}
                      onChange={setView}
                      views={VIEWS}
                    />
                  </div>
                }
              >
                <PrimaryContent view={view} onSummary={setSummary} />
              </SmartDataProvider>
            </div>
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
