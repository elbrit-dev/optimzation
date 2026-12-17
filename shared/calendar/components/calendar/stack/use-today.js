"use client";

/* What the Actions & Field stack shows, worked out from what the calendar has
   loaded (17 Dec 2026, after the Elbrit calendar prototype):
     - useTeamToday: leaves waiting for your approval, who is on leave or
       other work today, and who in your loaded team has no visit plan today
     - useTripsToBook: meetings you travel to whose tickets are not booked
     - useFeed: the notifications, built from the same data, read or not
   Nothing here asks the ERP: a person not loaded on the calendar (not picked
   in the team filter) is not judged. */

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { differenceInCalendarDays, format, isSameDay, isYesterday, startOfDay } from "date-fns";
import { useCalendar } from "@calendar/components/calendar/contexts/calendar-context";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { resolveLeavePermissions } from "@calendar/lib/leavePermissions";
import { hqName } from "@calendar/lib/calendar/otherWorkPlan";
import { isMeeting, meetingPeople, travelGroups } from "@calendar/lib/calendar/meetingPlan";
import { STATUS as BOOKING, bookingsFrom } from "@calendar/lib/calendar/meetingTravel";
import useMeetingLookup from "@calendar/components/calendar/meeting/useMeetingLookup";

const ME = () => String(LOGGED_IN_USER.id ?? "");
const day = (iso) => startOfDay(new Date(iso));
const covers = (e, t) => !!e?.startDate && day(e.startDate) <= t && day(e.endDate ?? e.startDate) >= t;
const lower = (v) => String(v ?? "").toLowerCase();
const plainText = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export const spanLabel = (from, to) =>
  isSameDay(from, to) ? format(from, "EEE d MMM") : `${format(from, "EEE d")} – ${format(to, "EEE d MMM")}`;
export const dayCount = (from, to) => differenceInCalendarDays(to, from) + 1;

/* the Employees an event is for: its owner, a leave's employee, its Employee participants */
export function employeeIdsOf(e) {
  const ids = new Set();
  if (e?.employee) ids.add(String(e.employee));
  if (e?.ownerEmployeeId) ids.add(String(e.ownerEmployeeId));
  for (const row of e?.event_participants ?? []) {
    if ((row.reference_doctype?.name ?? row.reference_doctype) !== "Employee") continue;
    const id = row.reference_docname?.name ?? row.reference_docname;
    if (id) ids.add(String(id));
  }
  return ids;
}

/* id -> name, from the employee list (an event's own name first) */
function useNames() {
  const { allEmployeeOptions = [] } = useCalendar();
  return useMemo(() => {
    const byId = new Map(allEmployeeOptions.map((o) => [String(o.value), o]));
    return {
      name: (id, e) => e?.ownerFullName || e?.employeeName || byId.get(String(id))?.label || String(id ?? ""),
      person: (id) => byId.get(String(id)) ?? null,
    };
  }, [allEmployeeOptions]);
}

/* ---------- the team today ---------- */

export function useTeamToday() {
  const { allEvents, employeeOptions = [], selectedUserId = [], holidaysByDate } = useCalendar();
  const names = useNames();

  return useMemo(() => {
    const today = startOfDay(new Date());
    const me = ME();
    const waiting = [];
    const away = [];
    const planned = new Set();

    for (const e of allEvents ?? []) {
      if (!e?.startDate) continue;
      if (e.tags === TAG_IDS.LEAVE) {
        const from = day(e.startDate);
        const to = day(e.endDate ?? e.startDate);
        const status = lower(e.status);
        // yours to approve: open, not over, and you are its approver
        if (status === "open" && to >= today && resolveLeavePermissions({ event: e }).canApproveReject) {
          waiting.push({ id: e.erpName ?? e.id, event: e, who: String(e.employee), name: names.name(e.employee, e), from, to });
        }
        // someone else on leave today (approved, or applied for)
        if (String(e.employee) !== me && covers(e, today) && (status === "approved" || status === "open")) {
          const half = Number(e.half_day) === 1;
          away.push({
            id: e.erpName ?? e.id,
            event: e,
            who: String(e.employee),
            name: names.name(e.employee, e),
            kind: "leave",
            pill: `Leave · ${half ? "half day" : "full day"}${status === "open" ? " · not approved" : ""}`,
            from,
            to,
            days: half ? "Half day" : `${Number(e.total_leave_days) || dayCount(from, to)} ${Number(e.total_leave_days) === 1 ? "day" : "days"}`,
            say: [e.leaveType, plainText(e.description)].filter(Boolean).join(". "),
          });
        }
        continue;
      }
      if (!covers(e, today)) continue;
      if (e.tags === TAG_IDS.DOCTOR_VISIT_PLAN) {
        employeeIdsOf(e).forEach((id) => planned.add(id));
      } else if (e.tags === TAG_IDS.OTHER && !isMeeting(e)) {
        const who = String(e.ownerEmployeeId ?? "");
        if (!who || who === me) continue;
        const from = day(e.startDate);
        const to = day(e.endDate ?? e.startDate);
        away.push({
          id: e.erpName ?? e.id,
          event: e,
          who,
          name: names.name(who, e),
          kind: "other",
          pill: "Other work",
          from,
          to,
          days: `${dayCount(from, to)} ${dayCount(from, to) === 1 ? "day" : "days"}`,
          say: [e.otherType, plainText(e.description) || e.title].filter(Boolean).join(". "),
        });
      }
    }
    waiting.sort((a, b) => a.from - b.from);

    // no plan today: the team members loaded on the calendar, working today, with no visit plan
    const loaded = new Set(selectedUserId.map(String));
    const offToday = new Set(away.map((a) => a.who));
    const working = today.getDay() !== 0 && !holidaysByDate?.[format(today, "yyyy-MM-dd")];
    const team = employeeOptions.filter((o) => String(o.value) !== me);
    const judged = team.filter((o) => loaded.has(String(o.value)));
    const noPlan = working
      ? judged
          .filter((o) => !planned.has(String(o.value)) && !offToday.has(String(o.value)))
          .map((o) => ({ id: String(o.value), name: o.label, role: o.role, hq: hqName(o.hqTerritory) }))
      : [];

    return {
      waiting,
      away,
      onLeave: away.filter((a) => a.kind === "leave").length,
      otherWork: away.filter((a) => a.kind === "other").length,
      noPlan,
      hasTeam: team.length > 0,
      // the team is there but not loaded: we cannot tell who has a plan
      teamNotLoaded: team.length > 0 && judged.length === 0,
      working,
    };
  }, [allEvents, employeeOptions, selectedUserId, holidaysByDate, names]);
}

/* ---------- tickets to book ---------- */

/* Upcoming meetings you go to from another town, whose group has not booked:
   [{ id, event, from, to, people, mode, when }] -- one per meeting */
export function useTripsToBook() {
  const { allEvents } = useCalendar();
  const lookup = useMeetingLookup();
  return useMemo(() => {
    const today = startOfDay(new Date());
    const me = ME();
    const out = [];
    for (const e of allEvents ?? []) {
      if (!isMeeting(e) || !e.startDate || day(e.endDate ?? e.startDate) < today) continue;
      const people = meetingPeople(e, lookup);
      const mine = people.find((p) => p.id === me);
      if (!mine) continue;
      const { groups } = travelGroups(people, e.hqTerritory);
      const group = groups.find((g) => g.people.some((p) => p.id === me));
      if (!group) continue;
      const booking = bookingsFrom(e.description).get(group.from);
      if (booking?.status === BOOKING.booked) continue;
      out.push({
        id: e.erpName ?? e.id,
        event: e,
        from: group.from,
        to: hqName(e.hqTerritory) || e.meetingLocation || "the meeting",
        people: group.people,
        mode: booking?.mode || "Train",
        status: booking?.status || BOOKING.open,
        date: day(e.startDate),
      });
    }
    return out.sort((a, b) => a.date - b.date);
  }, [allEvents, lookup]);
}

/* ---------- notifications ---------- */

/* read marks, kept on this device per person */
const READ_KEY = () => `elbrit.stack.read.${ME()}`;
const readListeners = new Set();
let readCache = null;
const readSet = () => {
  if (readCache) return readCache;
  try {
    readCache = new Set(JSON.parse(localStorage.getItem(READ_KEY()) || "[]"));
  } catch {
    readCache = new Set();
  }
  return readCache;
};
const writeRead = (ids) => {
  const next = new Set(readSet());
  ids.forEach((id) => next.add(id));
  readCache = next;
  try {
    // the last 400 marks are enough: older notes have left the feed
    localStorage.setItem(READ_KEY(), JSON.stringify([...next].slice(-400)));
  } catch {
    /* private mode: read for this visit only */
  }
  readListeners.forEach((fn) => fn());
};
const subscribeRead = (fn) => {
  readListeners.add(fn);
  return () => readListeners.delete(fn);
};
const EMPTY = new Set();

export const NOTE_KINDS = [
  { key: "all", label: "All" },
  { key: "travel", label: "Travel" },
  { key: "leave", label: "Leave" },
  { key: "claims", label: "Claims" },
  { key: "plans", label: "Plans" },
];

export function whenGroup(at) {
  const t = startOfDay(new Date());
  if (isSameDay(at, t)) return "Today";
  if (isYesterday(at)) return "Yesterday";
  return at > t ? "Coming up" : "Earlier";
}

/* The feed: [{ id, kind, title, sub, at, open }] newest first, with `fresh` for unread.
   `open` names what a tap opens: { sheet: "leave" } | { trip } | { meeting } | { claim } */
export function useFeed({ team, trips, field }) {
  const { allEvents } = useCalendar();
  const names = useNames();
  const read = useSyncExternalStore(subscribeRead, readSet, () => EMPTY);

  const items = useMemo(() => {
    const out = [];
    const today = startOfDay(new Date());
    const me = ME();
    for (const w of team.waiting) {
      out.push({
        id: `leave-ask:${w.id}`,
        kind: "leave",
        title: `${w.name} asked for leave`,
        sub: `${spanLabel(w.from, w.to)} · ${w.event.leaveType || "leave"} · waiting for you`,
        at: w.event.postingDate ? new Date(w.event.postingDate) : w.from,
        open: { sheet: "leave" },
      });
    }
    for (const a of team.away.filter((x) => x.kind === "leave" && !x.pill.includes("not approved"))) {
      out.push({
        id: `leave-off:${a.id}`,
        kind: "leave",
        title: `${a.name} is on leave ${isSameDay(a.to, today) ? "today" : `till ${format(a.to, "EEE d MMM")}`}`,
        sub: `${a.event.leaveType || "Leave"} · approved`,
        at: today,
        open: { sheet: "leave" },
      });
    }
    for (const t of trips) {
      out.push({
        id: `trip:${t.id}:${t.from}`,
        kind: "travel",
        title: `${t.from} to ${t.to}: tickets to book`,
        sub: `${format(t.date, "EEE d MMM")} · ${t.people.length === 1 ? "you" : `you and ${t.people.length - 1} more`}`,
        at: t.date,
        open: { trip: t.id },
      });
    }
    // meetings you are invited to, not yours
    for (const e of allEvents ?? []) {
      if (!isMeeting(e) || !e.startDate || day(e.endDate ?? e.startDate) < today) continue;
      if (String(e.ownerEmployeeId ?? "") === me || !employeeIdsOf(e).has(me)) continue;
      out.push({
        id: `meet:${e.erpName ?? e.id}`,
        kind: "plans",
        title: `${e.title || "Meeting"}: you are invited`,
        sub: `${format(day(e.startDate), "EEE d MMM")}${e.hqTerritory ? ` · ${hqName(e.hqTerritory)}` : ""} · by ${names.name(e.ownerEmployeeId, e)}`,
        at: day(e.startDate),
        open: { meeting: e.erpName ?? e.id },
      });
    }
    // your trips sent back by the officer
    for (const x of field?.enabled ? field.claimed ?? [] : []) {
      if (x.claim?.status !== "rejected") continue;
      out.push({
        id: `claim:${x.trip.id}:rejected`,
        kind: "claims",
        title: `Claim sent back: ${x.trip.name}`,
        sub: `${x.trip.from === x.trip.to ? format(new Date(x.trip.from), "d MMM") : `${format(new Date(x.trip.from), "d MMM")} – ${format(new Date(x.trip.to), "d MMM")}`} · fix it and send again`,
        at: x.trip.to ? new Date(x.trip.to) : today,
        open: { claim: x.trip.id },
      });
    }
    return out.sort((a, b) => b.at - a.at);
  }, [team, trips, field, allEvents, names]);

  const feed = useMemo(() => items.map((n) => ({ ...n, fresh: !read.has(n.id) })), [items, read]);
  const markRead = useCallback((ids) => writeRead(Array.isArray(ids) ? ids : [ids]), []);
  return { feed, unread: feed.filter((n) => n.fresh).length, markRead };
}
