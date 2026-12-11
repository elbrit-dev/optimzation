/**
 * doctorSave — the only two things the Doctor page writes to ERP, and the
 * reads they need. Everything runs as the SIGNED-IN USER (the bound Erp Url +
 * Auth Token), never a service account, so ERP's own permissions decide.
 *
 *   resolveRequester      READ   The reader's BE seat, team and ABM / RBM seats
 *                                (the same org read the doctor detail makes).
 *   readSupportCounts     READ   How many Doctor Support rows each doctor has in
 *                                the last 6 months (a "supporting" doctor is
 *                                force-inactivated, as the design shows).
 *   sendInactivation      WRITE  One "MSL Delete Request" per doctor.
 *   createClinicAddress   WRITE  A clinic or hospital for the doctor, through
 *                                ERP's save_doctor_location helper
 *                                (saveLocationBody builds what is sent).
 *
 * The two writes are called ONLY when the page's "Save to ERP" setting is on;
 * with it off the callers show their success state with "Demo – not saved".
 *
 * Nothing in the app sent an "MSL Delete Request" before this file (checked
 * 9 Dec 2026), so there was no older code to reuse. The pattern (REST POST,
 * plain-words errors, the requester from the org read) copies the Add doctor
 * wizard's addDoctorErp.js, which another piece of work owns; this file keeps
 * its own copy so a change there cannot break Inactivate. On that day the
 * doctype existed on UAT only (not production) and only System Manager could
 * create one: on production ERP refuses and the reader is told so.
 */

import { makeConn } from "./features/support-report/data/erpClient";
// Reads are checked and asked again when ERP answers wrongly (erpChecked.js); saves are sent once.
import { askChecked } from "./erpChecked";
import { plusCode } from "./doctorLocations";

export const DELETE_DOCTYPE = "MSL Delete Request";

export function isBound({ erpUrl, authToken } = {}) {
  return !!(String(erpUrl ?? "").trim() && String(authToken ?? "").trim());
}

/** An ERP answer that was not OK, with the words shown for it. */
export class SaveError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "SaveError";
    this.status = status;
  }
}

function serverMessage(json) {
  try {
    const first = JSON.parse(json?._server_messages ?? "[]")[0];
    const msg = first ? JSON.parse(first).message : null;
    if (msg) return String(msg);
  } catch {
    /* not in that shape */
  }
  return json?.exception ? String(json.exception).replace(/^[\w.]+Error:\s*/, "") : "";
}
const plain = (s) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 200);

function connOf({ erpUrl, authToken }) {
  try {
    return makeConn({ url: erpUrl, token: authToken });
  } catch {
    throw new SaveError("The ERP address on this page is not right, so nothing can be saved.");
  }
}

/**
 * One ERP request. `opts.says`: for a 403 or 417 that carries ERP's own words
 * (_server_messages), show those words; `opts.missing`: the words for a 404
 * (this ERP does not have the method yet).
 */
async function rest(conn, path, init, what, opts = {}) {
  let res;
  try {
    res = await fetch(conn.origin + path, {
      ...init,
      headers: { Accept: "application/json", Authorization: conn.authToken, ...(init?.headers ?? {}) },
    });
  } catch {
    throw new SaveError("Couldn't reach ERP. Check the internet and try again.");
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* an empty or HTML answer */
  }
  if (!res.ok) {
    const said = plain(serverMessage(json));
    if (opts.says && said && (res.status === 403 || res.status === 417)) throw new SaveError("ERP said: " + said, res.status);
    if (opts.missing && res.status === 404) throw new SaveError(opts.missing, 404);
    if (res.status === 401 || res.status === 403) {
      throw new SaveError(`ERP doesn't let your login save ${what} yet. Ask the ERP team to allow it.`, res.status);
    }
    if (res.status === 404 && /DoesNotExist/i.test(String(json?.exc_type ?? json?.exception ?? ""))) {
      throw new SaveError(`This ERP doesn't have ${what} yet.`, 404);
    }
    throw new SaveError(said ? "ERP said: " + said : `ERP couldn't save it (error ${res.status}). Try again.`, res.status);
  }
  return json;
}

function post(creds, doctype, doc, what) {
  return rest(
    connOf(creds),
    "/api/resource/" + encodeURIComponent(doctype),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc) },
    what,
  ).then((json) => json?.data ?? { ...doc });
}

/** ERP's date-time form, in the reader's own clock: "2026-12-09 14:05:00". */
function erpNow(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* -------------------------------------------------------------- requester */

const requesters = new Map();

/**
 * The reader as a requester:
 *   { seat, name, email, department, abm: { seat, name } | null, rbm: … | null }
 * or null when ERP has no Employee row for this login. The ABM and RBM are the
 * first seats of those kinds up the reader's reports_to chain. Kept per login;
 * a failed or empty answer is not kept, so the next try asks again.
 */
export function resolveRequester(creds) {
  const key = String(creds.erpUrl ?? "") + "|" + String(creds.authToken ?? "");
  if (requesters.has(key)) return requesters.get(key);
  const promise = (async () => {
    const [{ fetchOrg }, { viewerFromOrg }, { rolePrefix }] = await Promise.all([
      import("./DoctorDetail/lib/source"),
      import("./DoctorDetail/lib/loadDoctor"),
      import("./DoctorDetail/lib/erp"),
    ]);
    const org = await fetchOrg(connOf(creds));
    const me = viewerFromOrg(org);
    const row = me.row;
    if (!row) return null;
    const seatOf = (r) => r?.custom_role_profile || r?.role_id || "";
    const byId = new Map((org.rows ?? []).map((r) => [r.name, r]));
    let abm = null;
    let rbm = null;
    let cur = row;
    const seen = new Set([row.name]);
    while (cur?.reports_to && !seen.has(cur.reports_to)) {
      const boss = byId.get(cur.reports_to);
      if (!boss) break;
      seen.add(boss.name);
      const kind = rolePrefix(seatOf(boss));
      if (kind === "ABM" && !abm) abm = boss;
      if (kind === "RBM" && !rbm) rbm = boss;
      cur = boss;
    }
    const pick = (r) => (r ? { seat: seatOf(r), name: r.employee_name || "" } : null);
    return {
      seat: seatOf(row),
      name: row.employee_name || "",
      email: me.email || "",
      department: row.department || "",
      abm: pick(abm),
      rbm: pick(rbm),
    };
  })();
  requesters.set(key, promise);
  promise.then(
    (r) => { if (!r?.seat && requesters.get(key) === promise) requesters.delete(key); },
    () => { if (requesters.get(key) === promise) requesters.delete(key); },
  );
  return promise;
}

/* ---------------------------------------------------------------- support */

export const SUPPORT_MONTHS = 6;

/** The first day of the month SUPPORT_MONTHS back, "2026-06-01". */
function supportSince(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() - SUPPORT_MONTHS, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

const supportKnown = new Map();

/**
 * Doctor code -> how many Doctor Support rows it has in the last 6 months, in
 * one request for every code not asked before. A code ERP could not answer
 * for is left out (the caller treats it as "not supporting").
 */
export async function readSupportCounts(creds, codes) {
  const key = String(creds.erpUrl ?? "") + "|" + String(creds.authToken ?? "") + "|";
  const want = [...new Set(codes.map(String))].filter((c) => c && !supportKnown.has(key + c));
  if (want.length && isBound(creds)) {
    const since = supportSince();
    const head = want.map((_, i) => `$f${i}: [DBFilterInput]`).join(", ");
    const body = want.map((_, i) => `  s${i}: DoctorSupports(first: 1, filter: $f${i}) { totalCount }`).join("\n");
    const vars = Object.fromEntries(
      want.map((c, i) => [`f${i}`, [{ fieldname: "doctor", operator: "EQ", value: c }, { fieldname: "date", operator: "GTE", value: since }]]),
    );
    try {
      const data = await askChecked(connOf(creds), `query DoctorSupportCounts(${head}) {\n${body}\n}`, vars);
      want.forEach((c, i) => {
        const n = Number(data?.[`s${i}`]?.totalCount);
        if (Number.isFinite(n)) supportKnown.set(key + c, n);
      });
    } catch (e) {
      console.warn(`[DoctorList] Support check: ${String(e?.message ?? e).slice(0, 200)}`);
    }
  }
  const out = new Map();
  codes.forEach((c) => {
    if (supportKnown.has(key + c)) out.set(String(c), supportKnown.get(key + c));
  });
  return out;
}

/* ------------------------------------------------------------ inactivate */

/**
 * One "MSL Delete Request" per doctor, one after another.
 * `doctors`: [{ code, name, speciality, category, forced }].
 * -> { sent: [code], failed: [{ code, message }] }. A refusal that would
 * refuse every one (no rights, no doctype, no seat) stops at the first.
 */
export async function sendInactivation(creds, doctors, remarks) {
  if (!isBound(creds)) throw new SaveError("This page has no ERP login, so nothing can be saved.");
  let me;
  try {
    me = await resolveRequester(creds);
  } catch {
    throw new SaveError("Couldn't read your details from ERP. Try again.");
  }
  if (!me?.seat) throw new SaveError("Your seat wasn't found in ERP, so the request can't be sent.");
  const sent = [];
  const failed = [];
  const note = String(remarks ?? "").trim();
  for (const d of doctors) {
    const doc = {
      doctor: d.code,
      doctor_name: d.name || "",
      speciality: d.speciality || "",
      category: d.category || "",
      be_seat: me.seat,
      be_name: me.name,
      be_user: me.email,
      dept: me.department,
      abm_seat: me.abm?.seat || "",
      abm_name: me.abm?.name || "",
      rbm_seat: me.rbm?.seat || "",
      rbm_name: me.rbm?.name || "",
      // The doctype has no "forced" field: a supporting doctor's request
      // says so here, where the approver reads the rules matched.
      reasons: d.forced ? `Force inactivate: Doctor Support in the last ${SUPPORT_MONTHS} months` : "",
      be_remarks: note,
      status: "Pending",
      requested_by: me.email,
      requested_on: erpNow(),
    };
    try {
      await post(creds, DELETE_DOCTYPE, doc, "Inactivation requests");
      sent.push(d.code);
    } catch (e) {
      failed.push({ code: d.code, message: e?.message || "ERP couldn't save it." });
      if (e instanceof SaveError && (e.status === 401 || e.status === 403 || e.status === 404)) {
        doctors.slice(doctors.indexOf(d) + 1).forEach((x) => failed.push({ code: x.code, message: e.message }));
        break;
      }
    }
  }
  return { sent, failed };
}

/* ---------------------------------------------------------------- clinic */

/** The Address types a rep can pick for a new place. */
export const CLINIC_KINDS = Object.freeze(["Clinic", "Hospital"]);

const coord = (v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(6) : "");

/**
 * The ERP Address a new clinic or hospital becomes. It is no longer sent as
 * it is: saveLocationBody checks the place with it and takes its values
 * (ERP's save_doctor_location helper makes the Address). Its fields:
 *   address_type   the rep's choice, "Clinic" or "Hospital" (never "Doctor")
 *   address_title  the place's name
 *   address_line1/2, city, state, pincode, country  from the map search
 *   links          the doctor: [{ link_doctype: "Lead", link_name: code }]
 *   custom_latitude / custom_longitude   the picked point, text, 6 decimals
 *   custom_google_plus_code              its full Plus Code ("7M52XXXX+XX")
 *   gst_category   "Unregistered" (required on this ERP; doctors are not GST-registered)
 * `place`: { name, kind, line1, line2, street, city, state, pin, ll: [lat, lng] }.
 * Throws a SaveError (in plain words) when the place can't be saved.
 */
export function clinicAddressDoc(code, place) {
  const name = String(place?.name ?? "").trim();
  if (!code || !name) throw new SaveError("The place has no name, so it can't be saved.");
  const kind = CLINIC_KINDS.find((k) => k === place.kind);
  if (!kind) throw new SaveError(`Pick Clinic or Hospital for "${name}".`);
  const city = String(place.city || "").trim();
  // ERP needs a city on every Address; a made-up one would be worse than none.
  if (!city) throw new SaveError(`"${name}" has no town or city on the map, so it can't be saved. Pick another result.`);
  let line1 = String(place.line1 ?? "").trim();
  let line2 = String(place.line2 ?? "").trim();
  if (!line1 && !line2) line1 = String(place.street ?? "").trim();
  if (!line1) [line1, line2] = [line2 || city, ""];
  const [lat, lng] = Array.isArray(place.ll) ? place.ll : [];
  const latText = coord(lat);
  const lngText = coord(lng);
  const doc = {
    address_title: name.slice(0, 140),
    address_type: kind,
    address_line1: line1.slice(0, 240),
    address_line2: line2.slice(0, 240),
    city,
    state: String(place.state || ""),
    pincode: String(place.pin || ""),
    country: "India",
    gst_category: "Unregistered",
    links: [{ link_doctype: "Lead", link_name: code }],
  };
  if (latText && lngText) {
    doc.custom_latitude = latText;
    doc.custom_longitude = lngText;
    // From the same 6-decimal values that are saved, so the two always agree.
    doc.custom_google_plus_code = plusCode(Number(latText), Number(lngText));
  }
  return doc;
}

/* ------------------------------------------------- save_doctor_location */

/**
 * ERP's helper that saves a doctor's clinic or hospital. It exists on UAT ERP
 * now; live ERP gets it later, and the app talks to LIVE ERP, so until then
 * a real save there answers "not found" (Save to ERP is off, so nothing is
 * sent yet). The helper itself:
 *   - finds the same place already in ERP (same Google place id, or the same
 *     name and type within about 50 m) and links the doctor to it instead of
 *     making a second Address;
 *   - links the doctor (Lead), writes the Plus Code, and ticks the Lead's
 *     custom_address_created.
 * It answers { message: { status: "created" | "linked" | "already_linked",
 * address, doctor } }.
 */
export const SAVE_LOCATION_METHOD = "save_doctor_location";

/** The helper's answers, and the words the rep sees for each. */
export const SAVE_LOCATION_STATUS = Object.freeze(["created", "linked", "already_linked"]);

/**
 * What the helper is sent for one place -- exactly what createClinicAddress
 * posts and what demo mode prints:
 *   doctor, address_type ("Clinic" | "Hospital"), address_title,
 *   address_line1, address_line2, city, state, pincode, country,
 *   latitude, longitude (text, 6 decimals), google_place_id (Google places only)
 * The place is checked as before (clinicAddressDoc: a name, Clinic or
 * Hospital, a town), so what can be saved has not changed.
 * Throws a SaveError (in plain words) when the place can't be saved.
 */
export function saveLocationBody(code, place) {
  const doc = clinicAddressDoc(code, place);
  const body = {
    doctor: code,
    address_type: doc.address_type,
    address_title: doc.address_title,
    address_line1: doc.address_line1,
    address_line2: doc.address_line2,
    city: doc.city,
    state: doc.state,
    pincode: doc.pincode,
    country: doc.country,
    latitude: doc.custom_latitude || "",
    longitude: doc.custom_longitude || "",
  };
  const placeId = String(place?.placeId ?? "").trim();
  if (placeId) body.google_place_id = placeId;
  return body;
}

/**
 * A clinic or hospital for the doctor, saved by ERP's save_doctor_location
 * helper as the signed-in user (the same login and headers as every save
 * here). -> { status: "created" | "linked" | "already_linked", address, doctor },
 * `address` being the ERP Address it saved or linked.
 */
export async function createClinicAddress(creds, code, place) {
  if (!isBound(creds)) throw new SaveError("This page has no ERP login, so nothing can be saved.");
  const body = saveLocationBody(code, place);
  const json = await rest(
    connOf(creds),
    "/api/method/" + SAVE_LOCATION_METHOD,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    "clinic addresses",
    { says: true, missing: "This ERP can't save clinic locations yet." },
  );
  const m = json?.message ?? {};
  return {
    status: SAVE_LOCATION_STATUS.includes(m.status) ? m.status : "created",
    address: String(m.address ?? ""),
    doctor: String(m.doctor ?? code),
  };
}
