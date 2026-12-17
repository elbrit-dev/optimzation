/**
 * The Doctor page's To plan / Planned / Visited buttons (the user's rules,
 * 14 Dec 2026), for THIS month:
 *   Visited   a Doctor Visit plan this month that is Completed
 *   Planned   a Doctor Visit plan this month, not done yet
 *   To plan   neither
 * Each doctor is in exactly one. Read only: this month's Doctor Visit plans of
 * the employees in the team picked in the side panel, a day at a time (ERP
 * holds ~2,250 a day company-wide; its cursor paging breaks on this filter,
 * checked on production 14 Dec 2026). Completed alone marks a visit made: only
 * 1-2 a day were open but stamped as attended.
 *
 * The list is then narrowed with `name IN` / `name NOT_IN` (NOT_IN checked on
 * production: 34 + 109 = 143 for one seat).
 */

import { useSyncExternalStore } from "react";
import { cached, gql, makeConn } from "./features/support-report/data/erpClient";

export const STATUSES = [
  // All = To plan + Planned + Visited: every doctor once, no status filter (the user, 16 Dec 2026).
  { key: "all", label: "All" },
  { key: "toplan", label: "To plan" },
  { key: "planned", label: "Planned" },
  { key: "visited", label: "Visited" },
];

/* ----------------------------------------------------------- the store */
// { status, sets: { planned:Set, visited:Set } | null, key }
// Opens on All (the user, 2026-12-16; was To plan).
let state = { status: "all", sets: null, key: "" };
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
export function setDoctorStatus(status) {
  if (state.status === status) return;
  state = { ...state, status };
  emit();
}
export function setStatusSets(key, sets) {
  state = { ...state, key, sets };
  emit();
}
export function resetDoctorStatus() {
  state = { status: "all", sets: null, key: "" };
  emit();
}
const get = () => state;
export function useDoctorStatus() {
  return useSyncExternalStore(subscribe, get, get);
}

/* ------------------------------------------------------------- reading */
const EVENTS_Q = `query DoctorMonthVisits($f: [DBFilterInput], $first: Int) {
  Events(filter: $f, first: $first) { edges { node { status custom_doctor__name } } }
}`;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** This month's days, "YYYY-MM-DD". */
export function monthDays(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const last = new Date(y, m + 1, 0).getDate();
  return Array.from({ length: last }, (_, i) => ymd(new Date(y, m, i + 1)));
}

/**
 * { planned:Set, visited:Set } of doctor codes for this month. `employees`
 * narrows to the visits of those employees; null reads all the login may see.
 */
export function readMonthStatus({ erpUrl, authToken, employees, seat = "" }) {
  const conn = makeConn({ url: erpUrl, token: authToken });
  const days = monthDays();
  const emp = Array.isArray(employees) ? [...new Set(employees.filter(Boolean))].sort() : null;
  const key = `doctor-month-status-3|${days[0]}|${seat}|${emp ? emp.join(",") : "*"}`;
  return cached(conn, key, async () => {
    // First the app's server (pages/api/doctors/month-status.js): a manager's
    // own login can't read the visits of the people under them (ERP shares a
    // visit no higher than the SM), the server can, for the caller's own part
    // of the tree only (the user, 15 Dec 2026). Without it, the login's own read.
    if (seat && typeof fetch === "function") {
      try {
        const res = await fetch("/api/doctors/month-status", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: String(authToken || "") },
          body: JSON.stringify({ seat }),
        });
        if (res.ok) {
          const j = await res.json();
          if (Array.isArray(j?.planned) && Array.isArray(j?.visited)) {
            // One doctor, one status: a doctor visited this month is never also Planned.
            const visited = new Set(j.visited);
            return { planned: new Set(j.planned.filter((c) => !visited.has(c))), visited };
          }
        }
      } catch {
        /* the login's own read below */
      }
    }
    const planned = new Set();
    const visited = new Set();
    if (emp && emp.length === 0) return { planned, visited };
    const who = emp ? [emp.length === 1 ? { fieldname: "custom_employee_id", operator: "EQ", value: emp[0] } : { fieldname: "custom_employee_id", operator: "IN", values: emp }] : [];
    const one = async (day) => {
      const data = await gql(conn, EVENTS_Q, {
        first: 5000,
        f: [
          { fieldname: "event_category", operator: "EQ", value: "Doctor Visit plan" },
          { fieldname: "starts_on", operator: "GTE", value: `${day} 00:00:00` },
          { fieldname: "starts_on", operator: "LTE", value: `${day} 23:59:59` },
          ...who,
        ],
      });
      (data?.Events?.edges ?? []).forEach(({ node }) => {
        const code = node?.custom_doctor__name;
        if (!code) return;
        if (String(node.status ?? "").toLowerCase() === "completed") visited.add(code);
        else planned.add(code);
      });
    };
    // A team's month fits one read; past ERP's 5,000 rows, day by day.
    const whole = await gql(conn, EVENTS_Q, {
      first: 5000,
      f: [
        { fieldname: "event_category", operator: "EQ", value: "Doctor Visit plan" },
        { fieldname: "starts_on", operator: "GTE", value: `${days[0]} 00:00:00` },
        { fieldname: "starts_on", operator: "LTE", value: `${days[days.length - 1]} 23:59:59` },
        ...who,
      ],
    });
    const edges = whole?.Events?.edges ?? [];
    if (edges.length < 5000) {
      edges.forEach(({ node }) => {
        const code = node?.custom_doctor__name;
        if (!code) return;
        if (String(node.status ?? "").toLowerCase() === "completed") visited.add(code);
        else planned.add(code);
      });
    } else {
      // Six days at a time.
      for (let i = 0; i < days.length; i += 6) await Promise.all(days.slice(i, i + 6).map(one));
    }
    visited.forEach((c) => planned.delete(c));
    return { planned, visited };
  });
}

/* ------------------------------------------------------------- clauses */
const NONE = ["__no_doctor__"];
const names = (set) => (set && set.size ? [...set].sort() : NONE);

/** The ERP clause for a status, or null while the month is still loading. */
export function statusClause(status, sets) {
  if (!sets || !status || status === "all") return null;
  if (status === "visited") return { fieldname: "name", operator: "IN", values: names(sets.visited) };
  if (status === "planned") return { fieldname: "name", operator: "IN", values: names(sets.planned) };
  const done = new Set([...sets.planned, ...sets.visited]);
  return { fieldname: "name", operator: "NOT_IN", values: names(done) };
}
