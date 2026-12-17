"use client";

import { cached, makeConn } from "@calendar/components/doctor-peek/lib/erpClient";
import { fetchOrg } from "@calendar/components/doctor-peek/lib/source";
import { T, toNumber } from "@calendar/components/doctor-peek/lib/format";
import { erpList } from "@calendar/components/doctor-peek/lib/erp";
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

/* The figures on a Team plan card -- ROI, support needed, first support, the
   last visits and their POB -- read for a PAGE of doctors at once.

   The doctor popup reads one doctor in four queries; forty cards that way
   would be 160 round trips. Here each doctype is asked once for the whole
   page with `doctor in [...]`, with the reader's own token, so ERP's
   permissions (Private visit events included) decide what comes back, as in
   the popup.

   WHY REST AND NOT GRAPHQL, like the popup: frappe_graphql does not honour
   the IN operator -- on Doctor Support and Doctor Service it answers 0 rows
   even for one id, and on Event it drops the filter and answers every event
   the reader may see (checked on live ERP, Dec 2026). Frappe REST takes `in`
   and answers a page of 40 doctors in ~0.1-0.3 s per doctype.

   A child-table column INNER JOINs its parent, so a parent with no child row
   would vanish from a joined read. Support and Event are therefore each read
   twice: the parents, and their child rows, joined here by document name.

   Raw rows are kept per doctor; cutting them to the card's seat (department +
   HQ) happens in summariseStats (lib/calendar/doctorPlan.js), so one doctor on
   two seats reads right on both. */

const SINCE_YEARS = 3;
const PAGE = 40;
const PARALLEL = 3;

const sinceDate = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - SINCE_YEARS);
  return d.toISOString().slice(0, 10);
};

const conn = () => makeConn({ url: AUTH_CONFIG.erpUrl, token: AUTH_CONFIG.authToken });

// One list read of the whole page; limit 0 is "no limit" in Frappe.
const list = (doctype, fields, filters) => erpList(doctype, { fields, filters, limit: 0 });

// A read that fails leaves its part empty rather than sinking the page: a
// card with visits but no ROI is still worth showing.
const safe = (promise, label) =>
  promise.catch((error) => {
    console.error(`Doctor plan: ${label} could not be read`, error);
    return null;
  });

const byName = (rows) => {
  const map = new Map();
  (rows ?? []).forEach((row) => {
    if (!map.has(row.name)) map.set(row.name, []);
    map.get(row.name).push(row);
  });
  return map;
};

let seatMap = null; // Role Profile -> { department, hq }, from the org read
const done = new Map(); // doctor id -> raw, for the session

/** ids -> Map(id -> raw) for those doctors. */
async function readPage(ids) {
  const since = sinceDate();
  const supportFilter = [["doctor", "in", ids], ["date", ">=", since]];
  const visitFilter = [["custom_doctor", "in", ids], ["starts_on", ">=", since]];
  const [months, items, services, events, staff, pobs, org] = await Promise.all([
    safe(list("Doctor Support", ["name", "doctor", "date", "custom_total_amount"], supportFilter), "support"),
    safe(
      list("Doctor Support", ["name", "item_table.amount", "item_table.custom_department", "item_table.custom_hq"], supportFilter),
      "support items"
    ),
    safe(
      list(
        "Doctor Service",
        ["doctor", "service_amount", "service_date", "date", "hq", "department", "role_profile"],
        [["doctor", "in", ids]]
      ),
      "service"
    ),
    safe(
      list("Event", ["name", "custom_doctor", "starts_on", "status", "custom_role_profile", "custom_employee_id"], visitFilter),
      "visits"
    ),
    safe(
      list(
        "Event",
        [
          "name",
          "event_participants.reference_doctype",
          "event_participants.reference_docname",
          "event_participants.attending",
          "event_participants.custom_visit_time",
          "event_participants.custom_role_profile",
        ],
        visitFilter
      ),
      "visit staff"
    ),
    safe(
      list(
        "Quotation",
        ["custom_event", "custom_doctorvisit", "grand_total"],
        [
          ["custom_doctorvisit", "in", ids],
          ["transaction_date", ">=", since],
        ]
      ),
      "POB"
    ),
    safe(fetchOrg(conn()), "seats"),
  ]);
  if (org?.seats) seatMap = org.seats;

  const out = new Map(
    ids.map((id) => [id, { support: [], service: [], visits: [], pob: new Map(), ok: !!(months && services) }])
  );
  const at = (id) => out.get(String(id));

  // A month with an item split is counted by item (each carries its own
  // department and HQ); a month without one by its total.
  const split = byName(items);
  (months ?? []).forEach((month) => {
    const row = at(month.doctor);
    const t = T(month.date);
    if (!row || t == null) return;
    const parts = split.get(month.name);
    if (!parts?.length) {
      row.support.push({ t, amt: toNumber(month.custom_total_amount), dept: null, hq: null });
      return;
    }
    parts.forEach((item) =>
      row.support.push({ t, amt: toNumber(item.amount), dept: item.custom_department ?? null, hq: item.custom_hq ?? null })
    );
  });

  // A service's department is its seat's (derive.js seatDepartments).
  (services ?? []).forEach((r) => {
    const row = at(r.doctor);
    const t = T(r.service_date ?? r.date);
    if (!row || t == null) return;
    const dept = seatMap?.get?.(r.role_profile)?.department ?? r.department ?? null;
    row.service.push({ t, amt: toNumber(r.service_amount), dept, hq: r.hq ?? null });
  });

  (pobs ?? []).forEach((q) => {
    const row = at(q.custom_doctorvisit);
    if (!row || !q.custom_event) return;
    row.pob.set(q.custom_event, (row.pob.get(q.custom_event) ?? 0) + toNumber(q.grand_total));
  });

  // A visit was MADE when the event is Completed or an employee on it is
  // stamped attending (derive.js readAttendance).
  const people = byName(staff);
  (events ?? []).forEach((ev) => {
    const row = at(ev.custom_doctor);
    const t = T(ev.starts_on);
    if (!row || t == null) return;
    const team = (people.get(ev.name) ?? []).filter((p) => p.reference_doctype === "Employee");
    const made =
      String(ev.status ?? "").toLowerCase() === "completed" ||
      team.some((p) => String(p.attending ?? "").toLowerCase() === "yes" || p.custom_visit_time);
    if (!made) return;
    const who = team.map((p) => p.reference_docname).filter(Boolean);
    row.visits.push({
      id: ev.name,
      t,
      seats: [ev.custom_role_profile, ...team.map((p) => p.custom_role_profile)].filter(Boolean),
      staff: who.length ? who : [ev.custom_employee_id].filter(Boolean),
    });
  });
  out.forEach((row) => row.visits.sort((a, b) => b.t - a.t));
  return out;
}

/** A seat's department and HQ, once the first page is read. */
export function seatInfo(seat) {
  return seatMap?.get?.(seat) ?? null;
}

/** The raw figures for `ids`, reading only the ones not read yet: pages of
    PAGE, PARALLEL at a time, in the order given (the cards on screen first);
    onPage after each page lands. */
export async function loadDoctorStats(ids, onPage) {
  const want = [...new Set(ids.map(String))].filter((id) => !done.has(id));
  const pages = [];
  for (let i = 0; i < want.length; i += PAGE) pages.push(want.slice(i, i + PAGE));
  let next = 0;
  const worker = async () => {
    while (next < pages.length) {
      const page = pages[next++];
      const got = await cached(conn(), `doctor-plan:${page.join(",")}`, () => readPage(page));
      got.forEach((raw, id) => done.set(id, raw));
      onPage?.();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, pages.length) }, worker));
  return new Map(ids.map((id) => [String(id), done.get(String(id))]));
}

export function peekDoctorStats(id) {
  return done.get(String(id));
}
