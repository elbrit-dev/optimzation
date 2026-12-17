/* Non-reported days (19 Nov 2026; manager approval 21 Nov 2026). A working day
   the Field Expense build paid nothing on -- NON-Reported (no visit, no other
   work), or only a meeting with no HQ -- the rep says what they did (doctor
   visits, many doctors at once at an HQ; meetings; other work; the HQ for the
   HQ-less meeting -- any mix). It goes to their manager (the direct parent seat,
   a vacant seat passing it up; the next person up after 2 days). On Approve the
   ERP makes the events in the rep's name and the engine service re-runs the
   month; on Reject the rep sees why and may send again.
   ERP side: Server Script "Field Non-Reported Day API" (method
   field_nonreport_day, share/src/app/field-expense/server/field_nonreport_day_api.py),
   called with the rep's own token. */
import { useEffect, useSyncExternalStore } from "react";
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

const erpOrigin = () => {
  try {
    return new URL(AUTH_CONFIG.erpUrl).origin;
  } catch {
    return "";
  }
};
const tokenHeader = (t) => (/^(token|bearer)\s/i.test(String(t || "")) ? t : `token ${t}`);

/* conn: { origin, token } for a caller outside the calendar (the app lock gate); the calendar's own login otherwise */
async function call(params, conn = null) {
  let res;
  try {
    res = await fetch(`${conn?.origin || erpOrigin()}/api/method/field_nonreport_day`, {
      method: "POST",
      headers: { Authorization: tokenHeader(conn?.token || AUTH_CONFIG.authToken), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(params),
    });
  } catch {
    throw new Error("Couldn't reach the ERP — check the connection and try again.");
  }
  const json = await res.json().catch(() => ({}));
  if (res.ok) return json.message || {};
  let msg = null;
  try {
    msg = JSON.parse(JSON.parse(json._server_messages)[0]).message;
  } catch {
    /* none */
  }
  throw new Error(msg ? String(msg).replace(/<[^>]*>/g, "") : `It could not be sent (HTTP ${res.status}).`);
}

const monthEnd = (ym) => {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0);
  return `${ym}-${String(d.getDate()).padStart(2, "0")}`;
};

/* ---------- a tiny store: the month's Tasks, shared by the card and the sheet ---------- */

const state = new Map(); // month -> { status: "loading" | "ready" | "error", tasks, error, at }
// read again when older than this: a day the team marks done leaves the card
// the next time the strip or the sheet opens, no reload needed
const STALE_MS = 60 * 1000;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const EMPTY = { status: "idle", tasks: [], error: null };

export function loadNonReport(month, force = false) {
  const cur = state.get(month);
  if (!force && cur && (cur.status === "loading" || (cur.status === "ready" && Date.now() - (cur.at || 0) < STALE_MS))) return;
  state.set(month, { status: "loading", tasks: cur?.tasks || [], error: null });
  emit();
  call({ action: "list", from: `${month}-01`, to: monthEnd(month) })
    .then((r) => state.set(month, { status: "ready", tasks: r.tasks || [], error: null, at: Date.now() }))
    .catch((error) => state.set(month, { status: "error", tasks: cur?.tasks || [], error }))
    .finally(emit);
}

/* -> { status, tasks, error } for the month, loading it the first time */
export function useNonReportTasks(month, enabled = true) {
  useEffect(() => {
    if (enabled && month) loadNonReport(month);
  }, [month, enabled]);
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state.get(month) || EMPTY,
    () => EMPTY
  );
}

/* the rep's meetings with no HQ on a day -> [{ name, type, subject }] */
export async function fetchHqless(date) {
  const r = await call({ action: "hqless", date });
  return r.events || [];
}

/* who approves the rep's requests -> { approver_names, escalation_names } (once per session) */
let routeP = null;
export function fetchRoute() {
  if (!routeP) routeP = call({ action: "route" }).catch((e) => ((routeP = null), Promise.reject(e)));
  return routeP;
}

/* entries: [{ type: "doctor_visit", hq, doctors: [id], note }
            | { type: "meeting", hq, title, note }
            | { type: "other", other_type: Meeting | Admin Day | Chemist Day | Conference, hq, title, note }
            | { type: "leave", note }   (on its own)
            | { type: "meeting_hq", event, hq }]
   -> the new Task (also put into the month's list) */
export async function sendNonReport({ month, date, entries }) {
  const r = await call({ action: "raise", date, entries: JSON.stringify(entries) });
  const task = r.task || null;
  if (task && month) {
    const cur = state.get(month) || EMPTY;
    state.set(month, { ...cur, status: "ready", tasks: [task, ...(cur.tasks || [])], at: cur.at || Date.now() });
    emit();
  }
  // the running month's block / lock may have lifted
  loadNrStatus(nrConn, true);
  return task;
}

/* the day's status from its requests: none | open (waiting for the manager) |
   done (approved, or marked by HR) | lop (rejected -- LOP, final: it can't be sent again, 3 Dec 2026) */
export const DONE = new Set(["Completed", "Cancelled"]);
export function dayState(tasks) {
  if (!tasks?.length) return "none";
  if (tasks.some((t) => !DONE.has(t.status))) return "open";
  if (tasks.some((t) => t.status === "Completed")) return "done";
  return "lop";
}

export const OTHER_KINDS = ["Meeting", "Admin Day", "Chemist Day", "Conference"];

/* ---------- the running month: Planner block + app lock (3 Dec 2026) ----------
   The ERP works the month's days out live (action=status): any past working day
   not reported and not sent blocks the Planner; LOCK_AT of them in a row lock the
   whole app until HR unlocks it on the rep's reason (components/NonReportLockGate.jsx).
   status: { field, month, today, lock_at, run, locked, unlocked_until,
             days: [{ date, state: none | open | lop }], lock: { status: waiting | unlocked | kept, reason, ... } | null } */
const nr = { status: "idle", data: null, error: null, at: 0, key: "" };
const nrSubs = new Set();
const nrEmit = () => nrSubs.forEach((f) => f());
const NR_STALE_MS = 2 * 60 * 1000;
let nrConn = null;

export function loadNrStatus(conn = nrConn, force = false) {
  if (conn) nrConn = conn;
  const key = String(conn?.token || AUTH_CONFIG.authToken || "");
  if (!key) return;
  if (!force && nr.key === key && (nr.status === "loading" || (nr.status === "ready" && Date.now() - nr.at < NR_STALE_MS))) return;
  const same = nr.key === key;
  Object.assign(nr, { status: "loading", key, error: null, data: same ? nr.data : null });
  nrEmit();
  call({ action: "status" }, conn)
    .then((data) => Object.assign(nr, { status: "ready", data, at: Date.now() }))
    // a failed read never blocks or locks anyone
    .catch((error) => Object.assign(nr, { status: "error", error }))
    .finally(nrEmit);
}

const nrSnap = { v: null };
export function useNrStatus(enabled = true, conn = null) {
  useEffect(() => {
    if (enabled) loadNrStatus(conn || nrConn);
  }, [enabled, conn]);
  return useSyncExternalStore(
    (f) => {
      nrSubs.add(f);
      return () => nrSubs.delete(f);
    },
    () => {
      if (!nrSnap.v || nrSnap.v.status !== nr.status || nrSnap.v.data !== nr.data || nrSnap.v.error !== nr.error) nrSnap.v = { status: nr.status, data: nr.data, error: nr.error };
      return nrSnap.v;
    },
    () => EMPTY_NR
  );
}
const EMPTY_NR = { status: "idle", data: null, error: null };

/* the locked rep's reason, to HR (sent again = edited) -> the new status */
export async function sendLockReason(reason, conn = nrConn) {
  const data = await call({ action: "lock_reason", reason }, conn);
  Object.assign(nr, { status: "ready", data, at: Date.now() });
  nrEmit();
  return data;
}

/* the days that block the Planner: not reported, not sent */
export const blockingDays = (data) => (data?.field ? (data.days || []).filter((d) => d.state === "none").map((d) => d.date) : []);

/* ---------- days off after an outstation day (11 Dec 2026, the user) ----------
   A weekly off / holiday / leave whose last working day before it was outstation: the
   rep says where they were (stayed on there / went home / another HQ), once, from the
   day after. It counts at once, no approval; "home" ends the trip that evening (the
   ERP's Back to HQ mark) and re-prices the month. The Planner stays blocked until each
   is answered, after the non-reported days. The ERP works them out (action=status, dayoff).
   [{ date, kind, before: { date, town, type }, after: { date, town, type } | null, home }] */
export const dayOffDays = (data) => (data?.field ? data.dayoff || [] : []);

/* choice: stayed | home | hq (hq: a Territory) -> the new status */
export async function sendDayOff({ date, choice, hq = null }) {
  const r = await call({ action: "dayoff_answer", date, choice, ...(hq ? { hq } : {}) }, nrConn);
  if (r.status) {
    Object.assign(nr, { status: "ready", data: r.status, at: Date.now() });
    nrEmit();
  }
  return r;
}
