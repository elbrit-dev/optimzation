/* /planner — was the Plasmic page "Planner" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import CalendarPage from '@calendar/components/CalendarPage';
import { useLayoutData } from '../../lib/session/useSession';
import sty from './Planner.module.css';

export default function PlannerScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} chat>
        <div className={`all ${sty.freeBox}`}>
          <PlannerCalendar />
        </div>
      </AppShell>
    </PageRoot>
  );
}

/* Inside AppShell, so it can read the signed-in person ($ctx.layoutData). */
function PlannerCalendar() {
  const me = useLayoutData();
  return (
    <CalendarPage
      className={sty.calendarPage}
      authToken={getToken()?.split(' ')[1]}
      enableGoogleCalendarSync={false}
      erpUrl={ERP_GRAPHQL_URL}
      eventTypes={['HQ Tour Plan', 'Doctor Visit plan', 'Leave', 'Other']}
      eventTypesMode="enabled"
      googleClientId="509894256351-70n154bekl76g0gcfanddh4nvqcqukv1.apps.googleusercontent.com"
      googleRedirectUri="https://erp.elbrit.org?cmd=frappe.integrations.doctype.google_calendar.google_calendar.google_callback"
      homeUrl="/"
      me={{
        id: me.employee,
        name: me.employee_name,
        email: me.company_email,
        role: me.designation__name,
        status: me.status,
        roleId: me.custom_role_profile__name,
        leave_approver: me.leave_approver__name,
        escalation_approver: me.custom_escalation_approver__name,
      }}
    />
  );
}
