/* /primary — was the Plasmic page "Primary" (v100.0.1).

   SmartDataProvider (report "UAT v2", this month) publishes ctx.data. Cards
   tab: Total + Today (Today only while the picked range is this month) + one
   card per team; Table tab: the three report tables. Left out because Studio
   had them display:none: the Lakhs/Cards switches, the two MolSalesCards, the
   OrgSalesCardMix loop (over an empty list) and a second help form (it had an
   ERP token typed into Studio). */

import { useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import StudioTabs from '../shell/StudioTabs';
import { SectionPage } from '../features/section-page';
import { SummaryCard } from '../features/summary-card';
import LoginHelpForm from '../LoginHelpForm';
import { SmartDataProvider } from '../../share/src/components/SmartDataTable/SmartDataProvider';
import { SmartDataTable } from '../../share/src/components/SmartDataTable/SmartDataTable';
import { ViewSwitcher } from '../../share/src/components/ViewSwitcher';
import { useDataCtx } from '../../share/src/lib/dataCtx';
import { getToken } from '../../lib/erp/client';
import { useIsMobile } from '../../lib/useIsMobile';
import { monthPeriod, primaryDrawers, primarySummary, primaryTeams, primaryTrend } from './reportCards';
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

function rangeIsThisMonth(main) {
  const range = main?.state?.controls?.dateRange;
  if (!main?.state?.controls) return true; // Studio's expression fell back to "show"
  const month = new Date().toISOString().slice(0, 7);
  return range?.start?.slice(0, 7) === month && range?.end?.slice(0, 7) === month;
}

function PrimaryContent({ view }) {
  const isMobile = useIsMobile();
  const ctx = useDataCtx();
  const main = ctx?.data?.views?.main;
  const data = main?.data;
  const showHelp = !data || (data.loading == false && data.status == 'error');

  return (
    <div className={`all ${sty.freeBox__m6VWm}`}>
      {showHelp && (
        <LoginHelpForm
          className={sty.helpReportForm__olMlQ}
          accentColor="#2563eb"
          assignee=""
          authToken=""
          captureConsole
          designationsEndpoint="/api/hr/designations"
          erpTarget=""
          erpUrl=""
          project=""
          reassurance=""
          showNoteField
          submitEndpoint="/api/hr/login-help"
          submitLabel=""
          subtitle=""
          ticketStatusEndpoint="/api/hr/ticket-status"
          title=""
          triggerLabel=""
          variant="in-app"
        />
      )}
      <StudioTabs
        className={sty.primaryBody}
        activeKey={String(view === 'cards')}
        animateTabBar={false}
        centered={isMobile ? true : undefined}
        tabPosition="bottom"
        tabBarBackground="#FFF"
        sticky={false}
        items={[
          {
            key: 'true',
            className: sty.primaryCards,
            label: <div className={`all __wab_text ${sty.text__yXa2T}`}>First Item</div>,
            children: (
              <div className={`all ${sty.freeBox__jaXEn}`}>
                <SummaryCard
                  className={sty.summaryCard__vXmVz}
                  accentColor="#3b82f6"
                  autoColor
                  currency="₹"
                  data={data ? primarySummary(data.totals, 'Total Summary') : undefined}
                  gap={10}
                  stickyKpis
                  total
                  trend={primaryTrend(main?.meta?.meta_period_data?.data)}
                  trendType="stacked"
                  variant="primary"
                />
                {rangeIsThisMonth(main) && (
                  <SummaryCard
                    className={sty.summaryCard__b5Izo}
                    accentColor="#3b82f6"
                    autoColor
                    currency="₹"
                    data={data ? primarySummary(data.todayTotals || [], 'Today Summary') : undefined}
                    gap={10}
                    stickyKpis={false}
                    total
                    trendType="wave"
                    variant="primary"
                  />
                )}
                <div className={`all ${sty.freeBox__koNho}`}>
                  {primaryTeams(data?.rows).map((team, i) => (
                    <SummaryCard
                      key={i}
                      className={sty.summaryCard__fKtmO}
                      accentColor="#3b82f6"
                      autoColor
                      currency="₹"
                      data={team}
                      gap={15}
                      hq={team.HQ}
                      onOffersClick={(level, department, hq) => primaryDrawers.offers(main, department, hq)}
                      onReturnsClick={(level, department, hq) => primaryDrawers.returns(main, department, hq)}
                      onSalesClick={(level, department, hq) => primaryDrawers.sales(main, department, hq)}
                      stickyKpis={false}
                      total={false}
                      trendType="wave"
                      variant="primary"
                    />
                  ))}
                </div>
              </div>
            ),
          },
          {
            key: 'false',
            className: sty.primaryTable,
            label: <div className={`all __wab_text ${sty.text__ejdDk}`}>Second Item</div>,
            children: (
              <div className={`all ${sty.freeBox__uXLs}`}>
                <SmartDataTable className={sty.elbritSmartDataTable__i1RgT} loadingMessage="Fetching Department + HQ..." view="Department + HQ" viewId="main" />
                <SmartDataTable className={sty.elbritSmartDataTable__dod4A} loadingMessage="Fetching Customer + Invoice..." view="Customer + Invoice" viewId="main2" />
                <SmartDataTable className={sty.elbritSmartDataTable___4Ru2Q} loadingMessage="Fetching invoice + Item..." view="invoice + Item" viewId="main3" />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

export default function PrimaryScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [view, setView] = useState('');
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
            stat1Label=""
            stat1Tone="default"
            stat1Value=""
            stat2Label=""
            stat2Tone="red"
            stat2Value=""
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
                <PrimaryContent view={view} />
              </SmartDataProvider>
            </div>
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
