"use client";

/**
 * Every ERP read the doctor detail makes, as ONE plain async function over a
 * GraphQL connection (see source.js).
 *
 * Two waves, as before. Wave one is the org (who is reading, and everyone under
 * them) alongside the six doctor reads, all fired together. Wave two is purely
 * local now: the rows are narrowed to the reader's span and the visit rows'
 * employee ids are turned into roles and departments from the org already in
 * hand — no second trip to ERP.
 *
 * Every read fails ON ITS OWN. A refused or broken read empties its own panel
 * and names itself in `errors` / `denied`; it never takes the rest of the page
 * with it. Only a missing connection is fatal.
 *
 * Nothing is bounded by the selected period: the chart's window is the last
 * twelve months of anything on record, and a doctor's whole history is a few
 * hundred rows at the outside, so it is read whole and filtered in the browser.
 */

import { ladderRole, parseDepartment, rolePrefix } from "./erp";
import { SERVICE_MIN_RANK, gradeRank } from "./grade";
import { dataFloor } from "./analytics";
import {
  fetchAddresses, fetchLead, fetchOrg, fetchPobs, fetchServices, fetchSupport, fetchVisits,
} from "./source";
import {
  deriveClinics, deriveDoctor, deriveNotes, derivePharmacies, derivePobs,
  deriveServices, deriveSupport, deriveVisits, eventOwnerIndex, seatDepartments, normalizeRow, UNASSIGNED,
} from "./derive";
import { FEATURES } from "./features";
import { resolveScopeFromOrg, scopeLeadCoverage, scopeRawRows } from "./scope";

const EMPTY = Object.freeze([]);

/** The doctor id and the bound row, from whatever a page bound. */
export function readDoctorInput(doctorInput) {
  const bound = typeof doctorInput === "string" ? null : normalizeRow(doctorInput);
  const doctorId = typeof doctorInput === "string"
    ? (doctorInput.trim() || null)
    : (bound?.name ?? bound?.id ?? null);
  return { bound, doctorId };
}

/** What the page shows before anything has landed. */
export function emptyData(doctorId, bound) {
  return {
    doctorId,
    loading: !!doctorId,
    ready: false,
    fatal: null,
    scope: "user",
    endpoint: null,
    viewer: null,
    span: null,
    scoped: false,
    canSeeService: false,
    // The bound row paints the hero before any read lands.
    doctor: doctorId ? deriveDoctor(null, bound, doctorId) : null,
    support: EMPTY, service: EMPTY, pobs: EMPTY, visits: EMPTY, notes: EMPTY,
    clinics: EMPTY, pharmacies: EMPTY,
    errors: {}, denied: {},
  };
}

/**
 * WHO is reading, from the org. The token names a User; the Employee keyed to
 * that User names the seat. `user_id`, never `company_email` — field staff
 * routinely have that empty. ERP hands a login on to replacements, so where
 * several rows share it the Active one wins.
 *
 * Unresolved is the LEAST privileged reader: no row, no service figures.
 */
export function viewerFromOrg(org) {
  const email = String(org?.email ?? "").trim() || null;
  const mine = email ? (org?.rows ?? []).filter((r) => String(r.user_id ?? "").toLowerCase() === email.toLowerCase()) : [];
  const row = mine.find((r) => r.status === "Active") ?? mine[0] ?? null;
  const roleId = row?.custom_role_profile ?? row?.role_id ?? null;
  const rank = gradeRank({ roleId, designation: row?.designation });
  return {
    email,
    employee: row?.name ?? null,
    employeeName: row?.employee_name ?? null,
    designation: row?.designation ?? null,
    roleId,
    role: rolePrefix(roleId) ?? null,
    rank,
    division: parseDepartment(row?.department).division,
    hq: row?.fsl_hq ?? row?.custom_territory ?? null,
    canSeeService: rank >= SERVICE_MIN_RANK,
    row,
    resolved: !!row,
  };
}

/** Employee id -> { role, department, … } for the visit rows, from the org. */
function employeeIndex(org) {
  const byId = new Map();
  for (const row of org?.rows ?? []) {
    const roleId = row.custom_role_profile ?? row.role_id ?? null;
    const department = parseDepartment(row.department);
    byId.set(row.name, {
      employee: row.name,
      name: row.employee_name,
      role: ladderRole(roleId, row.designation),
      roleId,
      division: department.division,
      department: department.label,
      hq: row.fsl_hq ?? row.custom_territory ?? null,
    });
  }
  return { byId };
}

/**
 * Read everything for one doctor.
 *
 * `isStale()` is checked at every await boundary so a page that has been
 * pointed at another doctor — or unmounted — never paints the old one's rows.
 */
export async function loadDoctorData(
  { conn, doctorId, bound, employee, roleProfile, pobLimit = 500 },
  isStale = () => false
) {
  const errors = {};
  const denied = {};
  // 403-shaped answers are a permission, not a bug: a Retry will never fix them.
  const run = async (name, promise, fallback) => {
    try {
      return await promise;
    } catch (error) {
      if (/permission|not permitted|403|forbidden/i.test(String(error?.message ?? ""))) denied[name] = true;
      else errors[name] = true;
      console.warn(`[doctor-detail] ${name} failed:`, error);
      return fallback;
    }
  };

  const org = await run("org", fetchOrg(conn), null);
  if (isStale()) return null;
  const viewer = viewerFromOrg(org);
  const canSeeService = viewer.canSeeService;

  const first = Math.max(1, Math.min(1000, Number(pobLimit) || 500));
  /*
   * ONLY THE CURRENT FINANCIAL YEAR — from 1 April — is read. The dated reads
   * ask ERP for that window; everything is cut again below after deriving,
   * which also covers Doctor Service (its service_date can be null, so it is
   * read whole and cut here) and the notes, which arrive on the Lead.
   */
  const floor = dataFloor();
  const f = new Date(floor);
  const since = f.getFullYear() + "-" + String(f.getMonth() + 1).padStart(2, "0") + "-01";
  const inFy = (rows) => (rows ?? []).filter((r) => r?.t != null && r.t >= floor);
  const [span, lead, supportAll, serviceAll, addressRaw, pobAll, visitAll] = await Promise.all([
    run("scope", resolveScopeFromOrg(viewer.row, org ?? {}, { employee, roleProfile }), null),
    run("lead", fetchLead(conn, doctorId), null),
    run("support", fetchSupport(conn, doctorId, since), { totals: [], items: [] }),
    // Never even asked for a reader who may not see it.
    FEATURES.service && canSeeService ? run("service", fetchServices(conn, doctorId), EMPTY) : Promise.resolve(EMPTY),
    // Switched off for now (lib/features.js) — not even asked for.
    FEATURES.clinics ? run("addresses", fetchAddresses(conn, doctorId), EMPTY) : Promise.resolve(EMPTY),
    FEATURES.pobs ? run("pobs", fetchPobs(conn, doctorId, first, since), EMPTY) : Promise.resolve(EMPTY),
    run("visits", fetchVisits(conn, doctorId, since), EMPTY),
  ]);
  if (isStale()) return null;

  // Narrowed HERE, on the raw rows, so every total and every chart series below
  // is computed over the reader's own rows and nothing else.
  const { support: supportRaw, service: serviceRaw, pobs: pobRaw, visits: visitRaw } =
    scopeRawRows(span, { support: supportAll, service: seatDepartments(serviceAll, org?.seats), pobs: pobAll, visits: visitAll });

  const visits = inFy(deriveVisits(visitRaw, employeeIndex(org)));
  const pobs = inFy(derivePobs(pobRaw, eventOwnerIndex(visits)));
  const support = inFy(deriveSupport(supportRaw));
  const service = inFy(deriveServices(serviceRaw));

  // The doctor's departments, HQs and covering reps, cut to the reader's team
  // the same way the rows were — see scopeLeadCoverage. A division the doctor
  // has and the reader's OWN (already scoped) rows fall under stays too, so a
  // teammate's real visit is never dropped just because the Lead's coverage
  // table does not list that pairing.
  const full = deriveDoctor(lead, bound, doctorId);
  const doctor = deriveDoctor(scopeLeadCoverage(lead, span), bound, doctorId);
  const ownDivs = new Set([...visits, ...pobs, ...service, ...support].map((r) => r?.div).filter(Boolean));
  const extra = (full.divisions ?? []).filter((d) => ownDivs.has(d.key) && !doctor.divisions.some((x) => x.key === d.key));
  /*
   * PAST departments: support or service booked under a department the Lead no
   * longer lists. DR-52859 is Vasco-only on the Lead today, yet its 2024-25
   * support is half Elbrit Karnataka. Without a row of its own that money was in
   * the totals and the activity feed but in no table row, chart page or filter.
   * Only support and service count here: they carry the department ERP booked
   * them under. A visit's (and so a POB's) department is the employee's HR
   * bucket, and an SM's is "Sales", which is no sales department at all.
   * `past` keeps them off the hero's chips, which say who covers the doctor NOW.
   */
  const known = new Set([...doctor.divisions, ...extra].map((d) => d.key));
  const past = new Map();
  [...support, ...service].forEach((r) => {
    if (!r?.div || r.div === UNASSIGNED || known.has(r.div)) return;
    const entry = past.get(r.div) ?? { key: r.div, labels: new Set() };
    if (r.dept) entry.labels.add(r.dept);
    past.set(r.div, entry);
  });
  const pastDivs = [...past.values()].map(({ key, labels }) => {
    const { division, region } = labels.size === 1 ? parseDepartment([...labels][0]) : { division: null, region: null };
    // One department name when every row agrees on it, the division alone when
    // they span regions -- the same rule deriveDoctor applies to the Lead's rows.
    return { key, label: region && division ? division + " " + region : (division ?? key), division: division ?? key, region, department: null, past: true };
  });
  if (extra.length || pastDivs.length) {
    doctor.divisions = [...doctor.divisions, ...extra, ...pastDivs];
    doctor.divs = doctor.divisions.map((d) => d.key);
  }
  // The division x HQ pairings the reader may see, as the popup's Coverage
  // rows. The calendar's doctor list does not carry the child table, so the
  // popup takes them from here rather than from the card (DoctorCard's
  // readRoleRows did the same off its own row).
  const coverageSeen = new Set();
  doctor.coverage = [];
  (scopeLeadCoverage(lead, span)?.custom_role_profile ?? []).forEach((entry) => {
    const department = String(entry?.department__name ?? entry?.department ?? "")
      .trim().replace(/\s+-\s+[A-Za-z]{2,8}$/, "").trim();
    const hq = entry?.hq__name ?? entry?.hq ?? null;
    if (!department && !hq) return;
    const key = hq + "|" + department;
    if (coverageSeen.has(key)) return;
    coverageSeen.add(key);
    doctor.coverage.push({ department, hq });
  });

  return {
    doctorId,
    loading: false,
    ready: true,
    fatal: null,
    scope: "user",
    // WHICH ERP answered. A UAT front end reading production is invisible
    // otherwise, and that is how permission fixes land on the wrong instance.
    endpoint: conn.endpointUrl,
    viewer,
    span,
    // False means we could not establish WHAT this reader covers, so every
    // scoped panel is empty on purpose — and the page says so.
    scoped: !!span?.resolved,
    canSeeService,
    doctor,
    support,
    service,
    pobs,
    visits,
    notes: inFy(deriveNotes(lead)),
    clinics: FEATURES.clinics ? deriveClinics(addressRaw, doctor) : EMPTY,
    pharmacies: FEATURES.pharmacies ? derivePharmacies(pobs) : EMPTY,
    errors,
    denied,
  };
}
