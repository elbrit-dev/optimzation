/**
 * The Doctor page's team scope: which part of the reporting tree the list,
 * the A to Z reader, the map and the counts show. Chosen in the side panel
 * (DoctorTeamRail.jsx), read by the page that owns the list engine
 * (screens/Doctor.jsx) and by DoctorList itself.
 *
 * A doctor belongs to a seat through Lead.custom_role_profile, a child table
 * whose `role_profile_list` is the seat (BE9-VASC-CH-CHE). GraphQL filters a
 * Lead on that child field directly (checked on production, 14 Dec 2026:
 * `role_profile_list EQ BE7-VASC-CO-NAG` -> 146 doctors, every one of them on
 * that seat; `IN` takes `values: [...]`).
 *
 *   scope: { seat, seats: [every seat at or below it], clauses } | null (no scope)
 */

import { useSyncExternalStore } from "react";

export const SEAT_FIELD = "role_profile_list";

let current = null;
const listeners = new Set();

export function setDoctorScope(next) {
  if (next === current) return;
  if (next && current && next.seat === current.seat && next.seats.join("|") === current.seats.join("|")) return;
  current = next;
  listeners.forEach((fn) => fn());
}

export function getDoctorScope() {
  return current;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The scope, live. Null on the server and before a seat is chosen. */
export function useDoctorScope() {
  return useSyncExternalStore(subscribe, getDoctorScope, () => null);
}

/** One ERP clause for these seats: EQ for one, IN for several. */
export function seatClause(seats) {
  const list = (seats ?? []).filter(Boolean);
  if (!list.length) return null;
  return list.length === 1
    ? { fieldname: SEAT_FIELD, operator: "EQ", value: list[0] }
    : { fieldname: SEAT_FIELD, operator: "IN", values: list };
}

/** A scope for this seat, given the tree's children map. */
export function scopeFor(seat, children) {
  if (!seat) return null;
  const seats = seatsUnder(seat, children);
  const clause = seatClause(seats);
  return clause ? { seat, seats, clauses: [clause] } : null;
}

/** The seat and every seat below it, breadth first. */
export function seatsUnder(seat, children) {
  const out = [];
  const seen = new Set();
  const queue = [seat];
  while (queue.length) {
    const s = queue.shift();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    for (const c of children?.get(s) ?? []) queue.push(c);
  }
  return out;
}

/** "BE9-VASC-CH-CHE" -> "BE", "ABM3-..." -> "ABM". */
export function roleOfSeat(seat) {
  const m = String(seat ?? "").match(/^([A-Za-z]+)\d*-/);
  return m ? m[1].toUpperCase() : "";
}
