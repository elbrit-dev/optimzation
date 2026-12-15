/* /primary — was the Plasmic page "Primary" (v100.0.1).

   Cards view (14 Dec 2026): PrimaryRail -- the side-bar layout (teams → HQs →
   customers → bills), reading the Sales report itself, level by level, and
   starting where the person's own data starts.
   Table view (14 Dec 2026): PrimaryTable -- the old three SmartDataTables
   ("UAT v2"), working as before, in a modern skin.
   The month lives here: its picker sits in the page header for both views. */

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { SectionPage } from '../features/section-page';
import { PeriodBar, PrimaryRail, thisMonth } from '../features/primary-rail';
import { periodLabel } from '../features/primary-rail/format';
import { PrimaryTable } from '../features/primary-table';
import LoginHelpForm from '../LoginHelpForm';
import { ViewSwitcher } from '../../share/src/components/ViewSwitcher';
import { useIsMobile } from '../../lib/useIsMobile';
import sty from './Primary.module.css';

const VIEWS = [
  { id: 'cards', label: 'Cards', icon: 'pi pi-th-large' },
  { id: 'table', label: 'Table', icon: 'pi pi-bars' },
];

const HELP = (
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
);

export default function PrimaryScreen() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [view, setView] = useState('cards');
  // The month lives here so its picker can sit in the page header.
  const [range, setRange] = useState(thisMonth);
  const period = useMemo(() => periodLabel(range[0], range[1]), [range]);
  const [loadError, setLoadError] = useState(false);
  const onLoadError = useCallback(() => setLoadError(true), []);
  const switcher = (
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
  );
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} main={isMobile}>
        <div className={`all ${sty.freeBox__xetjR}`}>
          <SectionPage
            className={sty.sectionPage}
            contentPadding={false}
            onBack={() => router.push('/')}
            period={period}
            actions={<PeriodBar range={range} onRange={setRange} extra={switcher} />}
            showBack
            compactOnScroll
            sticky
            stickyTop={0}
            title="Primary"
          >
            {loadError && HELP}
            {view === 'cards'
              ? <PrimaryRail range={range} onRange={setRange} onError={onLoadError} />
              : <PrimaryTable range={range} onError={onLoadError} />}
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
