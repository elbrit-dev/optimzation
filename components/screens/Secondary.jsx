/* /secondary — was the Plasmic page "Secondary" (v100.0.1).

   16 Dec 2026: Primary's frame and side-bar layout. The title flips between
   Primary and Secondary; it opens on last month (secondary is entered after
   the month ends).
   Cards view: SecondaryRail (Team › HQ › Customer › Item, SECONDARY report).
   Table view: the SmartDataTable (report "Test-Sec"), on the header's month;
   a BE's own stockists vs their HQ's are tagged in both. */

import { useMemo } from 'react';
import { PageSwitch, ReportScreen, lastMonth } from '../features/report-screen';
import { SecondaryRail } from '../features/secondary-rail';
import LoginHelpForm from '../LoginHelpForm';
import { SmartDataProvider } from '../../share/src/components/SmartDataTable/SmartDataProvider';
import { LabelTagContext, SmartDataTable } from '../../share/src/components/SmartDataTable/SmartDataTable';
import { StockistTag, useOwnStockists } from '../features/own-stockists';
import { getToken } from '../../lib/erp/client';
import sty from './Secondary.module.css';

/* Customer rows in the table and its drawers say Mine / HQ for a BE.
   Inside AppShell: the session (the viewer's seat) is provided there. */
function MineTags({ children }) {
  const isMine = useOwnStockists();
  const labelTag = useMemo(
    () => (isMine ? (level, text) => (level === 'Customer' && text ? <StockistTag mine={isMine(text)} /> : null) : null),
    [isMine],
  );
  return <LabelTagContext.Provider value={labelTag}>{children}</LabelTagContext.Provider>;
}

function SecondaryTable({ range }) {
  const overrides = useMemo(
    () => ({ dateLimit: 'currentFY', api: { token: getToken(), variables: { filters: { from_date: range[0], to_date: range[1] } } } }),
    [range],
  );
  return (
    <MineTags>
      <SmartDataProvider key={range.join('|')} config="Test-Sec" overrides={overrides}>
        <div className={`all ${sty.freeBox__evOaj}`}>
          <SmartDataTable className={sty.elbritSmartDataTable} loadingMessage="Fetching Department + HQ..." view="Department + HQ" viewId="main" />
        </div>
      </SmartDataProvider>
    </MineTags>
  );
}

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large', render: ({ range, onError }) => <SecondaryRail range={range} onError={onError} /> },
  { id: 'table', label: 'Table', icon: 'pi pi-bars', render: ({ range }) => <SecondaryTable range={range} /> },
];

const HELP = (
  <LoginHelpForm
    accentColor="#2563eb"
    captureConsole
    designationsEndpoint="/api/hr/designations"
    showNoteField
    submitEndpoint="/api/hr/login-help"
    ticketStatusEndpoint="/api/hr/ticket-status"
    variant="in-app"
  />
);

export default function SecondaryScreen() {
  return <ReportScreen title={<PageSwitch here="/secondary" />} views={VIEWS} help={HELP} initialRange={lastMonth} compactOnScroll />;
}
