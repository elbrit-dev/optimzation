/**
 * The speciality plan behind the doctor list's chips: how many doctors of each
 * speciality the reader's SEAT is allotted. Read only.
 *
 * Where it lives in ERP (checked on production, 12 Dec 2026):
 *   Role Profile (a seat)  .custom_department    -> Department
 *   Department             .custom_template      -> a template Department
 *                                                  (custom_is_template = 1)
 *   template Department    .custom_specialty_template rows
 *                                                  (Department Template Specialty:
 *                                                   specialty -> Specialty, count)
 *   Role Profile           .parent_role_profile  -> the seat above (the tree)
 *   Role Profile           .custom_role_template = "Sales - BE" for a BE seat
 *
 * A department's OWN custom_specialty_template rows, when it has any, replace
 * its template's rows entirely (the department differs from the template in
 * specialities or counts). Only a department with an empty table uses the
 * template's.
 *
 * The counts are PER BE SEAT. A seat's allotment is the sum of the template
 * counts of every BE seat at or below it, each BE using its own department's
 * template. Vacant seats count: the allotment belongs to the seat, not to
 * whoever sits in it.
 *
 * REST, not GraphQL: on 12 Dec 2026 the GraphQL schema did not yet know these
 * custom fields ("Cannot query field custom_template on type Department").
 * A login that may not read Role Profile or Department simply gets no plan,
 * and the chips show plain counts as before.
 */

import { cached } from "./features/support-report/data/erpClient";

const BE_TEMPLATE = "Sales - BE";

const key = (s) => String(s ?? "").trim().toLowerCase();

async function restList(conn, doctype, params) {
  const q = new URLSearchParams({ limit_page_length: "10000", ...params });
  const res = await fetch(`${conn.origin}/api/resource/${encodeURIComponent(doctype)}?${q}`, {
    headers: { Accept: "application/json", Authorization: conn.authToken },
  });
  if (!res.ok) throw new Error(`${doctype}: ${res.status}`);
  const json = await res.json();
  return Array.isArray(json?.data) ? json.data : [];
}

/**
 * Everything the plan needs, once per login:
 *   seats:    name -> { department, parent, be }
 *   children: name -> [seat names directly below]
 *   deptPlan: department -> Map(specialityKey -> { name, count }) | undefined
 */
export function readSpecialtyPlan(conn) {
  return cached(conn, "doctor-speciality-plan", async () => {
    const [seatRows, deptRows, templateRows] = await Promise.all([
      restList(conn, "Role Profile", {
        fields: JSON.stringify(["name", "custom_department", "parent_role_profile", "custom_role_template"]),
      }),
      restList(conn, "Department", {
        fields: JSON.stringify(["name", "custom_template", "custom_is_template"]),
      }),
      // Every department's own rows, templates and ordinary ones alike.
      restList(conn, "Department", {
        fields: JSON.stringify(["name", "custom_specialty_template.specialty", "custom_specialty_template.count"]),
      }),
    ]);

    // department name -> its own rows (a template's, or a department's own)
    const ownRows = new Map();
    for (const r of templateRows) {
      if (!r?.specialty) continue;
      const t = ownRows.get(r.name) ?? new Map();
      const k = key(r.specialty);
      const prev = t.get(k);
      t.set(k, { name: r.specialty, count: (prev?.count ?? 0) + (Number(r.count) || 0) });
      ownRows.set(r.name, t);
    }

    // A department's OWN table wins whole when it has rows (e.g. CND Chennai
    // with its own specialities or counts); only an empty one falls back to
    // its template's table.
    const deptPlan = new Map();
    for (const d of deptRows) {
      const own = ownRows.get(d.name);
      const t = own ?? (d.custom_template ? ownRows.get(d.custom_template) : undefined);
      if (t) deptPlan.set(d.name, t);
    }

    const seats = new Map();
    const children = new Map();
    for (const s of seatRows) {
      if (!s?.name) continue;
      const be = s.custom_role_template
        ? s.custom_role_template === BE_TEMPLATE
        : /^BE\d*-/i.test(s.name);
      seats.set(s.name, { department: s.custom_department || "", parent: s.parent_role_profile || "", be });
      if (s.parent_role_profile) {
        const list = children.get(s.parent_role_profile) ?? [];
        list.push(s.name);
        children.set(s.parent_role_profile, list);
      }
    }
    return { seats, children, deptPlan };
  });
}

/**
 * The allotment for one seat: { total, bySpec: Map(specialityKey -> { name,
 * count }), beSeats } or null when the seat is unknown or has no planned BE
 * seat at or below it.
 */
export function planForSeat(plan, seat) {
  if (!plan || !seat || !plan.seats.has(seat)) return null;
  const bySpec = new Map();
  let total = 0;
  let beSeats = 0;
  const seen = new Set();
  const queue = [seat];
  while (queue.length) {
    const s = queue.shift();
    if (seen.has(s)) continue;
    seen.add(s);
    const row = plan.seats.get(s);
    const t = row?.be ? plan.deptPlan.get(row.department) : null;
    if (t) {
      beSeats += 1;
      for (const [k, v] of t) {
        const prev = bySpec.get(k);
        bySpec.set(k, { name: prev?.name ?? v.name, count: (prev?.count ?? 0) + v.count });
        total += v.count;
      }
    }
    for (const c of plan.children.get(s) ?? []) queue.push(c);
  }
  return beSeats ? { total, bySpec, beSeats } : null;
}

/**
 * The chips with their plan: "All" first, then the planned specialities
 * (most allotted first), then the ones outside the plan (flagged). Without a
 * plan, the counts as they were.
 *   item: { value, count, allot | null, state: ok|low|over|zero|flag|plain }
 */
export function chipsWithPlan(items, allotment) {
  if (!allotment) return items.map((x) => ({ ...x, allot: null, state: "plain" }));
  const have = new Map(items.map((x) => [key(x.value), x]));
  const planned = [...allotment.bySpec.entries()]
    .map(([k, v]) => {
      const got = have.get(k);
      const count = got?.count ?? 0;
      const state = count === 0 ? "zero" : count === v.count ? "ok" : count < v.count ? "low" : "over";
      return { value: got?.value ?? v.name, count, allot: v.count, state };
    })
    .sort((a, b) => b.allot - a.allot || b.count - a.count || a.value.localeCompare(b.value));
  const extra = items
    .filter((x) => !allotment.bySpec.has(key(x.value)))
    .map((x) => ({ ...x, allot: null, state: "flag" }));
  return [...planned, ...extra];
}
