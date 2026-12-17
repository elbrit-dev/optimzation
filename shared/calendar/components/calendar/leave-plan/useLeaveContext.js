import { useEffect, useMemo, useState } from "react";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import {
  fetchEmployeeHolidays,
  fetchEmployeeLeaveBalance,
  fetchProbationLeaveContext,
} from "@calendar/components/calendar/module/leave/services/leave.service";
import { useBackdateWindows } from "@calendar/lib/calendar/backdate";
import {
  resolveLoggedInRoleId,
  resolveSuperiorShareUserIds,
  resolveSuperiorShareUserIdsUpTo,
} from "@calendar/lib/employeeHeirachy";
import { isHeadOfficeRole } from "@calendar/lib/calendar/leavePlan";

const NOT_ON_PROBATION = { onProbation: false, joiningDate: null, approved: [] };

/* What the Leave sheet reads before it can offer anything: the user's
   balance, probation and holidays (as the event form reads them), the backdate
   windows, and who the leave is shared with. */
export function useLeaveContext(open, users, roleEdges) {
  const [state, setState] = useState({ loading: true, balance: null, probation: NOT_ON_PROBATION, holidays: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const backdateVersion = useBackdateWindows(open);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, failed: false }));
    Promise.all([
      fetchEmployeeLeaveBalance(LOGGED_IN_USER.id).catch((err) => {
        console.error("Leave balance error", err);
        return null;
      }),
      // Unreadable = not on probation: the normal leave types.
      fetchProbationLeaveContext(LOGGED_IN_USER.id).catch(() => NOT_ON_PROBATION),
      // Without the list only Sundays are skipped, which can only ask for a
      // certificate more often, never less.
      fetchEmployeeHolidays(LOGGED_IN_USER.id).catch(() => null),
    ]).then(([balance, probation, holidays]) => {
      if (!alive) return;
      setState({ loading: false, balance: balance ?? {}, probation: probation ?? NOT_ON_PROBATION, holidays, failed: !balance });
    });
    return () => {
      alive = false;
    };
  }, [open, attempt]);

  const roleId = useMemo(() => resolveLoggedInRoleId(users) ?? LOGGED_IN_USER.roleId ?? null, [users]);

  // Shared up the chain as far as the SM; with the team list incomplete, with
  // the leave approver alone (the event form's rule).
  const shareWith = useMemo(() => {
    const notMe = (id) => id !== LOGGED_IN_USER.email;
    const approver = String(LOGGED_IN_USER.leave_approver || "").trim();
    const upToSm = roleId ? resolveSuperiorShareUserIdsUpTo(roleEdges, users, roleId).filter(notMe) : [];
    if (upToSm.length) return upToSm;
    if (!approver) return [];
    const superiors = roleId ? resolveSuperiorShareUserIds(roleEdges, users, roleId).filter(notMe) : [];
    if (superiors.length) return superiors.filter((id) => id === approver);
    const lower = approver.toLowerCase();
    if (lower === String(LOGGED_IN_USER.email || "").toLowerCase()) return [];
    const inTeam = users.some((u) => String(u.email || "").toLowerCase() === lower);
    return inTeam ? [] : [approver];
  }, [roleEdges, users, roleId]);

  return { ...state, retry: () => setAttempt((n) => n + 1), backdateVersion, shareWith, headOffice: isHeadOfficeRole(roleId) };
}
