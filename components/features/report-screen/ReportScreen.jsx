/* ReportScreen -- the frame of a report page (15 Dec 2026, from Primary).

   App shell + section header (back, title, the period line) with the month
   picker and the view switch in the header; the chosen view below it. The
   month lives here, so every view reads the same one. A view that fails to
   load calls onError and the help form shows above it.

   <ReportScreen
     title="Primary"
     views={[{ id: 'cards', label: 'Cards', icon: 'pi pi-th-large', render: ({ range, onError }) => … }]}
     help={<LoginHelpForm … />}
   />

   A page without dates: month={false} (no picker; views get range null) and
   give its own `period` line if it has one. */

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import AppShell from '../../shell/AppShell';
import PageRoot from '../../shell/PageRoot';
import { SectionPage } from '../section-page';
import FyMonthPicker from '../../../share/src/components/FyMonthPicker';
import { ViewSwitcher } from '../../../share/src/components/ViewSwitcher';
import { useIsMobile } from '../../../lib/useIsMobile';
import { iso, periodLabel, thisMonth } from './period';
import sty from './ReportScreen.module.css';

/* The month picker (and anything beside it) for a page header. */
export function PeriodBar({ range, onRange, extra = null, oneRow = false }) {
  return (
    <div className={`${sty.headBar}${oneRow ? ` ${sty.oneRow}` : ''}`}>
      <div className={sty.headPicker}>
        <FyMonthPicker value={range} onChange={([a, b]) => onRange([iso(a), iso(b)])} />
      </div>
      {extra}
    </div>
  );
}

export default function ReportScreen({ title, views, defaultView, help = null, onBack, initialRange = thisMonth, month = true, period: periodText = '', compactOnScroll = false }) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [view, setView] = useState(defaultView || views[0].id);
  const [range, setRange] = useState(initialRange);
  /* On a phone the title, month and view switch share one row (the user, 15 Dec
     2026) and the month is said once, in the picker: no period line. */
  const period = useMemo(() => (month ? (isMobile ? '' : periodLabel(range[0], range[1])) : periodText), [month, range, periodText, isMobile]);
  const [loadError, setLoadError] = useState(false);
  const onError = useCallback(() => setLoadError(true), []);
  const current = views.find((v) => v.id === view) || views[0];
  const switcher = views.length > 1 && (
    <div className={`all ${sty.switchBox}`}>
      <ViewSwitcher
        className="h-9 sm:h-8"
        defaultValue={views[0].id}
        height=""
        value={view}
        onChange={setView}
        views={views.map(({ id, label, icon }) => ({ id, label, icon }))}
      />
    </div>
  );
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.shell} main={isMobile}>
        <div className={`all ${sty.body}`}>
          <SectionPage
            className={sty.sectionPage}
            contentPadding={false}
            onBack={onBack || (() => router.push('/'))}
            period={period}
            actions={month ? <PeriodBar range={range} onRange={setRange} extra={switcher} oneRow={isMobile} /> : (switcher || null)}
            showBack
            compactOnScroll={compactOnScroll}
            oneRow
            sticky
            stickyTop={0}
            title={title}
          >
            {loadError && help && <div className={sty.help}>{help}</div>}
            {current.render({ range: month ? range : null, onError })}
          </SectionPage>
        </div>
      </AppShell>
    </PageRoot>
  );
}
