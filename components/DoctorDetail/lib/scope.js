"use client";

/**
 * WHAT THIS VIEWER IS ALLOWED TO COUNT.
 *
 * Every fact this page shows about a doctor is stamped with a ROLE PROFILE —
 * the seat that produced it, not the person:
 *
 *   support   `Support Items.custom_role_profile`      (+ custom_department / custom_hq)
 *   visits    `Event Participants.custom_role_profile` (+ the Event's own custom_*)
 *   service   `Doctor Service.department` / `.hq`      (role_profile is OFTEN EMPTY)
 *   POB       nothing of its own — INHERITED from its visit, see below
 *
 * POB IS THE ODD ONE. A Quotation carries no seat, no employee and no
 * department; `Quotation Item`'s only custom fields are GST columns. Its one
 * honest link is `custom_event` -> the doctor visit -> that visit's seat, and
 * every doctor-linked Quotation in ERP does carry it. So a POB is scoped by the
 * visit it was raised on, never by `owner` — owner is routinely an admin or an
 * integration account and says nothing about whose call it was.
 *
 * The attributed order lines on `Sales Order Item` are deliberately NOT read
 * here. They carry doctor, seat, department and HQ and would be the easier
 * source, but order and invoice documents are out of bounds for this page.
 *
 * A POB raised straight from the doctor page has no event at all and stays
 * unattributed — it reaches nobody once scoping is on. That is a gap in the
 * capture flow, not something to paper over by showing it to everyone.
 *
 * A doctor is routinely covered by several seats across several divisions —
 * DR-6879 is worked by BE5-ELBR-MY-MAN (Elbrit Mysore) AND BE7-AURA-KA-MAN
 * (Aura & Proxima Karnataka), both out of HQ-Mangalore. Showing a reader the
 * whole row set would hand an Elbrit Mysore BE the Aura numbers for the same
 * doctor. So the page counts only the rows whose seat falls inside the
 * reader's own span of control.
 *
 * ONE RULE COVERS EVERY GRADE. The span is the reader's own subtree in the
 * reporting hierarchy, and every grade's stated rule falls out of it:
 *
 *   BE    subtree is just them            -> their one HQ
 *   ABM   subtree is their BEs            -> the HQs THEY hold, not the
 *                                            division's whole HQ list
 *   RBM   subtree is their ABMs + BEs     -> their division
 *   SM    subtree is their RBMs downward  -> every division under them, which
 *   ZSM                                      is 1, 2 or 3 of them, never the
 *                                            ones they do not carry
 *
 * There is no per-grade branch anywhere below. Adding one is how the rules
 * drift apart.
 *
 * ------------------------------------------------------------------ WHY THE
 * TREE IS WALKED ON `Employee.reports_to` AND NOT THE OBVIOUS ALTERNATIVES
 *
 * Three other routes look right in ERP and are all wrong:
 *
 *   `Employee.lft`/`rgt`   — the nested set is STALE. E00494 (RBM-CND-CH-CHE)
 *     sits at 184..243 while the manager it reports to, E00006, sits at
 *     189..332; E01053 reports to the same manager from 685..720. A containment
 *     test on those numbers silently returns the wrong people, which is the
 *     worst possible failure for a permission boundary.
 *
 *   `Role Profile.lft`/`rgt` — never maintained at all; every row reads 0/0.
 *
 *   `Role Profile.custom_employee_id` — the seat's back-link to its holder goes
 *     stale on transfer. RBM-AURA-KA-MYS carries NULL for both its employee and
 *     its department, while Employee E01283 correctly names that seat and
 *     carries the department. Read the seat and you lose a whole region; read
 *     the Employee and you do not.
 *
 * `reports_to` is the one link maintained on every move, so it is the only one
 * trusted here. `Role Profile.parent_role_profile` agrees with it and is used
 * ONLY to fill gaps.
 *
 * ------------------------------------------------------------------ WHY THE
 * DEPARTMENT COMES OFF THE SUBTREE AND NEVER OFF THE READER'S OWN ROW
 *
 * An SM or ZSM has `department = "Sales - ELPL"` on their Employee row and
 * `custom_department = null` on their Role Profile. "Sales - ELPL" is a holding
 * bucket, not a division — filtering by it matches nothing. Their real
 * divisions are only discoverable from the RBMs beneath them: E00010's seat is
 * SM-ELB_AURA_KA, and the four RBMs under it name Elbrit Coimbatore, Elbrit
 * Trichy, Elbrit Chennai and Aura & Proxima Karnataka. That is the correction
 * this module exists to make.
 *
 * Vacant seats (`V…` employee ids) are deliberately KEPT. Doctor Service rows
 * are written against them — `by: "V02016"` — so dropping them loses real
 * spend.
 *
 * Left staff are not walked, and do not need to be: their rows are stamped with
 * the SEAT, and the seat is still held by whoever replaced them. Filtering on
 * role profile rather than on employee is what makes a predecessor's POB still
 * count for the person sitting in that chair today.
 */

import { erpList } from "./erp";
import { ADMIN_MIN_RANK, SERVICE_MIN_RANK, gradeRank } from "./grade";

/** Employee columns the span is built from. Nothing here is optional. */
const SPAN_FIELDS = [
  "name", "employee_name", "designation", "status",
  "custom_role_profile", "role_id",
  "department", "fsl_hq", "custom_territory", "reports_to",
];

/**
 * A Frappe `in` filter travels in the QUERY STRING, so the list cannot grow
 * without bound. A ZSM's level can run to ~90 direct reports; 50 ids per
 * request keeps every URL comfortably inside the limit.
 */
const IN_CHUNK = 50;

/** Depth guard. The real ladder is BE -> ABM -> RBM -> SM -> ZSM -> GM -> CEO. */
const MAX_DEPTH = 10;

const clean = (value) => {
  const text = String(value ?? "").trim();
  return text ? text : null;
};

/**
 * One (department, HQ) pairing as a key. PAIRS, never a department list crossed
 * with an HQ list: an SM over CND Chennai and Elbrit Kerala works HQ-Chennai
 * and HQ-Kochi, and crossing the two would hand him "Elbrit Kerala at
 * HQ-Chennai" — a combination nobody on his team works.
 */
export const pairKey = (department, hq) =>
  String(department ?? "").replace(/\s*-\s*[A-Z]{2,6}\s*$/, "").trim().toLowerCase() + "|" + String(hq ?? "").trim();

/**
 * The seat a row holds — `custom_role_profile` ONLY. `role_id` is never read:
 * it is not maintained on promotion or transfer. E00499 (Kamal D) moved from
 * ABM4-CND-CH-CHE to RBM2-ELBR-CH-CHE and kept the old seat in `role_id`.
 */
const seatOf = (row) => clean(row?.custom_role_profile);

/**
 * Does this row still speak for a place in the team?
 *
 * `reports_to` on people who have gone is NOT cleaned up when their manager
 * moves. After Kamal D's promotion to RBM Elbrit Chennai, a Left CND BE
 * (E00550) and a seatless vacant record (V01773, old role_id BE1-CND-CH-CHE)
 * still reported to him. Both said "CND Chennai", which put his OLD division
 * back in his span. So:
 *   - Active          -> counts;
 *   - anything else   -> counts only while it holds a seat that is still an
 *                        EMPTY CHAIR — the vacant seats Doctor Service rows are
 *                        written against (see header). With the whole org in
 *                        hand (`activeSeats`), a seat an Active employee now
 *                        holds is not empty: on prod 92 of 146 non-active seat
 *                        holders are leftovers like that, e.g. V01686 still on
 *                        BE2-AURA-KA-BAN under Vasco ABM E00906 while E01351
 *                        actually holds that seat under an Aura ABM.
 * Left people's rows are stamped with the seat, which whoever holds it now
 * still carries, so nothing real is lost. The walk still passes THROUGH such
 * rows, so anyone active beneath them stays.
 */
export function holdsPlace(row, activeSeats = null) {
  const status = String(row?.status ?? "Active").trim().toLowerCase();
  if (!status || status === "active") return true;
  const seat = seatOf(row);
  if (!seat) return false;
  return !activeSeats || !activeSeats.has(seat);
}

const isBucket = (department) => /^sales\s*-/i.test(String(department ?? ""));

/**
 * The (department, HQ) pairs one person contributes. THE SEAT LEADS: a
 * promotion or department move updates the Role Profile, and the Employee's own
 * `department` can lag. Where the seat names a department, that is the
 * division; the Employee's HQ is added only when its department agrees with the
 * seat's (same division, a second HQ really held — E00102 on ABM2-ELBR-CO-ERO
 * sits at HQ-Erode by seat and HQ-Salem by Employee). Where the seat is silent
 * (every SM/ZSM seat), the Employee row answers.
 */
function personPairs(row, seats) {
  const info = seats?.get?.(seatOf(row)) ?? null;
  const seatDept = info?.department && !isBucket(info.department) ? info.department : null;
  const seatHq = info?.hq ?? null;
  const ownDept = clean(row?.department);
  const ownHq = clean(row?.fsl_hq) ?? clean(row?.custom_territory);

  if (seatDept) {
    const out = [{ department: seatDept, hq: seatHq ?? ownHq }];
    if (ownHq && ownHq !== seatHq && normDept(ownDept) === normDept(seatDept)) {
      out.push({ department: seatDept, hq: ownHq });
    }
    return out;
  }
  return [{ department: ownDept && !isBucket(ownDept) ? ownDept : null, hq: ownHq ?? seatHq }];
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Everyone at or below this employee in the reporting tree, INCLUDING them.
 *
 * Walked one level at a time rather than fetched whole: a BE costs a single
 * empty answer, and only a ZSM pays for five rounds. Fetching every Employee
 * and pruning in the browser would cost every BE the whole company.
 */
async function walkSubtree(rootEmployeeId) {
  const seen = new Map();
  let frontier = [rootEmployeeId];

  for (let depth = 0; depth < MAX_DEPTH && frontier.length; depth += 1) {
    const rows = [];
    for (const ids of chunk(frontier, IN_CHUNK)) {
      const batch = await erpList("Employee", {
        fields: SPAN_FIELDS,
        filters: [["reports_to", "in", ids]],
        limit: 2000,
      });
      rows.push(...batch);
    }

    frontier = [];
    for (const row of rows) {
      // A reporting cycle would otherwise loop until MAX_DEPTH burns out.
      if (!row?.name || seen.has(row.name)) continue;
      seen.set(row.name, row);
      frontier.push(row.name);
    }
  }

  return [...seen.values()];
}

/* ================================================================== WRITING

   The three below are for the pickers on a WRITE form (Add POB), not for the
   row tests above. A read decides "may this reader count this row?"; a write
   has to decide "who may this be logged FOR, and what HQ and department does
   that person work?" — which needs the people themselves, not the flattened
   sets `collect` produces.

   They are here rather than in the dialog because they are the same span rule,
   and a second copy of it in a form is how a write ends up scoped differently
   from the read beside it.
================================================================== */

/**
 * Every active Employee, as SPAN_FIELDS rows.
 *
 * Only ever needed for a head-office reader (`scope.unlimited`): they are not
 * IN the reporting tree, so there is no subtree to walk down from them and the
 * honest answer to "who may this be logged for" is everybody. Nobody else
 * reaches this — a rep's picker is built from `scope.people`, which they have
 * already paid for.
 */
export async function fetchAllEmployees() {
  return erpList("Employee", {
    fields: SPAN_FIELDS,
    filters: [["status", "=", "Active"]],
    limit: 5000,
  });
}

/**
 * One Employee row, as SPAN_FIELDS.
 *
 * For the case where the token cannot name the person — a page running on a
 * shared service credential — and the caller has asserted an employee id
 * instead. Returns null for an id ERP does not have, so the caller can tell
 * "not found" apart from "found with nothing under them".
 */
export async function fetchEmployeeRow(employeeId) {
  const id = clean(employeeId);
  if (!id) return null;

  const rows = await erpList("Employee", {
    fields: SPAN_FIELDS,
    filters: [["name", "=", id]],
    limit: 1,
  }).catch(() => []);

  return rows[0] ?? null;
}

/**
 * One employee and everyone under them, WITHIN rows already in hand.
 *
 * The same `reports_to` walk as `walkSubtree`, done locally: both callers
 * (a rep picking someone on their own team, head office picking anyone at all)
 * already hold the rows, so re-asking ERP per selection would put a round trip
 * behind every change of the Employee dropdown.
 *
 * Returns [] for an id that is not in `rows` — that is a person outside the
 * caller's span, and inventing a span for them is exactly what must not happen.
 */
export function descendantsOf(rows, rootEmployeeId) {
  const root = clean(rootEmployeeId);
  if (!root) return [];

  const self = (rows ?? []).find((row) => clean(row?.name) === root);
  if (!self) return [];

  const byManager = new Map();
  for (const row of rows ?? []) {
    const manager = clean(row?.reports_to);
    if (!manager) continue;
    if (!byManager.has(manager)) byManager.set(manager, []);
    byManager.get(manager).push(row);
  }

  const out = [self];
  // A reporting cycle would otherwise loop forever; `seen` is what stops it.
  const seen = new Set([root]);
  const queue = [root];

  while (queue.length) {
    for (const row of byManager.get(queue.shift()) ?? []) {
      const id = clean(row?.name);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(row);
      queue.push(id);
    }
  }

  return out;
}

/**
 * Every seat, by name -> { department, hq }.
 *
 * 440 rows on this instance, so it is one small read rather than a chunked `in`
 * filter over whichever seats a span happens to hold. `custom_department` and
 * `custom_territory` are what the SEAT asserts, which is not always what the
 * person sitting in it asserts — see `coveragePairs`.
 */
export async function fetchRoleProfiles() {
  const rows = await erpList("Role Profile", {
    fields: ["name", "custom_department", "custom_territory"],
    limit: 2000,
  }).catch(() => []);

  const index = new Map();
  for (const row of rows) {
    const name = clean(row?.name);
    if (!name) continue;
    index.set(name, {
      department: clean(row?.custom_department),
      hq: clean(row?.custom_territory),
    });
  }
  return index;
}

/**
 * The (HQ, department) pairs a set of people actually work.
 *
 * PAIRS, not an HQ list beside a department list. A manager's people sit in
 * different HQs carrying different departments, and crossing the two lists
 * would offer combinations nobody works — HQ-Kottayam beside Aura & Proxima
 * Madurai, which is how this was wrong before.
 *
 * THE SEAT LEADS. A row is stamped with the ROLE PROFILE, not the person —
 * that is what keeps a predecessor's POBs counting for whoever holds the chair
 * now — so the division a POB is filed under is read from
 * `Role Profile.custom_department` first, with `Employee.department` behind it.
 * Where the seat is silent the Employee row still answers: every SM and ZSM
 * seat carries `custom_department = null` (verified on all 8), and their real
 * divisions arrive from the BEs beneath them, who are in the same row set.
 *
 * A SECOND HQ is kept, a second DIVISION is not. E00102 sits on seat
 * ABM2-ELBR-CO-ERO, which says HQ-Erode, while their Employee row says
 * HQ-Salem — same division, they hold both. But an Employee department that
 * disagrees with the seat's is a promotion or move the Employee row has not
 * caught up with, and is dropped (personPairs).
 *
 * "Sales - ELPL" is the holding bucket every SM and ZSM sits in and is dropped
 * from whichever side offers it. Head-office departments (IT, HR) are left in —
 * they are real rows, and the caller decides whether a head-office seat's own
 * coverage is the right thing to offer.
 *
 * The company suffix is stripped ("Vasco Coimbatore - ELPL" -> "Vasco
 * Coimbatore") so these compare as equals with the doctor's own role-profile
 * rows, which carry the docname.
 */
export function coveragePairs(rows, seats) {
  const seen = new Set();
  const out = [];

  const add = (department, hq) => {
    if (!department || /^sales\s*-/i.test(department)) return;
    const name = department.replace(/\s+-\s+[A-Za-z]{2,8}$/, "").trim();
    if (!name) return;

    const key = hq + "|" + name;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ hq, department: name });
  };

  // Seat first, then the person, by the one rule the read span uses
  // (personPairs). People who have left, and seatless vacant records still
  // hanging off a manager's `reports_to`, contribute nothing — see holdsPlace.
  for (const row of rows ?? []) {
    if (!holdsPlace(row)) continue;
    for (const p of personPairs(row, seats)) add(p.department, p.hq);
  }

  return out;
}

/**
 * Turn a set of people into the sets the row filters actually test against.
 *
 * Both halves of each pair are collected because no single source carries all
 * of them: support and POB rows name a role profile, Doctor Service rows name
 * only a department and an HQ, and an Event names both plus the employee.
 */
function collect(rows, seats = null, activeSeats = null) {
  const roleProfiles = new Set();
  const departments = new Set();
  const hqs = new Set();
  const employees = new Set();
  const pairs = new Set();

  for (const row of rows) {
    // A Left reportee or a leftover vacant record still on someone's
    // `reports_to` is not part of their team any more — see holdsPlace.
    if (!holdsPlace(row, activeSeats)) continue;

    const seat = seatOf(row);
    if (seat) roleProfiles.add(seat);
    if (clean(row?.name)) employees.add(row.name);

    // The seat's department leads, the Employee row only fills in where the
    // seat is silent (personPairs). "Sales - ELPL" — the holding bucket every SM
    // and ZSM sits in — is dropped there: letting it in would widen an SM to
    // every division in the company.
    for (const { department, hq } of personPairs(row, seats)) {
      if (department) departments.add(department);
      if (hq) hqs.add(hq);
      if (department && hq) pairs.add(pairKey(department, hq));
    }
  }

  return { roleProfiles, departments, hqs, employees, pairs };
}

/**
 * Fill in seats whose Employee row is missing or whose department is blank.
 *
 * Only reached when the subtree produced seats we could not attach a department
 * to — a vacant chair, or a seat whose holder was never linked. The Role
 * Profile row is the second opinion; it is wrong often enough that it is never
 * the first.
 */
async function backfillFromSeats(span) {
  const seats = [...span.roleProfiles];
  if (!seats.length) return;

  const rows = [];
  for (const ids of chunk(seats, IN_CHUNK)) {
    const batch = await erpList("Role Profile", {
      fields: ["name", "custom_department", "custom_territory", "parent_role_profile"],
      filters: [["name", "in", ids]],
      limit: 2000,
    }).catch(() => []);
    rows.push(...batch);
  }

  for (const row of rows) {
    const department = clean(row?.custom_department);
    const hq = clean(row?.custom_territory);
    if (department && !/^sales\s*-/i.test(department)) span.departments.add(department);
    if (hq) span.hqs.add(hq);
    if (department && hq && !/^sales\s*-/i.test(department)) span.pairs?.add(pairKey(department, hq));
  }
}

/**
 * The reader's span, ready to filter rows with.
 *
 * `resolved: false` means we could not establish who is reading. That is
 * treated as the LEAST privileged reader, never the most: empty sets match no
 * rows and the service gate stays shut. Failing open here would show a doctor's
 * whole cross-division history, and what the company spends on them, to anyone
 * whose Employee record happens to be missing.
 */
export async function resolveScope(viewerRow, { employee, roleProfile } = {}, deps = REST_DEPS) {
  // `seats` (name -> { department, hq }) lets the seat lead; without it (the
  // REST route) the Employee rows answer alone, as before.
  // `activeSeats` (seats an Active employee holds) tells a vacant chair from a
  // leftover record — see holdsPlace.
  const { walk, findEmployee, backfill, seats = null, activeSeats = null } = deps;
  const self = viewerRow ?? null;
  const rank = gradeRank({
    roleId: self?.custom_role_profile ?? self?.role_id,
    designation: self?.designation,
  });

  const empty = {
    resolved: false,
    rank,
    canSeeService: false,
    roleProfiles: new Set(),
    departments: new Set(),
    hqs: new Set(),
    employees: new Set(),
    pairs: new Set(),
    people: [],
  };

  /*
   * HEAD OFFICE IS NOT IN THE TREE.
   *
   * An Admin / IT / MIS / CEO / GM seat oversees the hierarchy rather than
   * sitting inside it, so walking `reports_to` from them returns a handful of
   * direct reports or nobody at all -- and the fail-closed rule below then hands
   * the people who are meant to see EVERY division a blank page. That is the
   * "complete doctor" view this bypass exists for.
   *
   * It is taken from the viewer's own ERP row and deliberately BEFORE the
   * `self.name` guard has any say, because these seats are exactly the ones that
   * may have no sales-hierarchy position to find.
   *
   * `unlimited` is a separate flag rather than a span containing everything:
   * there is no finite set of seats that is honestly "all of them", and building
   * one would go stale the day a division is added.
   */
  if (rank >= ADMIN_MIN_RANK) {
    return {
      ...empty,
      resolved: true,
      unlimited: true,
      rank,
      canSeeService: rank >= SERVICE_MIN_RANK,
      full: { roleProfiles: new Set(), departments: new Set(), hqs: new Set(), employees: new Set(), pairs: new Set() },
      focus: null,
      people: self ? [self] : [],
    };
  }

  if (!self?.name) return empty;

  let subtree = [];
  try {
    subtree = await walk(self.name);
  } catch {
    // A failed walk must not silently collapse to "just me", which would look
    // like a working page showing a manager a BE's slice of the doctor.
    return { ...empty, rank };
  }

  const people = [self, ...subtree];
  const span = collect(people, seats, activeSeats);

  if (!span.departments.size || !span.hqs.size) {
    await backfill(span).catch(() => {});
  }

  /*
   * NARROWING — `employee` and `roleProfile` can only ever take AWAY.
   *
   * Both are intersected with the span the token earned, never substituted for
   * it. Binding someone else's employee id or a seat outside your own span
   * therefore yields NOTHING rather than more: a page author cannot widen their
   * own sight by editing a Studio field, which is the same reason the viewer's
   * role is not a prop either.
   */
  let narrowed = span;
  let focus = null;

  const wantEmployee = clean(employee);
  if (wantEmployee) {
    const found = await findEmployee(wantEmployee).catch(() => null);
    const rows = found ? [found] : [];
    const under = rows.length ? await walk(wantEmployee).catch(() => []) : [];
    narrowed = intersect(narrowed, collect([...rows, ...under], seats, activeSeats));
    focus = { employee: wantEmployee };
  }

  const wantSeat = clean(roleProfile);
  if (wantSeat) {
    // The seat, plus the department and HQ of whoever actually sits in it — a
    // seat alone cannot say which department its rows belong to.
    const holders = people.filter((r) => seatOf(r) === wantSeat);
    const seatSpan = collect(holders, seats, activeSeats);
    seatSpan.roleProfiles = new Set([wantSeat]);
    narrowed = intersect(narrowed, seatSpan);
    focus = { ...(focus ?? {}), roleProfile: wantSeat };
  }

  return {
    resolved: true,
    rank,
    canSeeService: rank >= SERVICE_MIN_RANK,
    ...narrowed,
    // The FULL span stays available so the page can say "narrowed to X of your Y".
    full: span,
    focus,
    people,
  };
}

/** The original REST route: one Employee read per level of the tree. */
const REST_DEPS = {
  walk: walkSubtree,
  findEmployee: fetchEmployeeRow,
  backfill: backfillFromSeats,
};

/**
 * The same rules, over an org already in hand — every Employee row (as
 * SPAN_FIELDS) and the seats' own department/HQ — which is how the doctor
 * detail reads now: one GraphQL read of the org per credential, cached, the
 * same one the Support Report makes. Nothing about WHO counts changes; only
 * where the rows come from.
 */
export function resolveScopeFromOrg(viewerRow, { rows: orgRows = [], seats = new Map() } = {}, opts = {}) {
  /*
   * A row with no `custom_role_profile` takes the seat whose Role Profile names
   * it as holder (`custom_employee_id`) — the Role Profile, never the stale
   * `role_id`. V02029 is the vacant chair BE6-ELBR-RA-AJM points at, but only
   * its role_id says so. Kamal D's leftover V01773 is named by no seat, so it
   * stays seatless and drops out (holdsPlace).
   */
  const heldBy = new Map();
  for (const [name, s] of seats) if (s?.holder && !heldBy.has(s.holder)) heldBy.set(s.holder, name);
  const rows = orgRows.map((r) =>
    !seatOf(r) && heldBy.has(clean(r?.name)) ? { ...r, custom_role_profile: heldBy.get(clean(r.name)) } : r
  );
  const byId = new Map(rows.map((r) => [clean(r?.name), r]));
  const activeSeats = new Set(
    rows.filter((r) => String(r?.status ?? "Active").toLowerCase() === "active").map(seatOf).filter(Boolean)
  );
  return resolveScope(viewerRow, opts, {
    seats,
    activeSeats,
    // descendantsOf includes the root; walkSubtree does not.
    walk: async (id) => descendantsOf(rows, id).slice(1),
    findEmployee: async (id) => byId.get(clean(id)) ?? null,
    backfill: async (span) => {
      for (const seat of span.roleProfiles) {
        const s = seats.get(seat);
        if (s?.department && !/^sales\s*-/i.test(s.department)) span.departments.add(s.department);
        if (s?.hq) span.hqs.add(s.hq);
        if (s?.department && s?.hq && !/^sales\s*-/i.test(s.department)) span.pairs?.add(pairKey(s.department, s.hq));
      }
    },
  });
}

/** Set intersection on every axis at once. */
function intersect(a, b) {
  const both = (x, y) => new Set([...x].filter((v) => y.has(v)));
  return {
    roleProfiles: both(a.roleProfiles, b.roleProfiles),
    departments: both(a.departments, b.departments),
    hqs: both(a.hqs, b.hqs),
    employees: both(a.employees, b.employees),
    pairs: both(a.pairs ?? new Set(), b.pairs ?? new Set()),
  };
}

/* ------------------------------------------------------------- row testing */

/**
 * Does this row belong to the reader?
 *
 * The seat is the strongest signal and is tested first. A row with NO seat —
 * which is most Doctor Service rows, where `role_profile` is routinely empty —
 * falls back to department AND HQ together. Either alone is too loose: HQ-
 * Bangalore is worked by Elbrit, Aura and Vasco, and "Elbrit Karnataka" spans
 * HQs an ABM does not hold.
 */
export function rowInScope(scope, { roleProfile, department, hq, employee } = {}) {
  if (!scope?.resolved) return false;
  // Head office counts every row, including the untagged ones the test below
  // would otherwise drop -- an unattributed row is a data defect they are the
  // ones meant to see.
  if (scope.unlimited) return true;

  /*
   * A row counts when EITHER its seat is on the reader's team OR its
   * (department, HQ) is a pairing the team works. The second half is what a BE
   * needs: a doctor's lines are often stamped to another seat in the same
   * department and HQ — a predecessor, a vacant chair — and a BE sees their
   * department at their HQ, not only the rows booked to their own seat. An ABM
   * gets their HQs and their BEs' by the same test; nobody gets another HQ.
   */
  const seat = clean(roleProfile);
  if (seat && scope.roleProfiles.has(seat)) return true;

  const dept = clean(department);
  const territory = clean(hq);
  if (dept && territory) {
    return scope.pairs
      ? scope.pairs.has(pairKey(dept, territory))
      : scope.departments.has(dept) && scope.hqs.has(territory);
  }
  // A seat that is not ours, with no pairing to fall back on, is not ours.
  if (seat) return false;
  if (dept) return scope.departments.has(dept);
  if (territory) return scope.hqs.has(territory);

  const person = clean(employee);
  if (person) return scope.employees.has(person);

  // Nothing to judge it by. Unattributed rows are excluded rather than shown to
  // everyone — an untagged row is a data defect, not a shared one.
  return false;
}

/** Keep the rows a reader may count; `read` names where the stamps live. */
export function filterInScope(scope, rows, read) {
  if (!Array.isArray(rows) || !rows.length) return [];
  if (!scope?.resolved) return [];
  return rows.filter((row) => rowInScope(scope, read(row)));
}

/** A Link reads as a scalar over REST and as `field__name` over GraphQL. */
const scalar = (v) => (v != null && typeof v === "object" ? null : clean(v));
const link = (row, field) =>
  scalar(row?.[field]) ?? clean(row?.[field + "__name"]) ?? clean(row?.[field]?.name) ?? clean(row?.[field]?.employee);

/**
 * Narrow every raw payload to the reader, in one place.
 *
 * Applied to the RAW rows, before anything is derived, so no total, average or
 * chart series is ever computed over rows the reader may not count. Filtering
 * after derivation would leave the summary numbers right and the tables wrong.
 */
export function scopeRawRows(scope, { support, service, visits, pobs } = {}) {
  /*
   * FAILS CLOSED. A reader whose span we could not establish gets NOTHING, not
   * everything — the same stance `resolveViewer` already takes on the service
   * gate. Falling open here would mean a single failed Employee read quietly
   * handed someone every division's numbers for the doctor, and it would look
   * exactly like a working page.
   *
   * The caller surfaces `scoped: false` so the page can say why it is empty
   * rather than showing a doctor who appears to have no history.
   */
  if (!scope?.resolved) {
    return { support: { totals: [], items: [] }, service: [], visits: [], pobs: [] };
  }

  /*
   * Head office passes straight through, and it has to happen HERE rather than
   * relying on rowInScope saying yes to everything. Two things below are not
   * row tests and would still take data away:
   *   - the support parent totals are dropped outright, which is what surfaces
   *     the "unassigned remainder" and makes the headline figure tie out;
   *   - a POB with no `custom_event` is dropped whatever the scope says, so a
   *     direct-from-the-doctor-page POB would reach nobody at all.
   * Both of those are right for a rep and wrong for the people who are meant to
   * see the complete doctor.
   */
  if (scope.unlimited) {
    return {
      support: { totals: support?.totals ?? [], items: support?.items ?? [] },
      service: service ?? [],
      visits: visits ?? [],
      pobs: pobs ?? [],
    };
  }

  /* ---- support: the item rows carry the stamp; the parent total does not. */
  const items = filterInScope(scope, support?.items ?? [], (r) => ({
    roleProfile: r?.role_profile,
    department: r?.department,
    hq: r?.hq,
  }));

  /*
   * The month totals are DROPPED once scoping is on, and that is deliberate.
   * `Doctor Support`'s parent row totals the whole month across every seat that
   * worked the doctor. deriveSupport turns whatever the item rows do not account
   * for into an "unassigned remainder" row — which, under scoping, would be the
   * OTHER divisions' support money, handed to this reader as a mystery figure.
   * Better to show only the rows they may count than to show them a number they
   * are not allowed to see and cannot explain.
   */
  const scopedSupport = { totals: [], items };

  /* ---- service: `role_profile` is usually blank, so dept+HQ carries it. */
  const scopedService = filterInScope(scope, service ?? [], (r) => ({
    roleProfile: r?.role_profile,
    department: r?.department,
    hq: r?.hq,
    employee: r?.by,
  }));

  /*
   * ---- visits: the Event's own seat OR any participant's.
   *
   * The participant table is what makes a manager's own attendance count: an
   * ABM who joined a BE's call is in `event_participants` with their own seat,
   * while the Event itself still names the BE who planned it. Testing only the
   * Event would drop every visit a reader actually went on with someone else.
   *
   * A visit that qualifies is kept WHOLE, participants included. The participant
   * rows are what prove the visit happened at all, and pruning them to the
   * reader's own seat would turn a colleague's attended call into an apparently
   * missed one.
   */
  const scopedVisits = (visits ?? []).filter((event) => {
    if (rowInScope(scope, {
      roleProfile: link(event, "custom_role_profile"),
      department: link(event, "custom_department"),
      hq: link(event, "custom_hq"),
      employee: link(event, "custom_employee_id"),
    })) return true;

    const participants = Array.isArray(event?.event_participants) ? event.event_participants : [];
    return participants.some((p) => {
      const seat = link(p, "custom_role_profile");
      if (seat) return scope.roleProfiles.has(seat);
      const person = link(p, "reference_docname");
      return person ? scope.employees.has(person) : false;
    });
  });

  /*
   * ---- POB: inherited from the visit it was raised on.
   *
   * A Quotation carries no seat of its own, so the only honest test is whether
   * the reader can see the EVENT behind it. A POB with no event — raised
   * straight from the doctor page — reaches nobody; see the header note.
   */
  const visible = new Set(scopedVisits.map((e) => clean(e?.name)).filter(Boolean));
  const scopedPobs = (pobs ?? []).filter((q) => {
    const event = link(q, "custom_event");
    return event ? visible.has(event) : false;
  });

  return {
    support: scopedSupport,
    service: scopedService,
    visits: scopedVisits,
    pobs: scopedPobs,
  };
}

/* ------------------------------------------------------ doctor coverage */

// "CND Coimbatore - ELPL" and "CND Coimbatore" are the same department.
const normDept = (value) => String(value ?? "").replace(/\s*-\s*[A-Z]{2,6}\s*$/, "").trim().toLowerCase();

/**
 * May this reader see a (department, HQ) pairing?
 *
 * Department AND HQ when both are known, the same rule `rowInScope` applies to
 * an unseated row: "CND Coimbatore" alone is too loose when the reader's team
 * holds only some of its HQs.
 */
export function canSeeCoverage(scope, { department, hq } = {}) {
  if (!scope) return false;
  if (scope.unlimited) return true;
  if (!scope.resolved) return false;
  const dept = normDept(department);
  if (!dept) return false;
  if (hq && scope.pairs?.size) return scope.pairs.has(pairKey(department, hq));
  const depts = new Set([...scope.departments].map(normDept));
  if (!depts.has(dept)) return false;
  return !hq || !scope.hqs.size || scope.hqs.has(String(hq).trim());
}

/**
 * The doctor's own coverage rows (`Lead.custom_role_profile`), cut to the
 * reader's span — BEFORE the doctor is derived, so its department list, HQs
 * and "who covers" only ever name what this reader's team works.
 *
 * Those departments are the axis the page is organised by: the hero chips, the
 * filter, the table's rows, the chart's pager and the popup tabs. Left whole, a
 * CND ZSM opening a Coimbatore doctor got Vasco and Elbrit rows full of dashes —
 * no figures leaked, but the page still described teams that are not his.
 * Head office keeps every row; an unresolved reader keeps none.
 */
export function scopeLeadCoverage(lead, scope) {
  if (!lead || scope?.unlimited) return lead;
  const rows = Array.isArray(lead.custom_role_profile) ? lead.custom_role_profile : [];
  const kept = rows.filter((r) => canSeeCoverage(scope, {
    department: r?.department__name ?? r?.department,
    hq: r?.hq__name ?? r?.hq,
  }));
  return { ...lead, custom_role_profile: kept };
}
