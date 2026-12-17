"use client";

import { useMemo } from "react";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { resolveLoggedInRoleId } from "@calendar/lib/employeeHeirachy";
import { invitePeople } from "@calendar/lib/calendar/meetingPlan";

/* id -> the invited person ({ id, name, initials, meta, hq }), from the same
   people the invite list is built from. Shared by the meeting page and the
   Field card's tickets to book. */
export default function useMeetingLookup() {
  const { users = [], allEmployeeOptions: employeeOptions = [], elbritRoleEdges = [] } = useCalendar();
  return useMemo(() => {
    const { me, team, others } = invitePeople({
      users,
      edges: elbritRoleEdges,
      roleId: resolveLoggedInRoleId(users),
      meId: LOGGED_IN_USER.id,
      employeeOptions,
    });
    const byId = new Map([me, ...team, ...others].filter(Boolean).map((p) => [p.id, p]));
    return (id) => byId.get(String(id)) ?? null;
  }, [users, elbritRoleEdges, employeeOptions]);
}
