import { addDays, differenceInCalendarDays, format, isBefore, startOfDay } from "date-fns";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { BACKDATE_TYPES, isBackdateOpen } from "@calendar/lib/calendar/backdate";
import { isEmployeeOnApprovedLeave } from "@calendar/lib/calendar/leaveDay";
import { titleCase } from "@calendar/lib/calendar/doctorPlan";

/* Other work (Planner step 9, Dec 2026 reference): what a kind asks for, the
   day range, towns, suggestions read from the team's own past Other Work.
   Pure. Each kind is one of ERP's Event › custom_other_type options. */

export const WORK_KINDS = [
  { type: "Admin Day", name: "Admin day", desc: "Office work, reports and claims." },
  { type: "Chemist Day", name: "Chemist day", desc: "Meet chemists and stockists." },
  { type: "Camp", name: "Camp", desc: "Health camp or screening camp with a doctor.", place: "Camp location" },
  { type: "Training", name: "Training", desc: "Product or skills training. Can run for more than one day.", multi: true, place: "Training location" },
  { type: "Conference", name: "Conference", desc: "Doctor conference or CME.", multi: true, named: "Conference name", place: "Exact location", timed: true },
  { type: "Meeting", name: "Meeting", desc: "Call your team. Travel is planned after.", multi: true, named: "Meeting name", place: "Exact location", placeLater: true, timed: true },
];
export const kindOf = (type) => WORK_KINDS.find((k) => k.type === type) ?? WORK_KINDS[0];

// Names a meeting often goes by: a start for the field, not data.
export const MEETING_NAMES = [
  "Monthly review", "Cycle meeting", "Training", "Product launch", "Joint work review", "Weekly review",
  "Quarterly review", "Annual meet", "Area meeting", "Regional meeting", "Sales planning", "Stockist meeting",
];

/* "Tap to fill" for a Conference before the team has named any (17 Dec 2026,
   the prototype): the kinds of CME a field team runs most */
export const CONFERENCE_NAMES = [
  "Diabetes update CME", "Cardiology CME", "ENT conference", "Gastroenterology update", "Hypertension CME",
  "Paediatrics update", "Orthopaedics meet", "Dermatology CME", "Gynaecology update", "Respiratory CME",
];

export const hqName = (hq) => titleCase(String(hq ?? "").replace(/^HQ-/i, ""));

/* ---------- days ---------- */

// Today or later, or a past day a backdate window opens for Other Work.
export const dayOpen = (day, now = new Date()) =>
  !isBefore(startOfDay(day), startOfDay(now)) || isBackdateOpen(day, now, BACKDATE_TYPES.OTHER_WORK);

/* A tap on the calendar. One-day kinds take the day; a range kind grows a
   one-day pick to the tapped day, and a tap on a finished range starts again. */
export function pickDay({ from, to }, day, multi) {
  if (!multi || differenceInCalendarDays(to, from) !== 0) return { from: day, to: day };
  if (day > from) return { from, to: day };
  if (day < from) return { from: day, to: from };
  return { from: day, to: day };
}

export const spanDays = (from, to) => differenceInCalendarDays(to, from) + 1;
export const dayLabel = (d) => format(d, "EEE d MMM");
export function rangeLabel(from, to) {
  const n = spanDays(from, to);
  return n === 1 ? dayLabel(from) : `${format(from, "d")} to ${format(to, "d MMM")} · ${n} days`;
}

// The first day in the range on approved leave, or null.
export function leaveDayIn(events, employeeId, from, to) {
  for (let d = startOfDay(from); d <= to; d = addDays(d, 1)) {
    if (isEmployeeOnApprovedLeave(events, employeeId, d)) return d;
  }
  return null;
}

/* ---------- time ---------- */

export const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const MINUTES = Array.from({ length: 60 }, (_, i) => i);
export const HALVES = ["am", "pm"];
const two = (n) => String(n).padStart(2, "0");
export const timeLabel = ({ h, m, pm }) => `${h}:${two(m)} ${pm ? "pm" : "am"}`;
export const to24 = ({ h, pm }) => (h % 12) + (pm ? 12 : 0);

/* ---------- what the team already used ---------- */

const isWork = (ev, type) => ev?.tags === TAG_IDS.OTHER && (!type || ev.otherType === type);

/** Names the team already gave this kind, most used first. */
export function knownNames(events, type, extra = []) {
  // Counted case-blind ("CSI CONFERENCE" and "CSI Conference" are one), shown
  // as most often written.
  const n = new Map(); // lower -> { count, spellings: Map(text -> count) }
  (events ?? []).forEach((ev) => {
    if (!isWork(ev, type)) return;
    const name = String(ev.title ?? "").trim().replace(/\s+/g, " ");
    if (!name || name === type) return;
    const key = name.toLowerCase();
    const row = n.get(key) ?? { count: 0, spellings: new Map() };
    row.count += 1;
    row.spellings.set(name, (row.spellings.get(name) ?? 0) + 1);
    n.set(key, row);
  });
  const used = [...n.values()]
    .sort((a, b) => b.count - a.count)
    .map((row) => [...row.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return [...used, ...extra.filter((x) => !used.some((u) => u.toLowerCase() === x.toLowerCase()))];
}

/** Places used for Other Work in this HQ, this kind and this name first.
    -> [{ place, why }] */
export function knownPlaces(events, { hq, type, name }) {
  if (!hq) return [];
  const by = new Map();
  const nameLow = String(name ?? "").trim().toLowerCase();
  (events ?? []).forEach((ev) => {
    const place = String(ev?.meetingLocation ?? "").trim();
    if (!isWork(ev) || !place || ev.hqTerritory !== hq) return;
    const row = by.get(place) ?? { place, score: 0, last: 0, why: "" };
    const sameName = nameLow && String(ev.title ?? "").trim().toLowerCase() === nameLow;
    const sameKind = ev.otherType === type;
    const score = (sameName ? 4 : 0) + (sameKind ? 2 : 0) + 1;
    const at = new Date(ev.startDate).getTime() || 0;
    if (score > row.score || (score === row.score && at > row.last)) {
      row.score = score;
      row.last = at;
      row.why = sameName ? `Used for ${ev.title} before` : sameKind ? `Used for a ${kindOf(type).name.toLowerCase()} before` : "Used by your team before";
    }
    by.set(place, row);
  });
  return [...by.values()].sort((a, b) => b.score - a.score || b.last - a.last).map(({ place, why }) => ({ place, why }));
}

/* ---------- the save ---------- */

/** What still stops the save, in the reference's words, or null. */
export function missingText(kind, { name, place, placeLater }) {
  const needName = kind.named && !name.trim();
  const needPlace = kind.place && !place.trim() && !(kind.placeLater && placeLater);
  const word = kind.name.toLowerCase();
  if (needName && needPlace) return `Add the ${word} name and ${kind.placeLater ? "a location, or tap Add later," : "exact location"} to go on.`;
  if (needName) return `Add the ${word} name to go on.`;
  if (needPlace) return kind.placeLater ? "Pick a location, or tap Add later, to go on." : `Add the ${kind.place.toLowerCase()} to go on.`;
  return null;
}

/** The Event the form fields become (mapFormToErpEvent's values). */
export function workValues({ kind, from, to, time, hq, name, place, doctors }) {
  const timed = !!kind.timed;
  const start = new Date(from);
  const end = new Date(to);
  if (timed) {
    start.setHours(to24(time), time.m, 0, 0);
    end.setHours(to24(time), time.m, 0, 0);
  } else {
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 0);
  }
  const doctorLine = doctors.length ? `Doctors: ${doctors.map((d) => `${d.label} (${d.value})`).join(", ")}` : "";
  return {
    tags: TAG_IDS.OTHER,
    otherType: kind.type,
    title: kind.named ? name.trim() : kind.type,
    description: doctorLine,
    startDate: start,
    endDate: end,
    allDay: !timed,
    hqTerritory: hq,
    meetingLocation: place.trim(),
    employees: [],
  };
}
