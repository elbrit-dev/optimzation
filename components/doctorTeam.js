/**
 * The Doctor page's side panel data: the reader's place in the reporting tree,
 * who sits in each seat, and how many doctors each part of the team has.
 * Read only, once per login (cached).
 *
 *   tree     Role Profile .parent_role_profile (doctorSpecialtyPlan.js reads it)
 *   names    Employee.custom_role_profile, else Role Profile.custom_employee_id
 *            (DoctorDetail/lib/source.js fetchOrg, the read the detail page makes)
 *   my seat  resolveRequester (doctorSave.js), the seat the app already uses
 *
 * A login that may not read the tree gets only its own seat; one with no seat
 * (an admin) starts at the top seats.
 */

import { cached, gql, makeConn } from "./features/support-report/data/erpClient";
import { FILTER_INPUT_TYPE } from "@/app/datatable/utils/serverQueryOps";
import { readSpecialtyPlan } from "./doctorSpecialtyPlan";
import { roleOfSeat, seatClause, seatsUnder } from "./doctorScope";

const ROLE_ORDER = ["ZBM", "RBM", "ABM", "BE"];
const rank = (seat) => {
  const i = ROLE_ORDER.indexOf(roleOfSeat(seat));
  return i < 0 ? 99 : i;
};

/**
 * { mySeat, root, children: Map, parent: Map, nameOf(seat), isBe(seat) }
 * `root` is the reader's seat, or "" for the top of the tree.
 */
export function loadTeam({ erpUrl, authToken }) {
  const conn = makeConn({ url: erpUrl, token: authToken });
  return cached(conn, "doctor-team-rail-4", async () => {
    const [{ resolveRequester }, { fetchOrg }] = await Promise.all([
      import("./doctorSave"),
      import("./DoctorDetail/lib/source"),
    ]);
    const [plan, org, me] = await Promise.all([
      readSpecialtyPlan(conn).catch(() => null),
      fetchOrg(conn).catch(() => null),
      resolveRequester({ erpUrl, authToken }).catch(() => null),
    ]);

    // Seat -> who sits in it: an active Employee on the seat first, then the
    // seat's own back-link to its holder.
    const byEmployee = new Map();
    const bySeat = new Map();
    const idBySeat = new Map();
    for (const r of org?.rows ?? []) {
      if (r?.name) byEmployee.set(r.name, r.employee_name || r.name);
      if (r?.custom_role_profile && String(r.status ?? "").toLowerCase() === "active" && !bySeat.has(r.custom_role_profile)) {
        bySeat.set(r.custom_role_profile, r.employee_name || r.name);
        idBySeat.set(r.custom_role_profile, r.name);
      }
    }
    // Seat -> the Employee id in it (for this month's visits), or null.
    const employeeOf = (seat) => (seat ? idBySeat.get(seat) ?? org?.seats?.get(seat)?.holder ?? null : null);
    const nameOf = (seat) => {
      if (!seat) return null;
      if (bySeat.has(seat)) return bySeat.get(seat);
      const holder = org?.seats?.get(seat)?.holder;
      return holder ? byEmployee.get(holder) ?? null : null;
    };

    const children = new Map();
    const parent = new Map();
    for (const [seat, row] of plan?.seats ?? []) {
      if (row.parent) parent.set(seat, row.parent);
    }
    for (const [p, list] of plan?.children ?? []) {
      children.set(p, [...list].sort((a, b) => rank(a) - rank(b) || String(nameOf(a) ?? a).localeCompare(String(nameOf(b) ?? b))));
    }
    const isBe = (seat) => Boolean(plan?.seats?.get(seat)?.be) || roleOfSeat(seat) === "BE";
    // Seat -> its HQ (Role Profile.custom_territory), or null.
    const hqOf = (seat) => (seat ? org?.seats?.get(seat)?.hq || null : null);
    const allSeats = () => [...new Set([...(plan?.seats?.keys() ?? []), ...(org?.seats?.keys() ?? [])])];

    const mySeat = me?.seat && (!plan || plan.seats.has(me.seat)) ? me.seat : me?.seat || "";
    // With no seat: the top of the tree (seats with no parent that have a team).
    const tops = plan
      ? [...plan.seats.keys()]
          .filter((s) => !parent.get(s) && (children.get(s)?.length ?? 0) > 0)
          .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      : [];
    if (!mySeat) children.set("", tops);
    // GM and above (the CEO and CTO seats sit outside the sales tree) start
    // at the GM seat, so the panel lists the SMs first (the user, 15 Dec 2026).
    const top = /^(GM|CEO)$/i.test(mySeat) || /(^|-)CTO\d*$/i.test(mySeat);
    const root = top && (plan?.seats?.has("GM") || children.has("GM")) ? "GM" : mySeat;
    return { mySeat, root, children, parent, nameOf, isBe, employeeOf, hqOf, allSeats };
  });
}

/** The seats from `root` down to `seat` (both included); [root] when it isn't below. */
export function pathTo(team, seat) {
  const out = [];
  let s = seat;
  const seen = new Set();
  while (s && !seen.has(s)) {
    seen.add(s);
    out.unshift(s);
    if (s === team.root) return out;
    s = team.parent.get(s);
  }
  return team.root ? [team.root] : out;
}

/**
 * How many doctors each of these seats' teams has, in ONE request (one
 * totalCount per seat), on top of the list's own base filter.
 *   -> Map(seat -> count)
 */
export function readSeatCounts({ erpUrl, authToken, root, base, seats, children }) {
  const conn = makeConn({ url: erpUrl, token: authToken });
  const list = seats.filter(Boolean);
  const key = `doctor-team-counts-1|${root}|${JSON.stringify(base)}|${list.join(",")}`;
  return cached(conn, key, async () => {
    if (!list.length) return new Map();
    const asks = list.map((seat) => [...base, seatClause(seatsUnder(seat, children))]);
    const head = asks.map((_, i) => `$f${i}: [${FILTER_INPUT_TYPE}]`).join(", ");
    const body = asks.map((_, i) => `  c${i}: ${root}(first: 1, filter: $f${i}) { totalCount }`).join("\n");
    const variables = Object.fromEntries(asks.map((f, i) => [`f${i}`, f]));
    const data = await gql(conn, `query DoctorTeamCounts(${head}) {\n${body}\n}`, variables);
    return new Map(list.map((seat, i) => [seat, Number(data?.[`c${i}`]?.totalCount) || 0]));
  });
}

/* ----------------------------------------------------- status counts */

// A filter clause written out in the query, so one big list of doctors can be
// sent once (as $a / $p / $v) and used by every count.
function lit(c) {
  const parts = [`fieldname: ${JSON.stringify(c.fieldname)}`, `operator: ${c.operator}`];
  if (c.$values) parts.push(`values: ${c.$values}`);
  else if (Array.isArray(c.values)) parts.push(`values: ${JSON.stringify(c.values)}`);
  if (c.value !== undefined) parts.push(`value: ${JSON.stringify(c.value)}`);
  return `{${parts.join(", ")}}`;
}

/**
 * The side panel's numbers in ONE request: for the team in view, how many
 * doctors are To plan / Planned / Visited this month, and each person's
 * To plan count (the red badges).
 *   sets      { planned:Set, visited:Set } (doctorStatus.js)
 *   scope     the clauses of the team in view ([] for the reader's own)
 *   seats     the people listed in the panel
 *   -> { toplan, planned, visited, bySeat: Map(seat -> to plan) }
 */
export async function readTeamStatusCounts({ erpUrl, authToken, root, base, scope, sets, seats, children }) {
  const conn = makeConn({ url: erpUrl, token: authToken });
  const none = ["__no_doctor__"];
  const p = sets.planned.size ? [...sets.planned].sort() : none;
  const v = sets.visited.size ? [...sets.visited].sort() : none;
  const a = sets.planned.size + sets.visited.size ? [...new Set([...sets.planned, ...sets.visited])].sort() : none;
  const notDone = { fieldname: "name", operator: "NOT_IN", $values: "$a" };
  const inP = { fieldname: "name", operator: "IN", $values: "$p" };
  const inV = { fieldname: "name", operator: "IN", $values: "$v" };
  const team = [...base, ...(scope ?? [])];
  const asks = [
    ["toplan", [...team, notDone]],
    ["planned", [...team, inP]],
    ["visited", [...team, inV]],
    ...seats.filter(Boolean).map((seat, i) => [`s${i}`, [...base, seatClause(seatsUnder(seat, children)), notDone]]),
  ];
  const body = asks.map(([alias, f]) => `  ${alias}: ${root}(first: 1, filter: [${f.map(lit).join(", ")}]) { totalCount }`).join("\n");
  const data = await gql(conn, `query DoctorTeamStatus($a: [String], $p: [String], $v: [String]) {\n${body}\n}`, { a, p, v });
  const n = (k) => Number(data?.[k]?.totalCount) || 0;
  // Doctor counts (each doctor once). The three never overlap, so All is their sum.
  const toplan = n("toplan");
  const planned = n("planned");
  const visited = n("visited");
  return {
    all: toplan + planned + visited,
    toplan,
    planned,
    visited,
    bySeat: new Map(seats.filter(Boolean).map((seat, i) => [seat, n(`s${i}`)])),
  };
}
