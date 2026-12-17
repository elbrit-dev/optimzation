"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { AddEditEventDialog } from "@calendar/components/calendar/dialogs/add-edit-event-dialog";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { resolveLoggedInRoleId } from "@calendar/lib/employeeHeirachy";
import { ALL_ID, buildTeam } from "@calendar/lib/calendar/doctorPlan";
import NewVisitButton from "./NewVisitButton";

/* Where Doctor visits is opened from -- the phone's "+" bar and the desktop
   header -- with the same wiring. A BE (no one reports to them) plans their
   own day on MyVisitsSheet; anyone with a team gets the Team plan sheet,
   whose header keeps the one-visit form ("New visit"). Each sheet is its own
   chunk, loaded on the first tap. */

const DoctorPlanSheet = dynamic(() => import("./DoctorPlanSheet"), { ssr: false });
const MyVisitsSheet = dynamic(() => import("./MyVisitsSheet"), { ssr: false });

function Sheet({ onOpenChange, date }) {
  const { users = [], elbritRoleEdges = [] } = useCalendar();
  const ownOnly = useMemo(() => {
    const team = buildTeam(elbritRoleEdges, users, resolveLoggedInRoleId(users));
    const root = team.nodes.get(team.rootId);
    return team.rootId !== ALL_ID && !!root && !root.kids.length;
  }, [users, elbritRoleEdges]);

  if (ownOnly) return <MyVisitsSheet open onOpenChange={onOpenChange} date={date} />;
  return (
    <DoctorPlanSheet
      open
      onOpenChange={onOpenChange}
      date={date}
      newVisit={
        <AddEditEventDialog startDate={date} defaultTag={TAG_IDS.DOCTOR_VISIT_PLAN}>
          <NewVisitButton />
        </AddEditEventDialog>
      }
    />
  );
}

export default function DoctorPlanHost({ open, onOpenChange, date }) {
  if (!open) return null;
  return <Sheet onOpenChange={onOpenChange} date={date} />;
}
