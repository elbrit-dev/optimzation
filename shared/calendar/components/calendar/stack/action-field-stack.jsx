"use client";

/* Actions & Field above the calendar, after the Elbrit calendar prototype
   (17 Dec 2026): two cards in a stack -- Actions on top, Field tucked under
   it. Each stays where it is (no swiping, no reordering); tapping a card's
   header opens it, tapping again closes it, and only one is open at a time.
   The stack grows by the open card's body, and the calendar below (a flex
   child with rows that share the height) shrinks and expands with it.
   Each tile opens its sheet: Leave, No plan today, Notifications, and a
   meeting's tickets to book; the Field tiles keep their own sheets. */

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { useFieldExpenses } from "@calendar/components/calendar/field/field-context";
import { FieldSheets, useFieldTab } from "@calendar/components/calendar/field/field-ui";
import { actionsTab } from "@calendar/components/calendar/stack/actions-tab";
import { useFeed, useTeamToday, useTripsToBook } from "@calendar/components/calendar/stack/use-today";
import { LeaveSheet } from "@calendar/components/calendar/stack/leave-sheet";
import { NoPlanSheet, useReminded } from "@calendar/components/calendar/stack/noplan-sheet";
import { NotesSheet } from "@calendar/components/calendar/stack/notes-sheet";
import { TripSheet, TripTile } from "@calendar/components/calendar/stack/trip-sheet";

// the meeting page: its own chunk, loaded on the first tap (as on the calendar)
const MeetingHost = dynamic(() => import("@calendar/components/calendar/meeting/MeetingHost"), { ssr: false });

const EASE = "duration-[420ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none";
const BADGE = {
  warn: "bg-amber-200 text-[#1b2559]",
  ok: "bg-green-100 text-green-700",
};

/* one card of the stack: a 46 px header and a body that opens below it */
function StackCard({ id, tab, open, front, under, onToggle }) {
  const Head = tab.canOpen ? "button" : "div";
  return (
    <div
      className={cn(
        "relative border border-gray-200 transition-[transform,background-color,box-shadow,border-radius] origin-bottom",
        EASE,
        under ? "z-[2] -mt-[3px]" : "z-[1]",
        front
          ? "scale-100 rounded-xl bg-white shadow-[0_1px_2px_#1b25590d,0_8px_16px_-12px_#1b25594d]"
          : cn("scale-[.96] bg-[#f5f6f8] shadow-[inset_0_7px_6px_-6px_#1b255938]", under ? "rounded-b-xl" : "rounded-t-xl"),
        open && "shadow-[0_1px_2px_#1b25590f,0_14px_24px_-14px_#1b255966]"
      )}
    >
      <div className="overflow-hidden rounded-[inherit]">
        <Head
          id={`stack-head-${id}`}
          {...(tab.canOpen
            ? { type: "button", onClick: onToggle, "aria-expanded": open, "aria-controls": `stack-body-${id}`, "aria-label": tab.label }
            : {})}
          className={cn(
            "flex h-[46px] w-full items-center gap-2 bg-transparent pl-2 pr-2.5 text-left transition-colors duration-150",
            tab.canOpen && "active:bg-gray-100 focus-visible:outline-offset-[-3px]"
          )}
        >
          {tab.head}
          {tab.canOpen && (
            <ChevronDown
              aria-hidden
              className={cn("h-[18px] w-[18px] shrink-0 text-gray-500 transition-transform duration-150", open && "rotate-180")}
            />
          )}
        </Head>

        {tab.body && (
          // grid rows 0fr -> 1fr: the body opens to its own height, animated
          <div
            id={`stack-body-${id}`}
            inert={!open}
            className={cn("grid transition-[grid-template-rows,opacity]", EASE, open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
          >
            <div className="min-h-0 overflow-hidden">
              <div
                role="group"
                aria-label={`${id === "action" ? "Action" : "Field"} cards`}
                className="flex snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain border-t border-gray-200 bg-[#f5f6f8] p-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {tab.body}
              </div>
              {tab.note && <p className="bg-[#f5f6f8] px-2 pb-2 text-[10.5px] text-amber-700">{tab.note}</p>}
            </div>
          </div>
        )}
      </div>

      {tab.badge && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute -top-[9px] right-3 z-[1] h-[18px] whitespace-nowrap rounded-full border-2 border-white px-2 text-[11px] font-bold leading-[14px] tabular-nums shadow-[0_1px_3px_#1b255926]",
            BADGE[tab.badge.tone]
          )}
        >
          {tab.badge.text}
        </span>
      )}
    </div>
  );
}

/* The Field card: the meeting tickets to book first, then the TA/DA cards.
   Shown when either has something; opens when either does. */
function fieldWithTrips(field, trips, openTrip) {
  if (!field && !trips.length) return null;
  const tiles = trips.map((t) => <TripTile key={`${t.id}:${t.from}`} trip={t} onOpen={() => openTrip(t)} />);
  const base = field ?? { canOpen: false, head: <b className="text-[16px] font-semibold text-[#1b2559]">Field</b>, body: null, badge: null };
  return {
    ...base,
    canOpen: base.canOpen || trips.length > 0,
    body: base.body || trips.length ? (
      <>
        {tiles}
        {base.body}
      </>
    ) : null,
    badge: trips.length ? { text: `${trips.length} to book`, tone: "warn" } : base.badge,
  };
}

export function ActionFieldStack() {
  const f = useFieldExpenses();
  const { allEvents, setSelectedDate, setActiveDate } = useCalendar();
  const [open, setOpen] = useState(null); // the open card: "action" | "field" | null -- one at a time
  const [sheet, setSheet] = useState(null); // { kind: "leave" | "noplan" | "notes" } | { kind: "trip", trip }
  const [meeting, setMeeting] = useState(null); // { event, view, town }
  const toggle = (id) => () => setOpen((o) => (o === id ? null : id));
  const closeSheet = useCallback(() => setSheet(null), []);

  const team = useTeamToday();
  const trips = useTripsToBook();
  const [reminded, markReminded] = useReminded();
  const { feed, unread, markRead } = useFeed({ team, trips, field: f });

  const action = actionsTab({ team, feed, unread, reminded, open: setSheet });
  const field = fieldWithTrips(useFieldTab(), trips, (trip) => setSheet({ kind: "trip", trip }));

  // the Field card cannot open any more (month changed, loading): close it
  useEffect(() => {
    if (open === "field" && !field?.canOpen) setOpen(null);
  }, [open, field?.canOpen]);

  const onKeyDown = (e) => {
    if (e.key === "Escape" && open && !sheet && !meeting) {
      setOpen(null);
      e.stopPropagation();
    }
  };

  // a notification opens what it is about
  const openNote = (n) => {
    const to = n.open ?? {};
    if (to.sheet) return setSheet({ kind: to.sheet });
    if (to.trip) {
      const trip = trips.find((t) => t.id === to.trip);
      return setSheet(trip ? { kind: "trip", trip } : null);
    }
    if (to.meeting) {
      const event = (allEvents ?? []).find((e) => (e.erpName ?? e.id) === to.meeting);
      setSheet(null);
      if (event) {
        setSelectedDate(new Date(event.startDate));
        setActiveDate(new Date(event.startDate));
        setMeeting({ event, view: "page" });
      }
      return;
    }
    if (to.claim) {
      setSheet(null);
      f.openTrip?.(to.claim);
    }
  };
  const openMeeting = (trip, view) => {
    setSheet(null);
    setMeeting({ event: trip.event, view, town: view === "travel" ? trip.from : null });
  };

  // closed: Actions in front, Field peeking under it; open: the open card in front
  const frontId = open ?? "action";

  return (
    <section aria-label="Actions and Field" onKeyDown={onKeyDown} className="relative z-0 mx-4 mb-2 mt-1 shrink-0 select-none">
      <StackCard id="action" tab={action} open={open === "action"} front={!field || frontId === "action"} onToggle={toggle("action")} />
      {field && <StackCard id="field" tab={field} open={open === "field"} front={frontId === "field"} under onToggle={toggle("field")} />}

      <LeaveSheet open={sheet?.kind === "leave"} onOpenChange={(o) => !o && closeSheet()} team={team} />
      <NoPlanSheet open={sheet?.kind === "noplan"} onOpenChange={(o) => !o && closeSheet()} team={team} reminded={reminded} markReminded={markReminded} />
      <NotesSheet open={sheet?.kind === "notes"} onOpenChange={(o) => !o && closeSheet()} feed={feed} unread={unread} markRead={markRead} onOpenNote={openNote} />
      <TripSheet
        trip={sheet?.kind === "trip" ? sheet.trip : null}
        onOpenChange={(o) => !o && closeSheet()}
        onBook={() => openMeeting(sheet.trip, "travel")}
        onMeeting={() => openMeeting(sheet.trip, "page")}
      />
      <MeetingHost event={meeting?.event} view={meeting?.view} town={meeting?.town} onOpenChange={(o) => !o && setMeeting(null)} />
      {f.enabled && <FieldSheets />}
    </section>
  );
}
