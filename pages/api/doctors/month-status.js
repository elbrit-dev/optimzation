// pages/api/doctors/month-status.js
//
// POST { seat?: "<Role Profile>" }
//      Authorization: the signed-in person's own ERP token ("token key:secret")
// -> 200 { seat, planned: [doctor code...], visited: [doctor code...] }
//
// The Doctor page's To plan / Planned / Visited counts for everyone under the
// caller in the tree (BE, ABM, RBM... the user, 15 Dec 2026). ERP lets a
// login read a "Doctor Visit plan" Event only when it made it or it was
// shared with it, and the planner shares a visit no higher than the SM, so a
// GM's own login sees none of the BEs' visits. This route reads them with the
// deployment's ERP key instead, but only:
//   - for a caller whose ERP sign-in checks out (erpMe),
//   - for the visits of the employees in seats under the caller's own seat
//     (GM, CEO and CTO: under the GM seat), or under `seat` when that is one
//     of them,
// and it gives back only which doctors are planned or visited this month,
// never the visits themselves. Nothing is written.

import { erpMe } from "../../../lib/authServer";
import { callerIp, erpConfig, rateLimit, runGraphQL } from "../../../lib/erpServer";

const EVENTS_Q = `query DoctorMonthVisits($f: [DBFilterInput], $first: Int) {
  Events(filter: $f, first: $first) { edges { node { status custom_doctor__name } } }
}`;
const EMPLOYEES_Q = `query DoctorSeatsOfEmployees($first: Int) {
  Employees(first: $first) { edges { node { name status custom_role_profile__name } } }
}`;

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tokenHeader = (t) => (/^(token|bearer)\s/i.test(t) ? t : `token ${t}`);

// The tree and who sits where change rarely: kept for 10 minutes per server.
let org = null; // { at, parent: Map, children: Map, employeeOf: Map(seat -> id), seatOf: Map(employee -> seat) }
// Answers kept for 3 minutes per seat, so a page full of people asking at once costs one read.
const answers = new Map();

async function readOrg(config) {
  if (org && Date.now() - org.at < 10 * 60_000) return org;
  const origin = new URL(config.endpointUrl).origin;
  const res = await fetch(
    `${origin}/api/resource/${encodeURIComponent("Role Profile")}?fields=${encodeURIComponent(JSON.stringify(["name", "parent_role_profile", "custom_employee_id"]))}&limit_page_length=0`,
    { headers: { Accept: "application/json", Authorization: config.authToken } },
  );
  if (!res.ok) throw new Error(`Role Profile: HTTP ${res.status}`);
  const seats = (await res.json())?.data ?? [];
  const emp = await runGraphQL(EMPLOYEES_Q, { first: 20000 }, config);

  const parent = new Map();
  const children = new Map();
  const holder = new Map();
  for (const s of seats) {
    if (!s?.name) continue;
    if (s.parent_role_profile) {
      parent.set(s.name, s.parent_role_profile);
      if (!children.has(s.parent_role_profile)) children.set(s.parent_role_profile, []);
      children.get(s.parent_role_profile).push(s.name);
    }
    if (s.custom_employee_id) holder.set(s.name, s.custom_employee_id);
  }
  const employeeOf = new Map();
  const seatOf = new Map();
  for (const { node: e } of emp?.Employees?.edges ?? []) {
    const seat = e?.custom_role_profile__name;
    if (!e?.name || !seat) continue;
    seatOf.set(e.name, seat);
    if (String(e.status ?? "").toLowerCase() === "active" && !employeeOf.has(seat)) employeeOf.set(seat, e.name);
  }
  for (const [seat, id] of holder) {
    if (!employeeOf.has(seat)) employeeOf.set(seat, id);
    if (!seatOf.has(id)) seatOf.set(id, seat);
  }
  org = { at: Date.now(), parent, children, employeeOf, seatOf };
  return org;
}

/** `seat` and every seat below it. */
function under(seat, children) {
  const out = [];
  const seen = new Set();
  const walk = (s) => {
    if (!s || seen.has(s)) return;
    seen.add(s);
    out.push(s);
    (children.get(s) ?? []).forEach(walk);
  };
  walk(seat);
  return out;
}

/** The seat the caller looks from: its own; GM, CEO and CTO from the GM seat (doctorTeam.js does the same). */
function rootOf(mySeat, o) {
  const top = /^(GM|CEO)$/i.test(mySeat) || /(^|-)CTO\d*$/i.test(mySeat);
  return top && (o.children.has("GM") || o.parent.has("GM")) ? "GM" : mySeat;
}

async function monthStatus(employees, config) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const planned = new Set();
  const visited = new Set();
  if (!employees.length) return { planned, visited };
  const who = employees.length === 1
    ? { fieldname: "custom_employee_id", operator: "EQ", value: employees[0] }
    : { fieldname: "custom_employee_id", operator: "IN", values: employees };
  const take = (edges) =>
    edges.forEach(({ node }) => {
      const code = node?.custom_doctor__name;
      if (!code) return;
      if (String(node.status ?? "").toLowerCase() === "completed") visited.add(code);
      else planned.add(code);
    });
  const read = (from, to) =>
    runGraphQL(EVENTS_Q, {
      first: 5000,
      f: [
        { fieldname: "event_category", operator: "EQ", value: "Doctor Visit plan" },
        { fieldname: "starts_on", operator: "GTE", value: `${ymd(from)} 00:00:00` },
        { fieldname: "starts_on", operator: "LTE", value: `${ymd(to)} 23:59:59` },
        who,
      ],
    }, config).then((d) => d?.Events?.edges ?? []);
  // A team's month fits one read; past ERP's 5,000 rows, a day at a time (six at once).
  const whole = await read(first, last);
  if (whole.length < 5000) take(whole);
  else {
    const days = Array.from({ length: last.getDate() }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));
    for (let i = 0; i < days.length; i += 6) (await Promise.all(days.slice(i, i + 6).map((d) => read(d, d)))).forEach(take);
  }
  visited.forEach((c) => planned.delete(c));
  return { planned, visited };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!rateLimit(`month-status:${callerIp(req)}`, { max: 60, windowMs: 60_000 }).allowed) {
    return res.status(429).json({ error: "Too many requests, try again in a minute" });
  }
  const me = await erpMe(tokenHeader(String(req.headers.authorization || "").trim()));
  if (!me?.employee) return res.status(401).json({ error: "Sign in again" });

  try {
    const config = erpConfig();
    const o = await readOrg(config);
    const mySeat = o.seatOf.get(me.employee);
    if (!mySeat) return res.status(403).json({ error: "No seat in the tree for this login" });
    const root = rootOf(mySeat, o);
    const mine = under(root, o.children);
    // Narrow to a seat in the caller's own part of the tree; anything else is refused.
    const want = String(req.body?.seat || "").trim() || root;
    if (!mine.includes(want)) return res.status(403).json({ error: "That team is not under you" });

    const month = ymd(new Date()).slice(0, 7);
    const key = `${want}|${month}`;
    const hit = answers.get(key);
    if (hit && Date.now() - hit.at < 3 * 60_000) return res.status(200).json(hit.body);

    const employees = [...new Set(under(want, o.children).map((s) => o.employeeOf.get(s)).filter(Boolean))].sort();
    const { planned, visited } = await monthStatus(employees, config);
    const body = { seat: want, planned: [...planned].sort(), visited: [...visited].sort() };
    answers.set(key, { at: Date.now(), body });
    return res.status(200).json(body);
  } catch (e) {
    console.warn(`[month-status] ${String(e?.message ?? e).slice(0, 200)}`);
    return res.status(502).json({ error: "Couldn't read this month's visits" });
  }
}
