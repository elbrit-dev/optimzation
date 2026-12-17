/* The planner's own "Doctor Visit plan" form, opened on the doctor page from
   the + button (the user, 2026-12-12: "it should call the plan new visit
   drawer").

   The form (AddEditEventDialog in shared/calendar) only works inside the
   planner's AuthProvider and CalendarProvider, so this mounts both, exactly
   as /planner does (components/screens/Planner.jsx), and opens the form at
   once on the Doctor Visit plan type. Everything -- the rules, the HQ and
   doctor pickers, the save and the sharing -- is the planner's, unchanged.

   It is loaded only when Plan visit is tapped (next/dynamic in DoctorList),
   and unmounted again when the form closes. shared/calendar itself is not
   edited: `npm run copy-shared` would overwrite it. */

import { Suspense, useEffect, useRef } from "react";
import { Toaster } from "sonner";
import { AuthProvider } from "@calendar/components/auth/auth-context";
import { CalendarProvider } from "@calendar/components/calendar/contexts/calendar-context";
import { AddEditEventDialog } from "@calendar/components/calendar/dialogs/add-edit-event-dialog";
import { TAG_IDS } from "@calendar/components/calendar/constants";

const PLANNER_TYPES = ["HQ Tour Plan", "Doctor Visit plan", "Leave", "Other"];

/** The planner's `me`, built from the session the same way /planner does. */
function plannerMe(me) {
  if (!me || typeof me !== "object") return undefined;
  return {
    id: me.employee,
    name: me.employee_name,
    email: me.company_email,
    role: me.designation__name,
    status: me.status,
    roleId: me.custom_role_profile__name,
    leave_approver: me.leave_approver__name,
    escalation_approver: me.custom_escalation_approver__name,
  };
}

/** The planner wants the bare token ("abc:def"), as /planner passes it. */
function bareToken(token) {
  const t = String(token ?? "").trim();
  return t.includes(" ") ? t.split(" ").pop() : t;
}

/**
 * Opens the form by pressing its (hidden) trigger once the planner is ready,
 * and calls `onClose` when the form has been open and is closed again.
 */
function OpenOnMount({ onClose }) {
  const btn = useRef(null);
  useEffect(() => {
    const el = btn.current;
    if (!el) return undefined;
    let wasOpen = false;
    const isOpen = () =>
      el.getAttribute("aria-expanded") === "true" || el.hasAttribute("data-popup-open");
    const watch = new MutationObserver(() => {
      if (isOpen()) wasOpen = true;
      else if (wasOpen) onClose?.();
    });
    watch.observe(el, { attributes: true });
    // One frame later, so the form's own state is in place before it opens.
    const id = requestAnimationFrame(() => el.click());
    // The form may refuse to open (for example, you are on leave today; it says
    // so in a toast). Then let go, so the next tap can try again.
    const giveUp = setTimeout(() => {
      if (!wasOpen && !isOpen()) onClose?.();
    }, 2500);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(giveUp);
      watch.disconnect();
    };
  }, [onClose]);
  return (
    <AddEditEventDialog defaultTag={TAG_IDS.DOCTOR_VISIT_PLAN} startDate={new Date()}>
      <button
        ref={btn}
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        style={{ position: "fixed", width: 1, height: 1, opacity: 0, pointerEvents: "none", left: -9999, top: 0 }}
      />
    </AddEditEventDialog>
  );
}

export default function DoctorPlannerVisit({ erpUrl, authToken, me, onClose }) {
  return (
    <AuthProvider erpUrl={erpUrl} authToken={bareToken(authToken)} me={plannerMe(me)} homeUrl="/">
      <Toaster richColors position="top-right" />
      <Suspense fallback={null}>
        <CalendarProvider
          view="month"
          enableGoogleCalendarSync={false}
          // The same types as /planner, so the form sees the same HQ Tour Plans and
          // leaves when it checks the day; it opens on Doctor Visit plan.
          eventTypes={PLANNER_TYPES}
          eventTypesMode="enabled"
        >
          <OpenOnMount onClose={onClose} />
        </CalendarProvider>
      </Suspense>
    </AuthProvider>
  );
}
