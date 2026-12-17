/**
 * The numbers on the Doctor page's cards: ROI against its target, support
 * needed, first support, the one issue to act on, and the last 3 visits with
 * their POB. Read only, in bulk: one request per doctype for a page of doctors
 * (`doctor IN [...]`, checked on production 14 Dec 2026), cached per doctor.
 *
 * Same rules as the doctor detail page: support is each month's
 * custom_total_amount, service every Doctor Service row's service_amount, and
 * ROI till date = support / service (doctorRoi.js).
 * The detail page also narrows rows to the reader's own part of the tree; the
 * card shows what ERP returns to the reader's login.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { cached, makeConn } from "./features/support-report/data/erpClient";
import { askChecked } from "./erpChecked";
import { ROI_LOW, needOf, roiOf, roiText } from "./doctorRoi";
import { initialsOf } from "./doctorRow";
import { PLACE_TYPES, clinicFromAddress } from "./doctorLocations";

const CHUNK = 40;
const DAY = 24 * 60 * 60 * 1000;

// Each list asks for ERP's own count and the rows' names: askChecked needs them
// to see that an answer came back with rows missing (see rows() below).
const SUPPORT_Q = `query CardSupport($f: [DBFilterInput], $first: Int) {
  DoctorSupports(filter: $f, first: $first) { totalCount edges { node { name doctor__name date custom_total_amount } } }
}`;
const SERVICE_Q = `query CardService($f: [DBFilterInput], $first: Int) {
  DoctorServices(filter: $f, first: $first) { totalCount edges { node { name doctor__name service_amount service_date date } } }
}`;
const VISIT_Q = `query CardVisits($f: [DBFilterInput], $first: Int) {
  Events(filter: $f, first: $first) { totalCount edges { node {
    name starts_on status custom_doctor__name
    custom_employee_id { employee_name }
    event_participants { reference_doctype__name reference_docname__name attending custom_visit_time }
  } } }
}`;
const POB_Q = `query CardPobs($f: [DBFilterInput], $first: Int) {
  Quotations(filter: $f, first: $first) { totalCount edges { node { name custom_doctorvisit__name custom_event__name grand_total transaction_date } } }
}`;

// The doctor's geo-tagged clinics and hospitals, for a page of doctors at
// once. REST, not GraphQL: ERP's GraphQL Address has no custom_latitude /
// custom_longitude (checked on production 16 Dec 2026). Only an address with
// a point is read; one without is left off the card (the user, 2026-12-16).
// One row per (address, linked doctor).
const ADDRESS_FIELDS = JSON.stringify([
  "name", "address_title", "address_type", "address_line1", "address_line2", "city", "pincode", "state", "modified",
  "custom_latitude", "custom_longitude",
  "`tabDynamic Link`.link_name as link_name", "`tabDynamic Link`.link_doctype as link_doctype",
]);

async function readGeoAddresses(conn, codes) {
  const filters = JSON.stringify([
    ["Dynamic Link", "link_doctype", "=", "Lead"],
    ["Dynamic Link", "link_name", "in", codes],
    ["address_type", "in", ["Clinic", "Hospital"]], // Clinic and Hospital only (the user, 2026-12-16)
    ["custom_latitude", "is", "set"],
    ["disabled", "=", 0],
  ]);
  const url = `${conn.origin}/api/resource/Address?fields=${encodeURIComponent(ADDRESS_FIELDS)}&filters=${encodeURIComponent(filters)}&limit_page_length=5000`;
  const res = await fetch(url, { headers: { Accept: "application/json", Authorization: conn.authToken } });
  if (!res.ok) throw new Error(`ERP addresses: HTTP ${res.status}`);
  const json = await res.json();
  return Array.isArray(json?.data) ? json.data : [];
}

/** The Address has a real point (custom_latitude / custom_longitude, not 0). */
const hasGeo = (a) => {
  const lat = Number(a?.custom_latitude);
  const lng = Number(a?.custom_longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0 && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const time = (d) => {
  const t = d ? new Date(String(d).slice(0, 10)).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};
const isoDaysAgo = (days) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
const IN = (fieldname, values) => ({ fieldname, operator: "IN", values });

/**
 * One list, checked as the doctor popup's reads are (erpChecked.js): ERP now
 * and then answers with rows missing and no error, and a card then showed a
 * wrong ROI (2 of 40 support reads on production, 17 Dec 2026). A short
 * answer is asked again.
 */
async function rows(conn, query, filter, pick) {
  const data = await askChecked(conn, query, { f: filter, first: 5000 });
  return (pick(data)?.edges ?? []).map((e) => e.node);
}

/** A visit that happened: completed, or an employee stamped as attending. */
function made(ev) {
  if (String(ev?.status ?? "").trim().toLowerCase() === "completed") return true;
  return (ev?.event_participants ?? []).some((p) => {
    if (String(p?.reference_doctype__name ?? "") !== "Employee") return false;
    const a = String(p.attending ?? "").toLowerCase();
    return a === "yes" || a === "1" || Boolean(p.custom_visit_time);
  });
}

function joined(ev) {
  return (ev?.event_participants ?? []).filter((p) => {
    if (String(p?.reference_doctype__name ?? "") !== "Employee") return false;
    const a = String(p.attending ?? "").toLowerCase();
    return a === "yes" || a === "1" || Boolean(p.custom_visit_time);
  }).length > 1;
}

/** "5 yrs ago", "8 mo ago", "3 wk ago", "today". */
export function ago(t, now = Date.now()) {
  if (t == null) return "";
  const days = Math.max(0, Math.floor((now - t) / DAY));
  if (days >= 365) return `${Math.floor(days / 365)} ${Math.floor(days / 365) === 1 ? "yr" : "yrs"} ago`;
  if (days >= 30) return `${Math.floor(days / 30)} mo ago`;
  if (days >= 7) return `${Math.floor(days / 7)} wk ago`;
  return days === 0 ? "today" : `${days} d ago`;
}

/** One doctor's card numbers from its rows. */
export function metricsOf({ support = [], service = [], visits = [], pobs = [] }, now = Date.now()) {
  const supTotal = support.reduce((a, r) => a + num(r.custom_total_amount), 0);
  const svcTotal = service.reduce((a, r) => a + num(r.service_amount), 0);
  // ROI till date: all support over all service (doctorRoi.js).
  const roi = roiOf(supTotal, svcTotal);
  const need = needOf(supTotal, svcTotal);
  const firstT = support.map((r) => time(r.date)).filter((t) => t != null).sort((a, b) => a - b)[0] ?? null;

  const pobByEvent = new Map();
  pobs.forEach((q) => {
    if (q.custom_event__name) pobByEvent.set(q.custom_event__name, (pobByEvent.get(q.custom_event__name) ?? 0) + num(q.grand_total));
  });
  const done = visits
    .filter((v) => made(v) && time(v.starts_on) != null && time(v.starts_on) <= now)
    // Newest first (left on the card): by day, then by the time of day, so
    // two visits on one day keep their real order.
    .sort((a, b) => time(b.starts_on) - time(a.starts_on) || String(b.starts_on ?? "").localeCompare(String(a.starts_on ?? "")));
  // The last 10 visits (the card scrolls through them), newest first.
  const recent = done.slice(0, 10).map((v) => ({
    t: time(v.starts_on),
    who: initialsOf(v.custom_employee_id?.employee_name || "") || "—",
    joint: joined(v),
    pob: pobByEvent.get(v.name) ?? 0,
  }));
  const last3 = recent.slice(0, 3);
  const lastT = done.length ? time(done[0].starts_on) : null;

  // Every issue that applies, most urgent first (the card's tags scroll).
  const issues = [];
  const months = lastT == null ? null : Math.floor((now - lastT) / (30 * DAY));
  const low = roi != null && roi < ROI_LOW;
  if (low) issues.push({ kind: "roi", text: `Low ROI · ${roiText(roi)}` });
  if (lastT == null) issues.push({ kind: "visit", text: "No visit yet" });
  else if (months >= 4) issues.push({ kind: "visit", text: `No visit for ${months} months` });
  if (last3.length && last3.every((v) => !v.pob)) issues.push({ kind: "pob", text: "No POB lately" });
  if (roi != null && !low && need > 0) issues.push({ kind: "below", text: "Below target ROI" });
  const issue = issues[0] ?? null;

  return { roi, need, supTotal, svcTotal, firstT, last3, recent, lastT, issue, issues };
}

/**
 * May this reader see Service and ROI? RBM and above only (grade.js,
 * SERVICE_MIN_RANK; the user, 17 Dec 2026: not BE, not ABM). The same org read
 * the doctor page makes, cached once per login. Unknown reader -> no.
 */
export function readSeesService({ erpUrl, authToken }) {
  const conn = makeConn({ url: erpUrl, token: authToken });
  return cached(conn, "doctor-sees-service", async () => {
    const [{ fetchOrg }, { viewerFromOrg }] = await Promise.all([
      import("./DoctorDetail/lib/source"),
      import("./DoctorDetail/lib/loadDoctor"),
    ]);
    return viewerFromOrg(await fetchOrg(conn)).canSeeService === true;
  }).catch(() => false);
}

/** useState version of readSeesService: false until known. */
export function useSeesService({ erpUrl, authToken }) {
  const [sees, setSees] = useState(false);
  useEffect(() => {
    if (!erpUrl || !authToken) return undefined;
    let alive = true;
    readSeesService({ erpUrl, authToken }).then((v) => { if (alive) setSees(v); });
    return () => { alive = false; };
  }, [erpUrl, authToken]);
  return sees;
}

/** Card numbers for these doctors, cached per doctor: Map(code -> metrics). */
export function readCardMetrics({ erpUrl, authToken, codes }) {
  const conn = makeConn({ url: erpUrl, token: authToken });
  const list = [...new Set(codes.filter(Boolean))].sort();
  return cached(conn, `doctor-card-metrics-7|${list.join(",")}`, async () => {
    const since = isoDaysAgo(730);
    // BE and ABM: no service read at all, so no ROI (below).
    const sees = await readSeesService({ erpUrl, authToken });
    const [support, service, visits, pobs, addresses] = await Promise.all([
      rows(conn, SUPPORT_Q, [IN("doctor", list)], (d) => d.DoctorSupports),
      sees ? rows(conn, SERVICE_Q, [IN("doctor", list)], (d) => d.DoctorServices).catch(() => null) : Promise.resolve(null),
      rows(conn, VISIT_Q, [IN("custom_doctor", list), { fieldname: "starts_on", operator: "GTE", value: since }], (d) => d.Events),
      rows(conn, POB_Q, [IN("custom_doctorvisit", list), { fieldname: "transaction_date", operator: "GTE", value: since }], (d) => d.Quotations).catch(() => []),
      readGeoAddresses(conn, list).catch(() => []),
    ]);
    // Each clinic under every doctor (Lead) it is linked to, newest first.
    const places = new Map();
    const wantedSet = new Set(list);
    [...addresses]
      .sort((a, b) => String(b.modified ?? "").localeCompare(String(a.modified ?? "")))
      .forEach((a) => {
        const type = String(a?.address_type ?? "").trim();
        if (!PLACE_TYPES.test(type)) return;
        // Only a geo-tagged clinic shows on the card; one without a point is
        // left out (the user, 2026-12-16).
        if (!hasGeo(a)) return;
        const c = clinicFromAddress({ ...a, address_type: type.charAt(0) + type.slice(1).toLowerCase() });
        const code = a?.link_name;
        if (!wantedSet.has(code) || (a.link_doctype && a.link_doctype !== "Lead")) return;
        if (!places.has(code)) places.set(code, []);
        const mine = places.get(code);
        if (!mine.some((x) => x.name === c.name)) mine.push({ name: c.name, kind: c.kind });
      });
    const by = (arr, key) => {
      const m = new Map();
      (arr ?? []).forEach((r) => {
        const k = r?.[key];
        if (!k) return;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(r);
      });
      return m;
    };
    const sup = by(support, "doctor__name");
    const svc = by(service, "doctor__name");
    const vis = by(visits, "custom_doctor__name");
    const pob = by(pobs, "custom_doctorvisit__name");
    const out = new Map();
    list.forEach((code) => {
      const m = { ...metricsOf({ support: sup.get(code), service: svc.get(code), visits: vis.get(code), pobs: pob.get(code) }), clinics: places.get(code) ?? [] };
      if (service == null) {
        // A login that may not read service (or a BE / ABM) gets no ROI rather than a wrong one.
        const issues = m.issues.filter((x) => x.kind !== "roi" && x.kind !== "below");
        out.set(code, { ...m, roi: null, need: 0, issues, issue: issues[0] ?? null, noService: true });
      } else out.set(code, m);
    });
    return out;
  });
}

/**
 * The cards' numbers, loaded for the doctors on screen in chunks of 40.
 *   -> Map(code -> metrics | "loading" | "error")
 */
export function useCardMetrics({ enabled, erpUrl, authToken, codes }) {
  const [map, setMap] = useState(() => new Map());
  const asked = useRef(new Set());
  // Results arrive after the page asks for more; only an unmount drops them.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const key = enabled ? `${erpUrl}|${authToken}` : "";
  const prevKey = useRef(key);
  if (prevKey.current !== key) {
    prevKey.current = key;
    asked.current = new Set();
  }
  const wanted = useMemo(() => [...new Set((codes ?? []).filter(Boolean))], [codes]);
  const wantedKey = wanted.join(",");

  useEffect(() => {
    if (!key) return undefined;
    const missing = wanted.filter((c) => !asked.current.has(c));
    if (!missing.length) return undefined;
    missing.forEach((c) => asked.current.add(c));
    for (let i = 0; i < missing.length; i += CHUNK) {
      const chunk = missing.slice(i, i + CHUNK);
      readCardMetrics({ erpUrl, authToken, codes: chunk })
        .then((got) => {
          if (!mounted.current) return;
          setMap((m) => {
            const next = new Map(m);
            got.forEach((v, k) => next.set(k, v));
            return next;
          });
        })
        .catch((e) => {
          console.warn(`[DoctorList] card numbers: ${String(e?.message ?? e).slice(0, 200)}`);
          chunk.forEach((c) => asked.current.delete(c));
          if (!mounted.current) return;
          setMap((m) => {
            const next = new Map(m);
            chunk.forEach((c) => next.set(c, "error"));
            return next;
          });
        });
    }
    return undefined;
    // `wanted` is keyed by its contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wantedKey]);

  return map;
}
