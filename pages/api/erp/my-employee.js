// pages/api/erp/my-employee.js
//
// GET ?kind=endpoint
//     The ERP GraphQL URL this deployment works against. The browser cannot
//     read it itself: the NEXT_PUBLIC_GRAPHQL_ENDPOINT_* values exist only at
//     runtime on App Hosting, so nothing is inlined into the client bundle.
//
// GET ?kind=card&who=self|manager&endpoint=<ERP GraphQL URL>
// GET ?kind=profile&endpoint=<ERP GraphQL URL>
// GET ?kind=team&endpoint=<ERP GraphQL URL>   (everyone under the caller's seat)
//     header x-erp-token: the signed-in user's own ERP token
//
// The signed-in person's own data that their ERP roles may not let them read
// directly: a field rep often has no Employee role (so no Salary Slip read) and
// a Department user permission that hides their own manager's record.
//
// The token only proves WHO is asking (frappe.auth.get_logged_user); the reads
// are made with the service credential for that same ERP. Nothing here takes
// an employee id from the caller: the employee is always the one whose
// user_id is the token's login, so no one can ask for someone else's slips.

import { allowedErpHosts, erpConfig } from "../../../lib/erpServer";

const env = (name) => (process.env[name] || "").trim();
const text = (v) => (v === null || v === undefined ? "" : String(v).trim());

// uat.elbrit.org redirects to erp-uat.elbrit.org: the same ERP.
const sameErp = (host) => (host === "uat.elbrit.org" ? "erp-uat.elbrit.org" : host);

function defaultTarget() {
  return (env("NEXT_PUBLIC_GRAPHQL_DEFAULT_ENDPOINT") || env("ERP_TARGET") || "ERP").toUpperCase().replace(/[^A-Z0-9_]/g, "");
}

/* The service credential whose endpoint is the ERP the caller named. */
function serviceFor(host) {
  for (const target of [...new Set([defaultTarget(), "ERP", "UAT"])]) {
    try {
      const conf = erpConfig(target);
      if (sameErp(new URL(conf.endpointUrl).host.toLowerCase()) === sameErp(host)) return conf;
    } catch {
      /* not configured on this deployment */
    }
  }
  return null;
}

async function erpGet(origin, auth, path) {
  const res = await fetch(origin + path, { headers: { Accept: "application/json", Authorization: auth } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.exc_type) {
    const err = new Error(json?.exception || json?.exc_type || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const list = (origin, auth, doctype, { fields, filters, orderBy, limit = 20 }) =>
  erpGet(
    origin,
    auth,
    `/api/resource/${encodeURIComponent(doctype)}?` +
      new URLSearchParams({
        fields: JSON.stringify(fields),
        filters: JSON.stringify(filters || []),
        ...(orderBy ? { order_by: orderBy } : {}),
        limit_page_length: String(limit),
      }),
  ).then((j) => j.data || []);

const CARD_FIELDS = ["name", "employee_name", "designation", "status", "fsl_hq", "company_email", "user_id", "custom_territory", "custom_role_profile", "reports_to", "image"];
const SLIP_FIELDS = ["name", "start_date", "end_date", "posting_date", "gross_pay", "total_deduction", "net_pay", "status", "bank_name", "bank_account_no"];
const SLIP_ROW = ["salary_component", "amount", "year_to_date", "statistical_component", "do_not_include_in_total"];
const LEAVE_ROW = ["leave_type", "available_leaves", "total_allocated_leaves", "used_leaves"];

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));

async function employeeRow(origin, auth, id) {
  if (!id) return null;
  return (await list(origin, auth, "Employee", { fields: CARD_FIELDS, filters: [["name", "=", id]], limit: 1 }))[0] || null;
}

async function seatTerritory(origin, auth, seat) {
  if (!seat) return "";
  try {
    return text((await list(origin, auth, "Role Profile", { fields: ["name", "custom_territory"], filters: [["name", "=", seat]], limit: 1 }))[0]?.custom_territory);
  } catch {
    return "";
  }
}

const fileUrl = (origin, url) => {
  const u = text(url);
  if (!u) return "";
  if (/^(https?:|data:)/i.test(u)) return u;
  return u.startsWith("/") ? origin + u : "";
};

async function card(origin, auth, e) {
  const [boss, territory] = await Promise.all([employeeRow(origin, auth, text(e.reports_to)).catch(() => null), seatTerritory(origin, auth, text(e.custom_role_profile))]);
  return {
    id: e.name,
    name: text(e.employee_name) || e.name,
    designation: text(e.designation),
    status: text(e.status),
    hq: text(e.fsl_hq),
    email: text(e.company_email) || (/^vacant/i.test(text(e.user_id)) ? "" : text(e.user_id)),
    employeeCode: e.name,
    territory: territory || text(e.custom_territory) || text(e.fsl_hq),
    reportsTo: text(boss?.employee_name) || text(e.reports_to),
    reportsToId: text(e.reports_to),
    avatarUrl: fileUrl(origin, e.image),
  };
}

/* ------------------------------ team (seat tree) ------------------------------
   Everyone under the caller's seat, by the Role Profile tree
   (Role Profile.parent_role_profile) -- Employee.reports_to is not read.
   A seat nobody Active holds (or only a V-series / "Vacant_" placeholder holds)
   is a vacant node: it keeps its place so the people below it still hang
   somewhere. A seat with two real holders lists both; the seats below hang from
   the first. Only the caller's own subtree is ever returned. */

const TEAM_FIELDS = ["name", "employee_name", "designation", "fsl_hq", "custom_role_profile", "date_of_joining", "cell_number", "image"];
const isPlaceholder = (e) => /^v\d/i.test(text(e.name)) || /^vacant\s*_/i.test(text(e.employee_name));
// Rows show the holder's designation. An empty back-office seat (BO-<dept>-<designation code><n>)
// gets its designation from Designation.custom_code; an empty sales seat shows just its seat name.
const isBoSeat = (seat) => /^BO-/i.test(text(seat));
const boDesigCode = (seat) => text(seat).split("-").slice(2).join("-").replace(/\d+$/, "").toUpperCase();

async function seatTeam(origin, auth, rootSeat) {
  if (!rootSeat) return { seat: "", count: 0, members: [] };
  const seats = await list(origin, auth, "Role Profile", { fields: ["name", "parent_role_profile"], limit: 5000 });
  const childrenOf = new Map();
  for (const s of seats) {
    const p = text(s.parent_role_profile);
    if (!p || p === s.name) continue;
    if (!childrenOf.has(p)) childrenOf.set(p, []);
    childrenOf.get(p).push(s.name);
  }

  // Every seat below the root; the visited set guards against a cycle in hand-kept data.
  const below = new Set();
  const stack = [...(childrenOf.get(rootSeat) || [])];
  while (stack.length) {
    const s = stack.pop();
    if (s === rootSeat || below.has(s)) continue;
    below.add(s);
    stack.push(...(childrenOf.get(s) || []));
  }
  if (!below.size) return { seat: rootSeat, count: 0, members: [] };

  const people = await list(origin, auth, "Employee", {
    fields: TEAM_FIELDS,
    filters: [["status", "=", "Active"], ["custom_role_profile", "is", "set"]],
    orderBy: "employee_name asc",
    limit: 5000,
  });
  const holdersOf = new Map();
  for (const e of people) {
    const seat = text(e.custom_role_profile);
    if (!below.has(seat) || isPlaceholder(e)) continue;
    if (!holdersOf.has(seat)) holdersOf.set(seat, []);
    holdersOf.get(seat).push(e);
  }

  // Designation names for empty BO- seats (field missing on an older site -> no names, still "Vacant seat").
  const vacantBo = [...below].some((s) => isBoSeat(s) && !holdersOf.has(s));
  const desigByCode = new Map();
  if (vacantBo) {
    const desigs = await list(origin, auth, "Designation", { fields: ["name", "custom_code"], limit: 1000 }).catch(() => []);
    for (const d of desigs) if (text(d.custom_code)) desigByCode.set(text(d.custom_code).toUpperCase(), d.name);
  }
  const vacantDesig = (seat) => (isBoSeat(seat) ? desigByCode.get(boDesigCode(seat)) || "" : "");

  let count = 0;
  const build = (seat, path) => {
    const kids = (childrenOf.get(seat) || []).filter((s) => below.has(s) && !path.has(s));
    const next = new Set(path).add(seat);
    const members = kids.flatMap((s) => {
      const under = build(s, next);
      const holders = holdersOf.get(s) || [];
      if (!holders.length) {
        return [{ id: s, vacant: true, name: "Vacant", seat: s, designation: vacantDesig(s), team: under }];
      }
      count += holders.length;
      return holders.map((e, i) => ({
        id: e.name,
        name: text(e.employee_name) || e.name,
        code: e.name,
        designation: text(e.designation),
        hq: text(e.fsl_hq),
        seat: s,
        doj: text(e.date_of_joining),
        phone: text(e.cell_number),
        avatarUrl: fileUrl(origin, e.image),
        team: i === 0 ? under : [],
      }));
    });
    // People before empty chairs, then by name.
    return members.sort((a, b) => !!a.vacant - !!b.vacant || a.name.localeCompare(b.name));
  };
  const members = build(rootSeat, new Set());
  return { seat: rootSeat, count, members };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  res.setHeader("Cache-Control", "private, no-store");
  const kind = text(req.query.kind);

  if (kind === "endpoint") {
    const endpoint = env(`NEXT_PUBLIC_GRAPHQL_ENDPOINT_${defaultTarget()}`) || env("NEXT_PUBLIC_GRAPHQL_ENDPOINT_ERP");
    return endpoint ? res.status(200).json({ endpoint }) : res.status(500).json({ error: "No ERP is configured on this deployment." });
  }
  if (kind !== "card" && kind !== "profile" && kind !== "team") return res.status(400).json({ error: "Unknown kind." });

  let origin;
  let host;
  try {
    const url = new URL(text(req.query.endpoint));
    host = url.host.toLowerCase();
    if (!allowedErpHosts().has(host)) throw new Error("host");
    origin = url.origin;
  } catch {
    return res.status(400).json({ error: "That ERP is not one this app talks to." });
  }

  const raw = text(req.headers["x-erp-token"]);
  if (!raw) return res.status(401).json({ error: "Sign in again." });
  const userAuth = /^(token|bearer)\s/i.test(raw) ? raw : `token ${raw}`;

  // Who is asking -- proven by their own token on that same ERP.
  let login;
  try {
    login = text((await erpGet(origin, userAuth, "/api/method/frappe.auth.get_logged_user")).message);
  } catch {
    login = "";
  }
  if (!login || login === "Guest") return res.status(401).json({ error: "The ERP did not accept this sign-in." });

  const service = serviceFor(host);
  if (!service) return res.status(500).json({ error: "This deployment has no service access to that ERP." });
  const auth = service.authToken;
  const svcOrigin = new URL(service.endpointUrl).origin;

  try {
    const mine = await list(svcOrigin, auth, "Employee", { fields: CARD_FIELDS, filters: [["user_id", "=", login]], limit: 5 });
    const me = [...mine].sort((a, b) => (text(b.status) === "Active") - (text(a.status) === "Active"))[0];
    if (!me) return res.status(404).json({ error: "No Employee record is linked to this login." });

    if (kind === "card") {
      if (text(req.query.who) === "manager") {
        const boss = await employeeRow(svcOrigin, auth, text(me.reports_to));
        return res.status(200).json(boss ? await card(svcOrigin, auth, boss) : { empty: true });
      }
      return res.status(200).json(await card(svcOrigin, auth, me));
    }

    if (kind === "team") return res.status(200).json(await seatTeam(svcOrigin, auth, text(me.custom_role_profile)));

    // kind === "profile": manager name, seat territory, own submitted slips.
    const [boss, territory, slips] = await Promise.all([
      employeeRow(svcOrigin, auth, text(me.reports_to)).catch(() => null),
      seatTerritory(svcOrigin, auth, text(me.custom_role_profile)),
      list(svcOrigin, auth, "Salary Slip", {
        fields: SLIP_FIELDS,
        filters: [["employee", "=", me.name], ["docstatus", "=", 1]],
        orderBy: "start_date desc",
        limit: 36,
      }),
    ]);
    let latest = null;
    if (slips[0]) {
      const doc = (await erpGet(svcOrigin, auth, `/api/resource/Salary%20Slip/${encodeURIComponent(slips[0].name)}`)).data;
      if (doc?.employee === me.name) {
        latest = {
          ...pick(doc, [...SLIP_FIELDS, "total_working_days", "payment_days", "leave_without_pay"]),
          earnings: (doc.earnings || []).map((r) => pick(r, SLIP_ROW)),
          deductions: (doc.deductions || []).map((r) => pick(r, SLIP_ROW)),
          leave_details: (doc.leave_details || []).map((r) => pick(r, LEAVE_ROW)),
        };
      }
    }
    return res.status(200).json({
      employee: me.name,
      boss: boss ? { name: boss.name, employee_name: boss.employee_name } : null,
      seatTerritory: territory,
      slips,
      latestSlip: latest,
    });
  } catch (error) {
    console.error("my-employee:", kind, error?.message);
    return res.status(502).json({ error: "The ERP could not be read just now." });
  }
}
