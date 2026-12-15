/**
 * The Doctor page's HQ filter (the "Filters and sort" panel's HQ tab,
 * DoctorFilterBar.jsx). Kept outside DoctorList so the page that owns the
 * list engine (screens/Doctor.jsx) adds the same clause to its own reads, as
 * it does for the side panel's seat (doctorScope.js).
 *
 * A doctor's HQ is on its seat rows, Lead.custom_role_profile[].hq (a
 * Territory). GraphQL filters a Lead on that child field directly (checked on
 * production, 14 Dec 2026: `hq EQ HQ-Nagercoil` -> 603 doctors).
 */

import { useSyncExternalStore } from "react";

export const HQ_FIELD = "hq";
const NONE = Object.freeze([]);

let current = NONE;
const listeners = new Set();

export function setDoctorHq(list) {
  const next = Object.freeze([...new Set((list ?? []).filter(Boolean))].sort());
  if (next.join("|") === current.join("|")) return;
  current = next.length ? next : NONE;
  listeners.forEach((fn) => fn());
}

export function getDoctorHq() {
  return current;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The HQs picked, live ([] = every HQ). */
export function useDoctorHq() {
  return useSyncExternalStore(subscribe, getDoctorHq, () => NONE);
}

/** One ERP clause for these HQs, or null. */
export function hqClause(list) {
  const hqs = (list ?? []).filter(Boolean);
  if (!hqs.length) return null;
  return hqs.length === 1 ? { fieldname: HQ_FIELD, operator: "EQ", value: hqs[0] } : { fieldname: HQ_FIELD, operator: "IN", values: hqs };
}
