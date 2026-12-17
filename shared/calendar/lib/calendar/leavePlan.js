import { addDays, endOfDay, format, isSunday, startOfDay } from "date-fns";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { isBoSeat } from "@calendar/lib/boSeat";
import {
  LOP_LEAVE_TYPE,
  PROBATION_LEAVE_LABEL,
  PROBATION_LEAVE_TYPE,
  availableInMonth,
  monthKey,
  splitProbationLeave,
  takenByMonth,
  ymd,
} from "@calendar/lib/calendar/probationLeave";

/* The Leave sheet (Planner, step 7 of the Dec 2026 reference): what it offers
   and what it may send. Pure -- the sheet keeps the state, ERP has the say. */

// The leave types the sheet offers, in the reference's order. `reasons` picks
// the row of common reasons; Probationary Leave reads like casual leave.
export const LEAVE_KINDS = {
  "Casual Leave": { name: "Casual leave", reasons: "cl", half: true, cap: 3 },
  "Sick Leave": { name: "Sick leave", reasons: "sl", half: true },
  "Privilege Leave": { name: "Privilege leave", reasons: "pl" },
  [LOP_LEAVE_TYPE]: { name: "Leave without pay", reasons: "lop", noLimit: true },
  [PROBATION_LEAVE_TYPE]: { name: PROBATION_LEAVE_LABEL, reasons: "cl", half: true, split: true },
};
const NORMAL_TYPES = ["Casual Leave", "Sick Leave", "Privilege Leave", LOP_LEAVE_TYPE];
const PROBATION_TYPES = [PROBATION_LEAVE_TYPE, LOP_LEAVE_TYPE];
// How long a leave with no balance to run out of may be.
const LONGEST = 30;

export const kindName = (type) => LEAVE_KINDS[type]?.name ?? type ?? "Leave";

// Head-office teams may take a half day; field sales (BE/ABM/RBM/SM) may not.
// Matched as a whole segment of the role profile ("IT-...", "...-HR-...").
const HEAD_OFFICE_ROLE_KEYWORDS = ["IT", "MIS", "HR", "PMT", "DESIGN"];
export function isHeadOfficeRole(roleId) {
  if (!roleId) return false;
  // Every back-office seat (BO-<dept>-..., any department) is head office.
  if (isBoSeat(roleId)) return true;
  return String(roleId)
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .some((segment) => HEAD_OFFICE_ROLE_KEYWORDS.includes(segment));
}

/* ---------- days ---------- */

const isOff = (day, holidays) => isSunday(day) || !!holidays?.has(format(day, "yyyy-MM-dd"));

// The first working day on or after `date` (a leave never starts on a Sunday
// or a holiday: it would count for nothing).
export function firstWorkingDay(date, holidays) {
  let day = startOfDay(date);
  for (let i = 0; i < 60 && isOff(day, holidays); i += 1) day = addDays(day, 1);
  return day;
}

// The day `count` working days after `from` ends on, counting `from` as one.
export function lastWorkingDay(from, count, holidays) {
  let day = startOfDay(from);
  let left = Math.max(1, count) - 1;
  while (left > 0) {
    day = addDays(day, 1);
    if (!isOff(day, holidays)) left -= 1;
  }
  return day;
}

// The days off a range skips, said once: "Sun not counted".
export function skippedLabel(from, to, holidays) {
  const off = [];
  for (let day = addDays(from, 1); day < to; day = addDays(day, 1)) {
    if (isOff(day, holidays)) off.push(isSunday(day) ? "Sun" : format(day, "d MMM"));
  }
  if (!off.length) return "";
  return `${off.length > 2 ? `${off.length} days off` : off.join(" and ")} not counted`;
}

export const dayLabel = (date) => format(date, "EEE d MMM");

export function daysLabel(days) {
  if (days === 0.5) return "Half day";
  if (days === 1) return "1 day";
  const whole = Math.floor(days);
  return days % 1 ? `${whole} and a half days` : `${whole} days`;
}

/* ---------- types and balance ---------- */

// What has been taken on probation, less the leave being edited: approved
// leave always; a pending one only for its days in the current month or later
// (asked 2026-11-11). Kept the same as the event form's.
export function probationTaken(probation, editingName = null) {
  const now = new Date();
  const monthStart = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
  return (probation?.approved ?? [])
    .filter((l) => !editingName || l.name !== editingName)
    .map((l) => {
      if (!l.pending || String(l.from) >= monthStart) return l;
      if (String(l.to) < monthStart) return null;
      const halfIn = l.halfDay && String(l.halfDayDate ?? "") >= monthStart;
      return { ...l, from: monthStart, halfDay: halfIn, halfDayDate: halfIn ? l.halfDayDate : null };
    })
    .filter(Boolean);
}

/**
 * The type cards: name, what is left, and whether it can be picked.
 * -> [{ type, name, left, available, off }]
 */
export function leaveTypeOptions({ balance, probation, taken, holidays, day }) {
  const onProbation = probation?.onProbation === true;
  return (onProbation ? PROBATION_TYPES : NORMAL_TYPES)
    .map((type) => {
      const info = balance?.[type];
      const kind = LEAVE_KINDS[type];
      if (type === PROBATION_LEAVE_TYPE) {
        const fromLimit = availableInMonth(probation.joiningDate, monthKey(day), takenByMonth(taken, holidays));
        const fromErp = info?.available;
        const available = fromErp == null ? fromLimit : Math.max(0, Math.min(fromLimit, Number(fromErp) || 0));
        // Over the limit it is split with leave without pay, never refused.
        return { type, name: kind.name, available, left: `${available} left this month`, off: false };
      }
      if (!info) return null;
      if (info.isLeaveWithoutPay || kind.noLimit) {
        return { type, name: kind.name, available: null, left: "No limit", off: false };
      }
      const available = Number(info.available ?? 0);
      return {
        type,
        name: kind.name,
        available,
        left: `${available} of ${info.allocated} left`,
        off: available <= 0,
      };
    })
    .filter(Boolean);
}

// The most whole days a type allows.
export function longestFor(option) {
  if (!option) return 1;
  const kind = LEAVE_KINDS[option.type] ?? {};
  if (option.available == null || kind.split) return LONGEST;
  const most = Math.max(0, option.available);
  return kind.cap ? Math.min(kind.cap, most) : most;
}

export const halfAllowed = (type, headOffice) => headOffice && !!LEAVE_KINDS[type]?.half;

/* ---------- reasons ---------- */

const REASONS = {
  cl: [
    ["Personal work", "Family function", "Bank work", "Festival", "Out of town"],
    ["Out of town", "Family function", "Wedding in the family", "Festival", "Personal work"],
    ["Native place visit", "Wedding in the family", "Family trip", "Out of town", "Family function"],
  ],
  clHalf: ["Bank work", "School meeting", "Personal work", "Government office work", "Family function"],
  sl: [
    ["Fever", "Not feeling well", "Headache", "Stomach upset", "Doctor visit"],
    ["Fever", "Viral fever", "Doctor advised rest", "Injury", "Not feeling well"],
    ["Doctor advised rest", "Hospital admission", "Surgery", "Injury", "Viral fever"],
  ],
  pl: [
    ["Personal work", "Family function", "Out of town", "Festival", "House shifting"],
    ["Family function", "Wedding in the family", "Native place visit", "Out of town", "House shifting"],
    ["Family trip", "Native place visit", "Wedding in the family", "Pilgrimage", "House shifting"],
  ],
  lop: [
    ["Personal work", "Family emergency", "Out of town", "Leave balance used up"],
    ["Family emergency", "Out of town", "Personal work", "Leave balance used up"],
    ["Family emergency", "Native place visit", "Out of town", "Leave balance used up"],
  ],
};

// The common reasons for this type and length: a half day of casual leave is
// errands, a week of it is a trip.
export function reasonsFor(type, days) {
  const key = LEAVE_KINDS[type]?.reasons ?? "cl";
  if (key === "cl" && days === 0.5) return REASONS.clHalf;
  return REASONS[key][days <= 1 ? 0 : days <= 3 ? 1 : 2];
}

/* ---------- checks ---------- */

// Sick leave of more than `after` working days needs a certificate.
export const needsCertificate = (type, days, after) => type === "Sick Leave" && days > after;

// The user's own live leave on any day of the range, or null.
export function ownLeaveOverlap(events, employeeId, from, to, skipName = null) {
  const me = String(employeeId ?? "");
  return (
    (events ?? []).find((ev) => {
      if (ev?.tags !== TAG_IDS.LEAVE || String(ev.employee) !== me || !ev.startDate) return false;
      if (skipName && ev.erpName === skipName) return false;
      if (["rejected", "cancelled", "canceled"].includes(String(ev.status ?? "").toLowerCase())) return false;
      return startOfDay(new Date(ev.startDate)) <= endOfDay(to) && endOfDay(new Date(ev.endDate ?? ev.startDate)) >= startOfDay(from);
    }) ?? null
  );
}

/**
 * The request as the save files it: one Leave Application, or for
 * Probationary Leave over its limit, the split into paid and unpaid runs.
 */
export function leaveRequest({ type, from, whole, half, halfOn, holidays, probation, taken, balance }) {
  const span = Math.max(1, Math.ceil(whole + (half ? 0.5 : 0)));
  const to = lastWorkingDay(from, span, holidays);
  const halfDayPosition = half && span > 1 && halfOn === "last" ? "LAST_DAY" : "FIRST_DAY";
  const split =
    type === PROBATION_LEAVE_TYPE && probation?.onProbation
      ? splitProbationLeave(
          {
            from: ymd(from),
            to: ymd(to),
            halfDay: half,
            halfDayDate: half ? ymd(halfDayPosition === "LAST_DAY" ? to : from) : null,
          },
          {
            joiningDate: probation.joiningDate,
            approvedLeaves: taken,
            holidays,
            erpAvailable: balance?.[PROBATION_LEAVE_TYPE]?.available ?? null,
          }
        )
      : null;
  return { from, to, span, half, halfDayPosition, split: split?.lopDays > 0 ? split : null };
}
