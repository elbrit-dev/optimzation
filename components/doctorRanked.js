/**
 * The Doctor page's Issue filter and ROI sorts (the "Filters and sort" panel,
 * DoctorFilterBar.jsx) need every doctor's numbers, not only the cards on
 * screen: this reads them for a whole list of doctors, 40 at a time, three
 * reads at once, with doctorCardMetrics.js's own reader (so each chunk is
 * cached like the cards' are). Read only.
 *
 * Also the issue and sort rules the panel offers, so the list and the panel's
 * counts agree.
 */

import { useEffect, useState } from "react";
import { readCardMetrics } from "./doctorCardMetrics";

const CHUNK = 40;
const AT_ONCE = 3;

/** The Issue tab's choices, by the metrics' own issue kinds. */
export const ISSUES = Object.freeze([
  { key: "roi", label: "Low ROI" },
  { key: "visit", label: "No visit for months" },
  { key: "pob", label: "No POB lately" },
  { key: "below", label: "Below target ROI" },
]);

/** The Tags tab's choices. No tag is stored yet (no ERP doctype): all count 0. */
export const TAGS = Object.freeze([
  { key: "urgent", label: "Urgent" },
  { key: "join", label: "You join" },
  { key: "pob", label: "Collect POB" },
  { key: "asked", label: "Asked to plan" },
  { key: "mine", label: "Added by you" },
]);

/** The Sort by tab. "name" is the list's own A to Z and needs no numbers. */
export const SORTS = Object.freeze([
  { key: "urgent", label: "Most urgent first" },
  { key: "roi", label: "Last ROI, low to high" },
  { key: "need", label: "Support needed, high to low" },
  { key: "old", label: "Last visit, oldest first" },
  { key: "name", label: "Doctor name, A to Z" },
]);
export const DEFAULT_SORT = "name";

/** Does this sort or filter need every doctor's numbers? */
export const needsNumbers = (sort, issues) => (sort && sort !== "name") || (issues?.length ?? 0) > 0;

const kindsOf = (m) => new Set((m?.issues ?? []).map((x) => x.kind));

/** Does a doctor with these numbers pass the picked issues (any of them)? */
export function passesIssues(m, picked) {
  if (!picked?.length) return true;
  if (!m || typeof m !== "object") return false;
  const kinds = kindsOf(m);
  return picked.some((k) => kinds.has(k));
}

const roiOf = (m) => (m && Number.isFinite(m.roi) ? m.roi : Infinity);
const needOf = (m) => (m && Number.isFinite(m.need) ? m.need : 0);
const lastOf = (m) => (m && Number.isFinite(m.lastT) ? m.lastT : 0);

/**
 * A compare for `sort` over [code, metrics] pairs; ties keep the name order.
 *   urgent  most issues first, then lowest ROI, then most support needed
 */
export function sorter(sort) {
  switch (sort) {
    case "urgent":
      return (a, b) => kindsOf(b.m).size - kindsOf(a.m).size || roiOf(a.m) - roiOf(b.m) || needOf(b.m) - needOf(a.m) || a.i - b.i;
    case "roi":
      return (a, b) => roiOf(a.m) - roiOf(b.m) || a.i - b.i;
    case "need":
      return (a, b) => needOf(b.m) - needOf(a.m) || a.i - b.i;
    case "old":
      return (a, b) => lastOf(a.m) - lastOf(b.m) || a.i - b.i;
    default:
      return (a, b) => a.i - b.i;
  }
}

const OFF = Object.freeze({ key: "", map: new Map(), done: 0, failed: false });

/**
 * Every listed doctor's numbers.
 *   -> { status: "off" | "loading" | "ready" | "error", map: Map(code -> metrics), done, total }
 */
export function useRankedMetrics({ enabled, erpUrl, authToken, codes }) {
  const list = enabled ? [...new Set((codes ?? []).filter(Boolean))] : [];
  const key = enabled && list.length ? `${erpUrl}|${authToken}|${list.join(",")}` : "";
  const [state, setState] = useState(OFF);

  useEffect(() => {
    if (!key) return undefined;
    let dead = false;
    const chunks = [];
    for (let i = 0; i < list.length; i += CHUNK) chunks.push(list.slice(i, i + CHUNK));
    const map = new Map();
    let done = 0;
    let failed = false;
    setState({ key, map: new Map(), done: 0, failed: false });
    let next = 0;
    const worker = async () => {
      while (!dead && next < chunks.length) {
        const chunk = chunks[next];
        next += 1;
        try {
          const got = await readCardMetrics({ erpUrl, authToken, codes: chunk });
          got.forEach((v, k) => map.set(k, v));
        } catch {
          failed = true;
        }
        done += chunk.length;
        if (!dead) setState({ key, map: new Map(map), done, failed });
      }
    };
    Promise.all(Array.from({ length: Math.min(AT_ONCE, chunks.length) }, worker)).catch(() => {});
    return () => {
      dead = true;
    };
    // `list` is keyed by its contents in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, erpUrl, authToken]);

  if (!key) return { status: "off", map: OFF.map, done: 0, total: 0 };
  const shown = state.key === key ? state : { ...OFF, key };
  const total = list.length;
  const status = shown.done >= total ? (shown.failed && shown.map.size === 0 ? "error" : "ready") : "loading";
  return { status, map: shown.map, done: Math.min(shown.done, total), total };
}
