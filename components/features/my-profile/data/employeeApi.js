/* The signed-in person's own employee data, read with their own ERP token.
 *
 * Shared by the Employee Profile Card and the My Profile page, so a page that
 * shows both reads the Employee record once (cached per endpoint + token).
 * Only the token is needed: the URL defaults to the app's configured ERP.
 *
 * Who the token belongs to comes from frappe.auth.get_logged_user, then the
 * Employee whose user_id is that login -- Active record first, because the ERP
 * hands a departed person's login to their replacement.
 *
 * Every read has two routes (REST first, GraphQL second): GraphQL rejects a
 * whole query over one odd field, REST refuses some list reads. A 403 is
 * re-thrown -- the other route is refused the same way. */

import { cached, gql, loggedUser, makeConn as makeErpConn } from "../../support-report/data/erpClient";

/* ------------------------------ connection ------------------------------ */

/* NEXT_PUBLIC_* vars are only inlined when read by their literal name. */
export function envEndpoint() {
  const byKey = {
    UAT: process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT_UAT,
    ERP: process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT_ERP,
  };
  const key = String(process.env.NEXT_PUBLIC_GRAPHQL_DEFAULT_ENDPOINT || "").toUpperCase();
  return byKey[key] || byKey.UAT || byKey.ERP || "";
}

/* The app's ERP. On App Hosting the NEXT_PUBLIC_* endpoints exist only at
   runtime, so the bundle has none: ask our own server once. */
let endpointPromise = null;
export function resolveEndpoint(url) {
  const given = String(url || "").trim() || envEndpoint();
  if (given) return Promise.resolve(given);
  if (!endpointPromise) {
    endpointPromise = fetch("/api/erp/my-employee?kind=endpoint")
      .then((r) => r.json())
      .then((j) => {
        if (!j?.endpoint) throw new Error(j?.error || "No ERP is configured.");
        return j.endpoint;
      });
    endpointPromise.catch(() => {
      endpointPromise = null;
    });
  }
  return endpointPromise;
}

/* makeConn once the endpoint is known. */
export async function connect({ url, token }) {
  return makeConn({ url: await resolveEndpoint(url), token });
}

export function makeConn({ url, token }) {
  const endpoint = String(url || "").trim() || envEndpoint();
  try {
    return makeErpConn({ url: endpoint, token });
  } catch (e) {
    throw new Error(String(e.message).replace("Support Report needs the ERP GraphQL URL and token passed as props.", "Needs the signed-in user's ERP token.").replace("Support Report", "Profile"));
  }
}

/* ------------------------------ transports ------------------------------ */

function cleanMessage(json, status) {
  let msg = json?.exception || json?.exc_type || `HTTP ${status}`;
  try {
    msg = JSON.parse(JSON.parse(json._server_messages)[0]).message || msg;
  } catch {
    /* keep msg */
  }
  return String(msg).replace(/<[^>]*>/g, "").replace(/^[\w.]+Error:\s*/, "");
}

async function rest(conn, path) {
  const res = await fetch(conn.origin + path, {
    headers: { Accept: "application/json", Authorization: conn.authToken },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.exc_type) {
    const err = new Error(cleanMessage(json, res.status));
    err.status = res.status;
    throw err;
  }
  return json;
}

const listPath = (doctype, { fields, filters, orderBy, limit }) =>
  `/api/resource/${encodeURIComponent(doctype)}?` +
  new URLSearchParams({
    fields: JSON.stringify(fields),
    filters: JSON.stringify(filters || []),
    ...(orderBy ? { order_by: orderBy } : {}),
    limit_page_length: String(limit || 20),
  });

/* First route that answers wins; a 403 stops the chain (the next one is refused too). */
async function firstAnswer(routes) {
  let last;
  for (const route of routes) {
    try {
      return await route();
    } catch (e) {
      if (e?.status === 403) throw e;
      last = e;
    }
  }
  throw last || new Error("The ERP did not answer.");
}

const eq = (fieldname, value) => ({ fieldname, operator: "EQ", value });
const edges = (d, key) => (d?.[key]?.edges || []).map((e) => e.node);

/* Our own server reads what this person's ERP roles hide from them (a rep
   with no Employee role can't read their Salary Slips; a Department user
   permission hides their manager). The token only proves who is asking; the
   server answers for that person alone. */
function fromServer(conn, kind, params = {}) {
  return cached(conn, `emp-server|${kind}|${JSON.stringify(params)}`, async () => {
    const q = new URLSearchParams({ kind, endpoint: conn.endpointUrl, ...params });
    const res = await fetch(`/api/erp/my-employee?${q}`, { headers: { "x-erp-token": conn.authToken } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return json;
  });
}

/* -------------------------------- reads -------------------------------- */

const isActive = (row) => String(row?.status || "").toUpperCase() === "ACTIVE";

/* The token's own Employee docname. `employee` skips the login lookup. */
export function fetchMyEmployeeId(conn, employee) {
  if (employee) return Promise.resolve(String(employee).trim());
  return cached(conn, "emp-me-id", async () => {
    const login = await loggedUser(conn);
    if (!login) throw new Error("The ERP did not say who this token belongs to.");
    const rows = await firstAnswer([
      async () =>
        (await rest(conn, listPath("Employee", { fields: ["name", "status"], filters: [["user_id", "=", login]], limit: 5 }))).data,
      async () =>
        edges(
          await gql(conn, `query MyEmployee($f: [DBFilterInput]) { Employees(first: 5, filter: $f) { edges { node { name status } } } }`, {
            f: [eq("user_id", login)],
          }),
          "Employees",
        ),
    ]);
    const me = [...(rows || [])].sort((a, b) => isActive(b) - isActive(a))[0];
    if (!me) throw new Error("No Employee record is linked to this login.");
    return me.name;
  });
}

const EMPLOYEE_GQL_FIELDS = `
  name employee_name status gender date_of_birth date_of_joining image user_id
  company__name department__name designation__name employment_type__name branch__name
  reports_to__name fsl_hq__name custom_territory__name custom_role_profile__name custom_work_state
  cell_number personal_email company_email
  fsl_current_address_line1 fsl_current_address_line2 fsl_current_city fsl_current_state fsl_current_pincode
  person_to_be_contacted emergency_phone_number relation
  holiday_list__name leave_approver__name expense_approver__name
  salary_mode bank_name bank_ac_no custom_ifsc_code pan_number provident_fund_account custom_epf_account_number
  marital_status blood_group
`;

/* GraphQL names Links `x__name`; give them the REST document's plain names. */
function fromGql(node) {
  const out = {};
  for (const [k, v] of Object.entries(node || {})) out[k.replace(/__name$/, "")] = v;
  return out;
}

/* One whole Employee document. REST returns every field and child table. */
export function fetchEmployee(conn, id) {
  return cached(conn, `emp-doc|${id}`, () =>
    firstAnswer([
      async () => (await rest(conn, `/api/resource/Employee/${encodeURIComponent(id)}`)).data,
      async () => {
        const rows = edges(
          await gql(conn, `query EmployeeDoc($f: [DBFilterInput]) { Employees(first: 1, filter: $f) { edges { node { ${EMPLOYEE_GQL_FIELDS} } } } }`, {
            f: [eq("name", id)],
          }),
          "Employees",
        );
        if (!rows[0]) throw new Error(`Employee ${id} was not found.`);
        return fromGql(rows[0]);
      },
    ]),
  );
}

/* Just a colleague's name + designation (the manager on "Reports to"). Many
   tokens may not open another person's Employee record; null then. */
export function fetchEmployeeName(conn, id) {
  if (!id) return Promise.resolve(null);
  return cached(conn, `emp-name|${id}`, async () => {
    try {
      return await firstAnswer([
        async () => {
          const rows = (await rest(conn, listPath("Employee", { fields: ["name", "employee_name", "designation"], filters: [["name", "=", id]], limit: 1 }))).data;
          if (!rows?.[0]) throw new Error("not found");
          return rows[0];
        },
        async () => {
          const rows = edges(
            await gql(conn, `query EmployeeName($f: [DBFilterInput]) { Employees(first: 1, filter: $f) { edges { node { name employee_name designation__name } } } }`, {
              f: [eq("name", id)],
            }),
            "Employees",
          );
          if (!rows[0]) throw new Error("not found");
          return fromGql(rows[0]);
        },
      ]);
    } catch {
      return null;
    }
  });
}

/* The seat's (Role Profile's) territory -- the HQ the role works, which is
   what "Territory" means here. It can differ from the person's own HQ
   (ABM2-ELBR-CO-ERO works HQ-Salem). null when the seat can't be read. */
export function fetchSeatTerritory(conn, seat) {
  if (!seat) return Promise.resolve(null);
  return cached(conn, `seat-territory|${seat}`, async () => {
    try {
      return await firstAnswer([
        async () => {
          const rows = (await rest(conn, listPath("Role Profile", { fields: ["name", "custom_territory"], filters: [["name", "=", seat]], limit: 1 }))).data;
          if (!rows?.[0]) throw new Error("not found");
          return text(rows[0].custom_territory) || null;
        },
        async () => {
          const rows = edges(
            await gql(conn, `query SeatTerritory($f: [DBFilterInput]) { RoleProfiles(first: 1, filter: $f) { edges { node { name custom_territory__name } } } }`, {
              f: [eq("name", seat)],
            }),
            "RoleProfiles",
          );
          if (!rows[0]) throw new Error("not found");
          return text(rows[0].custom_territory__name) || null;
        },
      ]);
    } catch {
      return null;
    }
  });
}

/* HRMS's own leave balances (the leave form's call). */
export function fetchLeaveDetails(conn, employee, date) {
  return cached(conn, `emp-leave|${employee}|${date}`, async () => {
    const q = new URLSearchParams({ employee, date });
    const json = await rest(conn, `/api/method/hrms.hr.doctype.leave_application.leave_application.get_leave_details?${q}`);
    return json.message || {};
  });
}

const SLIP_FIELDS = ["name", "start_date", "end_date", "posting_date", "gross_pay", "total_deduction", "net_pay", "status", "bank_name", "bank_account_no"];

/* Submitted Salary Slips, newest first. */
export function fetchSalarySlips(conn, employee, limit = 36) {
  return cached(conn, `emp-slips|${employee}`, () =>
    firstAnswer([
      async () =>
        (
          await rest(
            conn,
            listPath("Salary Slip", { fields: SLIP_FIELDS, filters: [["employee", "=", employee], ["docstatus", "=", 1]], orderBy: "start_date desc", limit }),
          )
        ).data || [],
      async () =>
        edges(
          await gql(
            conn,
            `query MySlips($f: [DBFilterInput], $first: Int) { SalarySlips(first: $first, filter: $f, sortBy: { field: START_DATE, direction: DESC }) { edges { node { ${SLIP_FIELDS.join(" ")} } } } }`,
            { f: [eq("employee", employee), eq("docstatus", 1)], first: limit },
          ),
          "SalarySlips",
        ),
    ]),
  );
}

/* One whole Salary Slip, with earnings/deductions rows. */
export function fetchSalarySlip(conn, name) {
  return cached(conn, `emp-slip|${name}`, async () => (await rest(conn, `/api/resource/Salary%20Slip/${encodeURIComponent(name)}`)).data);
}

/* Files HR attached to the Employee record. */
export function fetchEmployeeFiles(conn, employee) {
  return cached(conn, `emp-files|${employee}`, async () =>
    (
      await rest(
        conn,
        listPath("File", {
          fields: ["name", "file_name", "file_url", "file_size", "creation", "is_private"],
          filters: [["attached_to_doctype", "=", "Employee"], ["attached_to_name", "=", employee], ["is_folder", "=", 0]],
          orderBy: "creation desc",
          limit: 100,
        }),
      )
    ).data || [],
  );
}

/* ------------------------------ team tree ------------------------------- */

const TEAM_FIELDS = ["name", "employee_name", "designation", "status", "custom_role_profile", "fsl_hq", "reports_to", "image"];
const IN_CHUNK = 50; // an `in` filter travels in the URL

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/* Employees whose reports_to is one of `ids`. REST `in` first; GraphQL, one
   manager at a time, if REST refuses the list. */
async function reportsOf(conn, ids, extra = []) {
  const out = [];
  for (const part of chunk(ids, IN_CHUNK)) {
    const rows = await firstAnswer([
      async () =>
        (await rest(conn, listPath("Employee", { fields: TEAM_FIELDS, filters: [["reports_to", "in", part], ...extra], orderBy: "employee_name asc", limit: 2000 }))).data || [],
      async () => {
        const all = [];
        for (const id of part) {
          all.push(
            ...edges(
              await gql(
                conn,
                `query Reports($f: [DBFilterInput]) { Employees(first: 2000, filter: $f) { edges { node { name employee_name designation__name status custom_role_profile__name fsl_hq__name reports_to__name image } } } }`,
                { f: [eq("reports_to", id)] },
              ),
              "Employees",
            ).map(fromGql),
          );
        }
        return all;
      },
    ]);
    out.push(...rows);
  }
  return out;
}

/* Seats (custom_role_profile) that an Active employee holds, among `seats`. */
async function activeSeatsAmong(conn, seats) {
  const held = new Set();
  for (const part of chunk(seats, IN_CHUNK)) {
    try {
      const rows = (await rest(conn, listPath("Employee", { fields: ["custom_role_profile"], filters: [["custom_role_profile", "in", part], ["status", "=", "Active"]], limit: 2000 }))).data || [];
      rows.forEach((r) => held.add(r.custom_role_profile));
    } catch {
      /* unknown: treat every seat as taken, so leftovers stay hidden */
      part.forEach((x) => held.add(x));
    }
  }
  return held;
}

/* One level of the reporting tree under `managerId`: the people reporting to
   them, each with how many report to THEM (so the UI knows who opens).
   Walks Employee.reports_to -- the ERP's lft/rgt tree numbers are stale.
   Left people still pointing at a promoted manager are dropped, unless they
   hold a seat nobody Active holds (a real empty chair, shown "Vacant") or
   someone still reports to them. */
export function loadTeamLevel(conn, managerId) {
  return cached(conn, `emp-team|${managerId}`, async () => {
    const kids = (await reportsOf(conn, [managerId])).filter((r) => r.name && r.name !== managerId);
    if (!kids.length) return [];

    const grand = await reportsOf(conn, kids.map((k) => k.name));
    const counts = new Map();
    for (const g of grand) {
      if (g.name === g.reports_to) continue;
      const active = !text(g.status) || isActive(g);
      if (active) counts.set(g.reports_to, (counts.get(g.reports_to) || 0) + 1);
      else if (!counts.has(g.reports_to)) counts.set(g.reports_to, 0);
    }

    const inactiveSeats = [...new Set(kids.filter((k) => text(k.status) && !isActive(k)).map((k) => text(k.custom_role_profile)).filter(Boolean))];
    const held = inactiveSeats.length ? await activeSeatsAmong(conn, inactiveSeats) : new Set();

    return kids
      .map((k) => {
        const active = !text(k.status) || isActive(k);
        const seat = text(k.custom_role_profile);
        const vacant = !active && seat && !held.has(seat);
        return {
          id: k.name,
          name: text(k.employee_name) || k.name,
          designation: text(k.designation),
          hq: text(k.fsl_hq),
          seat,
          status: active ? "Active" : vacant ? "Vacant" : titleCase(k.status),
          active,
          teamCount: counts.get(k.name) || 0,
          hasTeam: counts.has(k.name),
          avatarUrl: absoluteFileUrl(conn, k.image),
        };
      })
      .filter((m) => m.active || m.status === "Vacant" || m.teamCount > 0)
      .sort((a, b) => b.active - a.active || b.hasTeam - a.hasTeam || a.name.localeCompare(b.name));
  });
}

/* A private ERP file as a Blob, through our proxy with the user's own token
   (the ERP sends no CORS header on file GETs). The ERP decides access. */
export async function fetchErpFile(conn, path) {
  const params = new URLSearchParams({ endpoint: conn.endpointUrl, path });
  const res = await fetch(`/api/erp/claim-file?${params}`, { headers: { "x-erp-token": conn.authToken } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.blob();
}

/* ------------------------------- formatting ------------------------------ */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
}

export function fmtDate(iso) {
  const p = parts(iso);
  return p ? `${String(p.d).padStart(2, "0")} ${MONTHS[p.m]} ${p.y}` : "";
}

const inr = (n) =>
  n === null || n === undefined || n === "" || Number.isNaN(Number(n))
    ? ""
    : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;

const num = (n) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const dept = (v) => text(v).replace(/ - ELPL$/, "");
const titleCase = (s) => text(s).toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (_, a, b) => a + b.toUpperCase());

function tenure(iso, today = new Date()) {
  const p = parts(iso);
  if (!p) return "";
  let months = (today.getFullYear() - p.y) * 12 + (today.getMonth() - p.m) - (today.getDate() < p.d ? 1 : 0);
  if (months < 0) return "";
  const y = Math.floor(months / 12);
  months %= 12;
  return [y ? `${y} yr${y > 1 ? "s" : ""}` : "", months ? `${months} mo` : ""].filter(Boolean).join(" ") || "New";
}

const mask = (v, keep = 4) => {
  const s = text(v);
  return s.length > keep ? `${"•".repeat(Math.min(8, s.length - keep))}${s.slice(-keep)}` : s;
};

export function absoluteFileUrl(conn, url) {
  const u = text(url);
  if (!u) return "";
  if (/^(https?:|data:)/i.test(u)) return u;
  return u.startsWith("/") ? conn.origin + u : "";
}

function address(e) {
  const line1 = text(e.fsl_current_address_line1);
  const extra = [e.fsl_current_address_line2, e.fsl_current_city, e.fsl_current_state, e.fsl_current_pincode]
    .map(text)
    .filter((p) => p && !line1.toLowerCase().includes(p.toLowerCase()));
  return [line1, ...extra].filter(Boolean).join(", ");
}

/* Drop rows with no value so a section never shows a blank field. */
const rows = (list) => list.filter((r) => text(r.value));

/* --------------------------------- card --------------------------------- */

/* The Employee Profile Card's fields. who = "self" | "manager". */
export async function loadEmployeeCard(conn, { employee, who = "self" } = {}) {
  try {
    const card = await readCardDirect(conn, { employee, who });
    const bossHidden = card.reportsToId && card.reportsTo === card.reportsToId;
    if (card.empty || employee || (!bossHidden && !card.seatHidden)) return card;
    // Manager's name or the seat's territory hidden from this token.
    const viaServer = await fromServer(conn, "card", { who }).catch(() => null);
    return viaServer && viaServer.id === card.id ? { ...card, reportsTo: viaServer.reportsTo || card.reportsTo, territory: viaServer.territory || card.territory } : card;
  } catch (e) {
    if (employee) throw e;
    return fromServer(conn, "card", { who });
  }
}

async function readCardDirect(conn, { employee, who }) {
  const myId = await fetchMyEmployeeId(conn, employee);
  let id = myId;
  if (who === "manager") {
    const mine = await fetchEmployee(conn, myId);
    id = text(mine.reports_to);
    if (!id) return { empty: true };
  }
  const e = await fetchEmployee(conn, id);
  const [boss, seatTerritory] = await Promise.all([
    fetchEmployeeName(conn, e.reports_to),
    fetchSeatTerritory(conn, text(e.custom_role_profile)),
  ]);
  return {
    id: e.name,
    name: text(e.employee_name) || e.name,
    designation: text(e.designation),
    status: text(e.status),
    hq: text(e.fsl_hq),
    email: text(e.company_email) || (/^vacant/i.test(text(e.user_id)) ? "" : text(e.user_id)),
    employeeCode: e.name,
    territory: seatTerritory || text(e.custom_territory) || text(e.fsl_hq),
    reportsTo: text(boss?.employee_name) || text(e.reports_to),
    reportsToId: text(e.reports_to),
    seatHidden: !!text(e.custom_role_profile) && !seatTerritory,
    avatarUrl: absoluteFileUrl(conn, e.image),
  };
}

/* ------------------------------ profile page ----------------------------- */

function shapeProfile(conn, e, boss, seatTerritory) {
  const name = text(e.employee_name) || e.name;
  const emergency = text(e.person_to_be_contacted) ? `${text(e.person_to_be_contacted)}${text(e.relation) ? ` (${text(e.relation).toLowerCase()})` : ""}` : "";
  const bossText = boss ? `${text(boss.employee_name) || boss.name} (${boss.name})` : text(e.reports_to);
  const insurance = (Array.isArray(e.custom_employee_insurance_table) ? e.custom_employee_insurance_table : []).flatMap((row) =>
    Object.entries(row)
      .filter(([k, v]) => !/^(name|owner|creation|modified|modified_by|docstatus|idx|parent|parentfield|parenttype|doctype)$/.test(k) && text(v))
      .map(([k, v]) => ({ label: titleCase(k.replace(/^custom_/, "").replace(/_/g, " ")), value: /date/.test(k) ? fmtDate(v) : text(v), copy: /number|no$/.test(k) })),
  );

  return {
    company: { name: text(e.company) },
    employee: {
      name,
      id: e.name,
      userId: /^vacant/i.test(text(e.user_id)) ? "" : text(e.user_id),
      imageUrl: absoluteFileUrl(conn, e.image),
      initials: name.charAt(0).toUpperCase(),
      status: titleCase(e.status),
      designation: text(e.designation),
      headquarters: text(e.fsl_hq),
      department: dept(e.department),
      division: "",
      employeeCode: e.name,
      joinedOn: e.date_of_joining ? `Joined ${fmtDate(e.date_of_joining)}` : "",
      tenure: tenure(e.date_of_joining),
    },
    personalInfo: {
      overviewNote: `ERP - Employee ${e.name}`,
      overview: rows([
        { label: "Full name", value: name },
        { label: "Gender", value: text(e.gender) },
        { label: "Date of birth", value: fmtDate(e.date_of_birth) },
        { label: "Date of joining", value: fmtDate(e.date_of_joining) },
        { label: "Employee code", value: e.name, copy: true },
        { label: "Blood group", value: text(e.blood_group) },
        { label: "Marital status", value: text(e.marital_status) },
      ]),
      contactNote: "Corrections go through the Help desk",
      contact: rows([
        { label: "Company email", value: text(e.company_email), copy: true },
        { label: "Personal email", value: text(e.personal_email), copy: true },
        { label: "Cell number", value: text(e.cell_number), copy: true },
        { label: "Current address", value: address(e), copy: true },
        { label: "Emergency contact", value: emergency },
        { label: "Emergency number", value: text(e.emergency_phone_number), copy: true },
      ]),
    },
    roleDetails: {
      reportingNote: "Maintained by HR - ERP Employee record",
      reporting: rows([
        { label: "Designation", value: text(e.designation) },
        { label: "Department", value: dept(e.department) },
        { label: "Headquarters", value: text(e.fsl_hq) },
        { label: "Employment type", value: text(e.employment_type) },
        { label: "Reports to", value: bossText },
        { label: "Role profile", value: text(e.custom_role_profile), copy: true },
        { label: "Territory", value: seatTerritory || text(e.custom_territory) },
        { label: "Branch", value: text(e.branch) },
        { label: "Work state", value: text(e.custom_work_state) },
        { label: "Leave approver", value: text(e.leave_approver) },
        { label: "Expense approver", value: text(e.expense_approver) },
        { label: "Holiday list", value: text(e.holiday_list) },
      ]),
    },
    accountDetails: {
      salaryNote: "Account masked by default",
      salary: rows([
        { label: "Bank name", value: text(e.bank_name) },
        { label: "Account number", value: text(e.bank_ac_no), maskedValue: mask(e.bank_ac_no), reveal: true, copy: true },
        { label: "IFSC code", value: text(e.custom_ifsc_code || e.ifsc_code), copy: true },
        { label: "Salary mode", value: text(e.salary_mode) },
      ]),
      statutoryNote: "Sourced from payroll master",
      statutory: rows([
        { label: "PAN", value: text(e.pan_number), maskedValue: mask(e.pan_number), reveal: true, copy: true },
        { label: "EPF number", value: text(e.custom_epf_account_number), maskedValue: mask(e.custom_epf_account_number), reveal: true, copy: true },
        { label: "PF account", value: text(e.provident_fund_account), copy: true },
      ]),
      insuranceNote: insurance.length ? "Group Mediclaim" : "No policy on record",
      insuranceCoverage: null,
      insurance,
    },
  };
}

function shapeLeave(details, holidayList, today) {
  const alloc = details?.leave_allocation || {};
  const items = Object.entries(alloc).map(([type, a]) => ({
    label: type,
    value: num(a?.remaining_leaves),
    caption: `Allocated ${num(a?.total_leaves)} - Used ${num(a?.leaves_taken)}`,
  }));
  if (items.length) {
    const total = Object.values(alloc).reduce((s, a) => s + Number(a?.remaining_leaves || 0), 0);
    items.push({ label: "Total available", value: `${num(total)} days`, caption: "Across all leave types", strong: true });
  }
  return { note: [`As on ${fmtDate(today)}`, text(holidayList)].filter(Boolean).join(" - "), items };
}

/* Older ERPs: the latest slip carries the same balances. */
function leaveFromSlip(slip) {
  const alloc = {};
  for (const r of slip?.leave_details || []) {
    alloc[r.leave_type] = { remaining_leaves: r.available_leaves, total_leaves: r.total_allocated_leaves, leaves_taken: r.used_leaves };
  }
  return { leave_allocation: alloc };
}

/* Indian fiscal year of a date: Apr-Mar. */
function fyOf(iso) {
  const p = parts(iso);
  if (!p) return "";
  const start = p.m >= 3 ? p.y : p.y - 1;
  return `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

const monthLabel = (iso) => {
  const p = parts(iso);
  return p ? `${LONG_MONTHS[p.m]} ${p.y}` : "";
};

function period(start, end) {
  const a = parts(start);
  const b = parts(end);
  if (!a || !b) return "";
  return `${String(a.d).padStart(2, "0")} ${MONTHS[a.m]} - ${fmtDate(end)}`;
}

function shapePayslips(list, full) {
  const slips = (list || []).map((s) => ({
    name: s.name,
    month: monthLabel(s.start_date),
    period: period(s.start_date, s.end_date),
    gross: inr(s.gross_pay),
    deductions: inr(s.total_deduction),
    netPay: inr(s.net_pay),
    status: text(s.status) || "Submitted",
  }));
  const fiscalYears = [...new Set((list || []).map((s) => fyOf(s.start_date)).filter(Boolean))];
  const latest = list?.[0];
  const bank = (s) => [text(s?.bank_name), s?.bank_account_no ? `••••${text(s.bank_account_no).slice(-4)}` : ""].filter(Boolean).join(" ");

  const summary = [];
  if (latest) {
    const fy = fyOf(latest.start_date);
    const inFy = list.filter((s) => fyOf(s.start_date) === fy);
    const sum = (k) => inFy.reduce((t, s) => t + Number(s[k] || 0), 0);
    const first = inFy[inFy.length - 1];
    summary.push(
      { label: `Net pay - ${monthLabel(latest.start_date)}`, value: inr(latest.net_pay), caption: [`Credited ${fmtDate(latest.posting_date)}`, bank(latest)].filter(Boolean).join(" - "), strong: true },
      { label: `Gross pay - ${fy}`, value: inr(sum("gross_pay")), caption: `${MONTHS[parts(first.start_date).m]} ${parts(first.start_date).y} - ${MONTHS[parts(latest.start_date).m]} ${parts(latest.start_date).y}, ${inFy.length} slip${inFy.length > 1 ? "s" : ""}` },
      { label: `Deductions - ${fy}`, value: inr(sum("total_deduction")), caption: "PF, professional tax and TDS" },
      { label: `Net paid - ${fy}`, value: inr(sum("net_pay")), caption: "Take-home to date", strong: true },
    );
  }

  let selectedSlip = null;
  const s = full || latest;
  if (s) {
    const detail = (rowsIn) =>
      (rowsIn || [])
        .filter((r) => !r.statistical_component && !r.do_not_include_in_total)
        .map((r) => ({ label: r.salary_component, value: inr(r.amount), ytd: r.year_to_date ? inr(r.year_to_date) : undefined }));
    selectedSlip = {
      name: s.name,
      title: monthLabel(s.start_date),
      subtitle: s.name,
      netPay: inr(s.net_pay),
      creditText: bank(s) ? `Credited to ${bank(s)}` : "",
      earnings: detail(full?.earnings),
      grossPay: inr(s.gross_pay),
      deductions: detail(full?.deductions),
      totalDeductions: inr(s.total_deduction),
      meta: rows([
        { label: "Working days", value: full ? num(full.total_working_days) : "" },
        { label: "Payment days", value: full ? num(full.payment_days) : "" },
        { label: "Leave without pay", value: full && Number(full.leave_without_pay) ? num(full.leave_without_pay) : "" },
        { label: "Posted on", value: fmtDate(s.posting_date) },
      ]),
    };
  }

  return { summary, fiscalYears, slips, selectedSlip };
}

function shapeDocuments(conn, files, imageUrl) {
  const items = (files || [])
    .filter((f) => text(f.file_url) && text(f.file_url) !== text(imageUrl))
    .map((f) => {
      const ext = (text(f.file_name).split(".").pop() || "").toUpperCase();
      const kb = Number(f.file_size || 0) / 1024;
      return {
        name: text(f.file_name).replace(/\.[^.]+$/, "") || f.name,
        issued: f.creation ? `Issued ${fmtDate(f.creation)}` : "",
        format: ext.length <= 5 ? ext : "",
        size: kb ? (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`) : "",
        // Private files need the user's token, which a plain link cannot carry.
        ...(Number(f.is_private) || /^\/private\//.test(text(f.file_url))
          ? { download: () => fetchErpFile(conn, text(f.file_url)) }
          : { url: absoluteFileUrl(conn, f.file_url) }),
      };
    });
  return { note: "Issued by HR - view and download only", items };
}

const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const settle = (p) => p.then((value) => ({ value }), (error) => ({ error }));

/* Everything the My Profile page shows, in its four prop shapes. A section
   whose read fails comes back empty with its message in `errors`; only a
   failed Employee read fails the whole load. */
export async function loadMyProfile(conn, { employee } = {}) {
  const id = await fetchMyEmployeeId(conn, employee);
  const e = await fetchEmployee(conn, id);
  const today = isoToday();

  let [boss, seatTerritory, leave, slips, files] = await Promise.all([
    fetchEmployeeName(conn, e.reports_to),
    fetchSeatTerritory(conn, text(e.custom_role_profile)),
    settle(fetchLeaveDetails(conn, id, today)),
    settle(fetchSalarySlips(conn, id)),
    settle(fetchEmployeeFiles(conn, id)),
  ]);
  let latestName = slips.value?.[0]?.name;
  let full = latestName ? await settle(fetchSalarySlip(conn, latestName)) : { value: null };

  // What this token can't read (own slips, manager, seat), the server fills
  // in -- for this person only, and never when another employee was named.
  if (!employee && (!slips.value?.length || full.error || !boss || (text(e.custom_role_profile) && !seatTerritory))) {
    const extra = await settle(fromServer(conn, "profile"));
    const x = extra.value;
    if (x && x.employee === id) {
      if (!boss && x.boss) boss = x.boss;
      if (!seatTerritory && x.seatTerritory) seatTerritory = x.seatTerritory;
      if (!slips.value?.length && x.slips?.length) {
        slips = { value: x.slips };
        latestName = x.slips[0].name;
        full = { value: x.latestSlip };
      } else if (full.error && x.latestSlip?.name === latestName) {
        full = { value: x.latestSlip };
      }
    }
  }

  const leaveDetails = leave.value && Object.keys(leave.value.leave_allocation || {}).length ? leave.value : full.value ? leaveFromSlip(full.value) : leave.value;
  const profile = shapeProfile(conn, e, boss, seatTerritory);

  const errors = {};
  if (leave.error && !full.value) errors.leaveBalance = leave.error.message;
  if (slips.error) errors.payslips = slips.error.message;
  if (files.error && files.error.status !== 403) errors.documents = files.error.message;

  return {
    profile,
    leaveBalance: shapeLeave(leaveDetails, e.holiday_list, today),
    payslips: shapePayslips(slips.value, full.value),
    documents: shapeDocuments(conn, files.value, e.image),
    errors,
  };
}
