/* /secondary — was the Plasmic page "Secondary" (v100.0.1).

   SmartDataProvider (report "Test-Sec") publishes the report as ctx.data; the
   Cards tab turns its rows into one total card + one card per team, the Table
   tab is the SmartDataTable. The view switcher in the toolbar picks the tab.
   Studio's hidden "Lakhs / Cards" switches are left out (display:none). */

import { useState } from 'react';
import { useRouter } from 'next/router';
import jmespathPlus from '@metrichor/jmespath-plus';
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
import { monthPeriod, openTeamDrawers, secondaryTotals, secondaryTrend } from './reportCards';
import sty from './Secondary.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-bars' },
];

const TEAM_CARDS = `
[*].{
  Team: label,
  data: {
    Team: label,
    sales:   { quantity: sales_qty || total_sales_qty,     value: sales_value || total_sales_value },
    closing: { quantity: closing_qty || total_closing_qty, value: closing_balance || total_closing_balance },
    target_value: target_value || total_target_value,
    inc_primary: inc_primary || total_inc_primary,
    target_pct: target_pct || total_target_pct,
    secondary_target_pct: secondary_target_pct || total_secondary_target_pct,
    last_month_sales_value: last_month_sales_value || total_last_month_sales_value
  },
  HQ: (_children || \`[]\`)[*].{
    HQ: label,
    sales:   { quantity: sales_qty || total_sales_qty,     value: sales_value || total_sales_value },
    closing: { quantity: closing_qty || total_closing_qty, value: closing_balance || total_closing_balance },
    target_value: target_value || total_target_value,
    inc_primary: inc_primary || total_inc_primary,
    target_pct: target_pct || total_target_pct,
    secondary_target_pct: secondary_target_pct || total_secondary_target_pct,
    last_month_sales_value: last_month_sales_value || total_last_month_sales_value
  }
} | reverse(@)
`;

function lastMonthFilters() {
  const now = new Date();
  return {
    from_date: new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString('en-CA'),
    to_date: new Date(now.getFullYear(), now.getMonth(), 0).toLocaleDateString('en-CA'),
  };
}

function SecondaryContent({ view }) {
  const ctx = useDataCtx();
  const main = ctx?.data?.views?.main;
  const rows = main?.data?.rows || [];
  let teams = [];
  try {
    teams = rows.length ? jmespathPlus.search(rows, TEAM_CARDS) || [] : [];
  } catch (e) {
    console.error('Secondary team cards:', e);
  }
  const openDrawers = (dept, hq) => openTeamDrawers(main, dept, hq);

  return (
    <div className={`all ${sty.freeBox__jKvHz}`}>
      {/* Studio showed "report it" only when the report failed to load. */}
      {main?.data?.loading == false && main?.data?.status == 'error' && (
      <LoginHelpForm
        className={sty.helpReportForm}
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
        className={sty.secondaryContent}
        activeKey={String(view === 'cards')}
        tabBarBackground="#FFF"
        sticky={false}
        items={[
          {
            key: 'true',
            className: sty.secondaryCard,
            label: <div className={`all __wab_text ${sty.text__dGzip}`}>First Item</div>,
            children: (
              <div className={`all ${sty.freeBox___54Azj}`}>
                <div className={`all ${sty.totalSummary}`}>
                  <SummaryCard
                    className={sty.summaryCard__igtKb}
                    accentColor="#3b82f6"
                    autoColor
                    currency="₹"
                    data={secondaryTotals(rows)}
                    gap={10}
                    stickyKpis={false}
                    total
                    trend={secondaryTrend(main?.meta?.meta_period_data?.data)}
                    trendType="stacked"
                    variant="secondary"
                  />
                </div>
                {teams.map((team, i) => (
                  <SummaryCard
                    key={i}
                    className={sty.summaryCard__xaEb2}
                    accentColor="#3b82f6"
                    autoColor
                    currency="₹"
                    data={team}
                    gap={10}
                    hq={team.HQ}
                    onHqClick={(level, dept, hq) => openDrawers(dept, hq)}
                    onToggle={(open, level, dept, hq) => openDrawers(dept, hq)}
                    stickyKpis={false}
                    total={false}
                    trendType="wave"
                    variant="secondary"
                  />
                ))}
              </div>
            ),
          },
          {
            key: 'false',
            className: sty.secondaryTable,
            label: <div className={`all __wab_text ${sty.text__r4Um3}`}>Second Item</div>,
            children: (
              <div className={`all ${sty.freeBox__evOaj}`}>
                <SmartDataTable
                  className={sty.elbritSmartDataTable}
                  loadingMessage="Fetching Department + HQ..."
                  view="Department + HQ"
                  viewId="main"
                />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

export default function SecondaryScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [view, setView] = useState();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__xfVxY}`}>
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
            title="Secondary"
          >
            <div className={`all ${sty.freeBox__xjmR5}`}>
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
                <SecondaryContent view={view} />
              </SmartDataProvider>
            </div>
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
