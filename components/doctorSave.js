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
 *   sendInactivation      WRITE  One "Doctor Delete Request" per doctor.
 *   sendDoctorRequest     WRITE  One "Visiting Cards" record: a new doctor, or a
 *                                change to an existing one (its clinics), with
 *                                the photo it came from, waiting for approval.
 *                                Nothing is written to the doctor (Lead) or to
 *                                ERP's Address here: the approval does that.
 *   findSameRequest       READ   A "Visiting Cards" record with the same
 *                                fingerprint (the same photo or doctor).
 *
 * The writes are called ONLY when the page's switch is on; with it off the
 * callers show their success state with "Demo – not saved".
 *
 * Nothing in the app sent a "Doctor Delete Request" before this file (checked
 * 9 Dec 2026), so there was no older code to reuse. The pattern (REST POST,
 * plain-words errors, the requester from the org read) copies the Add doctor
 * wizard's addDoctorErp.js, which another piece of work owns; this file keeps
 * its own copy so a change there cannot break Inactivate. On that day the
 * doctype existed on UAT only (not production) and only System Manager could
 * create one: on production ERP refuses and the reader is told so.
 */

import { ATTACHED_ID, attachedPharmacy } from "./doctorPharmacies";
import { makeConn } from "./features/support-report/data/erpClient";
// Reads are checked and asked again when ERP answers wrongly (erpChecked.js); saves are sent once.
import { askChecked } from "./erpChecked";
import { plusCode } from "./doctorLocations";

export const DELETE_DOCTYPE = "Doctor Delete Request";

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
 * One "Doctor Delete Request" per doctor, one after another.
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
 * The ERP Address a new clinic or hospital becomes once it is approved. It is
 * not sent as it is: clinicRequestRow checks the place with it and takes its
 * values into the request's address row. Its fields:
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

/* ------------------------------------------------ doctor requests (approval) */

/**
 * WRITE: one clinic / hospital and its pharmacies straight into ERP's Address
 * (the user, 16 Dec 2026), through the "Doctor Clinic Save" server script
 * (erp/server-scripts/doctor_clinic_save.py, API save_doctor_clinic):
 * the clinic as an Address of type Clinic / Hospital, each pharmacy ticked as
 * one of type Pharma, both linked to the doctor (Links -> Lead). One call:
 * all saved, or nothing.
 *   draft       the clinic sheet's draft { name, kind, addr, ll, pl, pharmacies }
 *   address     Edit: the clinic's ERP Address name ("" for Add)
 *   pharmacyRow doctorPharmacies.js pharmacyRow (passed in: no import cycle)
 * -> { address, status, pharmacies: [{ address, status }], unlinked }
 */
export async function saveClinicToErp(creds, { code, draft, address = "", pharmacyRow }) {
  if (!code) throw new SaveError("The doctor is missing, so nothing can be saved.");
  const d = draft || {};
  const pl = d.pl || {};
  const ll = Array.isArray(d.ll) ? d.ll : Array.isArray(pl.ll) ? pl.ll : null;
  if (!ll) throw new SaveError("Pin the clinic on the map first.");
  const name = String(d.name ?? "").trim();
  if (!name) throw new SaveError("Type the clinic's name first.");
  const line1 = String(pl.line1 || pl.street || "").trim() || String(d.addr ?? "").split(",")[0].trim();
  const clinic = compact({
    address_title: name.slice(0, 140),
    address_type: d.kind === "Hospital" ? "Hospital" : "Clinic",
    address_line1: line1.slice(0, 240),
    address_line2: String(pl.line2 ?? "").trim().slice(0, 240),
    city: String(pl.city ?? "").trim(),
    state: String(pl.state ?? "").trim(),
    pincode: String(pl.pin ?? "").trim(),
    latitude: num(ll[0]),
    longitude: num(ll[1]),
    google_place_id: String(pl.placeId ?? "").trim(),
  });
  // An attached pharmacy (inside the clinic) takes the clinic's own place.
  let pharmacies;
  try {
    pharmacies = (Array.isArray(d.pharmacies) ? d.pharmacies : []).map((ph) => pharmacyRow(ph.placeId === ATTACHED_ID ? attachedPharmacy(ph, d) : ph, ""));
  } catch (e) {
    throw new SaveError(e?.message || "Check the pharmacies.");
  }
  const json = await rest(
    connOf(creds),
    "/api/method/save_doctor_clinic",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doctor: code, address, clinic, pharmacies }) },
    "clinics",
    { says: true, missing: "This ERP can't save clinics yet (Doctor Clinic Save is missing). Ask the ERP team." },
  );
  return json?.message ?? {};
}

/**
 * ERP's "Visiting Cards" doctype (live ERP, made 11-12 Dec 2026): one record
 * per thing a rep sends about a doctor, waiting for approval. Nothing reaches
 * the doctor (Lead) or ERP's Address until it is approved and applied there.
 *   doctor_name (required), doctor (the Lead code; empty for a new doctor),
 *   card_for "New doctor" | "Existing doctor",
 *   source_type "Visiting card" | "Address board" | "Letterhead" |
 *               "Prescription pad" | "Map / GPS" | "Other",
 *   status "Pending" (then Approved / Rejected / Applied, set in ERP),
 *   degree, speciality, mobile,
 *   addresses: rows of "Visiting Card Address" (clinicRequestRow),
 *   card_image (the photo, a private ERP file), captured_by (ERP sets it),
 *   image_hash, file_sha256, text_hash (the fingerprints, photoPrints / textPrint).
 * Any other key sent (the wizard's OPD, pharmacy, seats…) is kept by ERP only
 * once the doctype has a field of that name; until then ERP leaves it out.
 */
export const REQUEST_DOCTYPE = "Visiting Cards";

const num = (v) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(7)) : null);

/** Leave out "", null and undefined: ERP fills its own defaults. */
function compact(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (v !== "" && v != null) out[k] = v;
  return out;
}

/**
 * One address row of a request, from a place picked on the map (the clinic
 * sheet's place: { name, kind, line1, line2, street, city, state, pin, ll,
 * placeId }). Checked the same way an Address is (clinicAddressDoc: a name,
 * Clinic or Hospital, a town). `action`: "Add" | "Edit" | "Remove";
 * `erpAddress`: the ERP Address an Edit / Remove is about.
 * Throws a SaveError (in plain words) when the place can't be sent.
 */
export function clinicRequestRow(code, place, action = "Add", erpAddress = "") {
  const doc = clinicAddressDoc(code, place);
  return compact({
    action,
    erp_address: erpAddress,
    clinic_type: doc.address_type,
    clinic_name: doc.address_title,
    address_line1: doc.address_line1,
    address_line2: doc.address_line2,
    city: doc.city,
    state: doc.state,
    pincode: doc.pincode,
    latitude: doc.custom_latitude ? num(doc.custom_latitude) : null,
    longitude: doc.custom_longitude ? num(doc.custom_longitude) : null,
    plus_code: doc.custom_google_plus_code,
    google_place_id: String(place?.placeId ?? "").trim(),
  });
}

/** A typed address (no map pick): one row as it was written; the approver completes it. */
export function typedRequestRow({ action = "Add", erpAddress = "", kind = "", name = "", address = "", city = "" } = {}) {
  const a = String(address ?? "").replace(/\s+/g, " ").trim();
  return compact({
    action,
    erp_address: erpAddress,
    clinic_type: CLINIC_KINDS.includes(kind) ? kind : "",
    clinic_name: String(name ?? "").trim().slice(0, 140),
    address_line1: a.slice(0, 240),
    address_line2: a.slice(240, 480),
    city: String(city ?? "").trim(),
  });
}

/**
 * One location's extra answers on its "Visiting Card Address" row: the key
 * its pharmacy rows carry, patients a day, and the pharmacy set-up
 * ("Attached" / "Outside" / "Both"; a hospital: "Attached").
 */
export function locationExtras(row, { key = "", opd = "", kind = "", att = false, out = false } = {}) {
  const setup = kind === "Hospital" ? "Attached" : att && out ? "Both" : att ? "Attached" : out ? "Outside" : "";
  return compact({ ...row, location_key: key, patients_per_day: opd, pharmacy_setup: setup });
}

/**
 * One location from the clinic drawer (ClinicDrawer draft) as its request
 * row: the map pick's full row when it has one (clinicRequestRow), else the
 * place as typed (typedRequestRow), then its extras (locationExtras).
 * `code` may be empty (a new doctor): the row never carries the link.
 */
export function locationRow(d, key, { code = "", action = "Add", erpAddress = "" } = {}) {
  let row = null;
  if (d?.pl) {
    try {
      row = clinicRequestRow(code || "NEW", { ...d.pl, kind: d.kind }, action, erpAddress);
    } catch {
      row = null; // no town on the map: sent as typed, the approver completes it
    }
  }
  if (!row) row = typedRequestRow({ action, erpAddress, kind: d?.kind, name: d?.name, address: d?.addr, city: d?.pl?.city || "" });
  if (!row.latitude && Array.isArray(d?.ll)) {
    row.latitude = +Number(d.ll[0]).toFixed(6);
    row.longitude = +Number(d.ll[1]).toFixed(6);
    row.plus_code = plusCode(row.latitude, row.longitude);
  }
  return locationExtras(row, { key, opd: d?.opd, kind: d?.kind, att: d?.att, out: d?.out });
}

/**
 * READ: an ERP Address's saved map point (its custom latitude / longitude,
 * which ERP's GraphQL does not give) -> [lat, lng] or null. Never throws.
 */
export async function readAddressPoint(creds, id) {
  if (!isBound(creds) || !id) return null;
  try {
    const fields = encodeURIComponent(JSON.stringify(["custom_latitude", "custom_longitude"]));
    const json = await rest(connOf(creds), `/api/resource/Address?filters=${encodeURIComponent(JSON.stringify([["name", "=", id]]))}&fields=${fields}&limit_page_length=1`, { method: "GET" }, "addresses");
    const a = json?.data?.[0];
    const lat = Number(a?.custom_latitude);
    const lng = Number(a?.custom_longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? [lat, lng] : null;
  } catch {
    return null;
  }
}

/**
 * READ: the Google place ids of the pharmacies already linked to a doctor
 * (ERP Addresses of type "Pharma" linked to the Lead) -> Set. Never throws.
 */
export async function readLinkedPharmacies(creds, code) {
  const out = new Set();
  if (!isBound(creds) || !code) return out;
  try {
    const filters = encodeURIComponent(JSON.stringify([["Dynamic Link", "link_name", "=", code], ["address_type", "=", "Pharma"]]));
    const fields = encodeURIComponent(JSON.stringify(["name", "custom_google_place_id"]));
    const json = await rest(connOf(creds), `/api/resource/Address?filters=${filters}&fields=${fields}&limit_page_length=100`, { method: "GET" }, "addresses");
    for (const a of json?.data ?? []) if (a?.custom_google_place_id) out.add(String(a.custom_google_place_id));
  } catch {
    /* none known */
  }
  return out;
}

/**
 * READ: what the doctor card shows on each clinic (the user, 15 Dec 2026):
 * where it is, its patients a day (OPD) and its pharmacies. ERP's Address
 * has no OPD and no clinic-to-pharmacy link, so these come from the
 * doctor's own requests ("Visiting Cards", not rejected; their address and
 * pharmacy rows) and from the approved Pharma addresses linked to the
 * doctor. -> { points: Map(addressId -> [lat, lng]), pharmas: [{ placeId,
 * name, addr, ll }], rows: [{ erp, name, opd, key }], phRows: [{ key,
 * placeId, name, addr, ll }] } (newest request first). Never throws.
 */
export async function readClinicFacts(creds, code) {
  const out = { points: new Map(), pharmas: [], rows: [], phRows: [] };
  if (!isBound(creds) || !code) return out;
  const conn = connOf(creds);
  const llOf = (lat, lng) => {
    const a = Number(lat);
    const b = Number(lng);
    return Number.isFinite(a) && Number.isFinite(b) && (a || b) ? [a, b] : null;
  };
  const get = (path) => rest(conn, path, { method: "GET" }, "addresses").catch(() => null);
  const q = (o) => encodeURIComponent(JSON.stringify(o));
  const [addr, reqs] = await Promise.all([
    get(`/api/resource/Address?filters=${q([["Dynamic Link", "link_name", "=", code]])}&fields=${q(["name", "address_type", "address_title", "address_line1", "city", "custom_latitude", "custom_longitude", "custom_google_place_id"])}&limit_page_length=200`),
    get(`/api/resource/${encodeURIComponent(REQUEST_DOCTYPE)}?filters=${q([["doctor", "=", code], ["status", "!=", "Rejected"]])}&fields=${q(["name"])}&order_by=creation%20desc&limit_page_length=10`),
  ]);
  for (const a of addr?.data ?? []) {
    const ll = llOf(a?.custom_latitude, a?.custom_longitude);
    if (/^pharma/i.test(String(a?.address_type ?? ""))) {
      out.pharmas.push({ placeId: a?.custom_google_place_id || `erp:${a?.name}`, name: a?.address_title || a?.address_line1 || "Pharmacy", addr: [a?.address_line1, a?.city].filter(Boolean).join(", "), ll });
    } else if (ll && a?.name) out.points.set(a.name, ll);
  }
  const docs = await Promise.all((reqs?.data ?? []).map((r) => get(`/api/resource/${encodeURIComponent(REQUEST_DOCTYPE)}/${encodeURIComponent(r.name)}`)));
  for (const d of docs) {
    const doc = d?.data;
    if (!doc) continue;
    for (const r of doc.addresses ?? []) {
      out.rows.push({ erp: r?.erp_address || "", name: String(r?.clinic_name || "").trim(), opd: r?.patients_per_day || "", key: r?.location_key || "", ll: llOf(r?.latitude, r?.longitude) });
    }
    for (const p of doc.pharmacies ?? []) {
      if (String(p?.action || "Add") === "Remove") continue;
      out.phRows.push({ key: p?.location_key || "", placeId: p?.google_place_id || `req:${p?.address_title}`, name: p?.address_title || "Pharmacy", addr: [p?.address_line1, p?.city].filter(Boolean).join(", "), ll: llOf(p?.latitude, p?.longitude) });
    }
  }
  return out;
}

/* --- fingerprints (in the browser) */

async function sha256Hex(data) {
  const h = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

/* The photo's look as 64 bits (a "difference hash"): 9x8 grey pixels, each
   bit says whether a pixel is brighter than the one to its right. A new photo
   of the same card gives the same or a very close value. */
async function differenceHash(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const c = document.createElement("canvas");
  c.width = 9;
  c.height = 8;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 9, 8);
  bmp.close?.();
  const d = g.getImageData(0, 0, 9, 8).data;
  const lum = (x, y) => {
    const i = (y * 9 + x) * 4;
    return d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114;
  };
  let hex = "";
  for (let y = 0; y < 8; y += 1) {
    let byte = 0;
    for (let x = 0; x < 8; x += 1) byte = (byte << 1) | (lum(x, y) > lum(x + 1, y) ? 1 : 0);
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/** A photo's fingerprints: { file_sha256 (the exact file), image_hash (its look) }. Never throws. */
export async function photoPrints(blob) {
  const out = {};
  if (!blob) return out;
  try {
    out.file_sha256 = await sha256Hex(await blob.arrayBuffer());
  } catch {
    /* no crypto here (not https) */
  }
  try {
    out.image_hash = await differenceHash(blob);
  } catch {
    /* not an image the browser can draw */
  }
  return out;
}

/** The doctor's fingerprint: SHA-256 of the bare name and the 10-digit mobile; "" without both. */
export async function textPrint(name, mobile) {
  const n = String(name ?? "").toLowerCase().replace(/^(?:\s*dr\b\.?)+/, "").replace(/[^a-z]/g, "");
  const m = String(mobile ?? "").replace(/\D/g, "").slice(-10);
  if (!n || m.length !== 10) return "";
  try {
    return await sha256Hex(new TextEncoder().encode(n + "|" + m));
  } catch {
    return "";
  }
}

/** A photo made small enough to send (1600px, JPEG): { blob, dataUrl }. The file as it is if it can't be drawn. */
export async function shrinkPhoto(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const dataUrl = c.toDataURL("image/jpeg", 0.88);
    const blob = await (await fetch(dataUrl)).blob();
    return { blob, dataUrl };
  } catch {
    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(file);
    });
    return { blob: file, dataUrl };
  }
}

/* --- ERP */

/** The photo as a private ERP file, as the signed-in user. -> its file_url. */
async function uploadPhoto(creds, blob, fileName) {
  const fd = new FormData();
  fd.append("file", blob, fileName);
  fd.append("is_private", "1");
  fd.append("folder", "Home");
  const json = await rest(connOf(creds), "/api/method/upload_file", { method: "POST", body: fd }, "photos", { says: true });
  const url = String(json?.message?.file_url ?? "");
  if (!url) throw new SaveError("ERP didn't keep the photo. Try again.");
  return url;
}

/**
 * WRITE: a checked visiting card (the user, 16 Dec 2026). The photo is
 * uploaded (private), then the "Doctor Card Save" server script
 * (erp/server-scripts/doctor_card_save.py, API save_doctor_card) sets the
 * doctor's speciality (Lead.custom_specialty) when the card gave one on the
 * Specialty list, and keeps the card as a "Visiting Cards" record linked to
 * the doctor: photo, degree, the speciality read, the old speciality and the
 * fingerprints ("Applied", or "Pending" with no speciality to set).
 * -> { name, status, old_speciality, speciality, changed }
 */
export async function saveDoctorCard(creds, { code, cardName, speciality = "", degree = "", detected = null, sourceType = "Visiting card", photo = null, prints = {} }) {
  if (!isBound(creds)) throw new SaveError("This page has no ERP login, so nothing can be saved.");
  if (!code) throw new SaveError("The doctor is missing, so nothing can be saved.");
  const card_image = photo?.blob ? await uploadPhoto(creds, photo.blob, photo.name || "visiting-card.jpg") : "";
  const json = await rest(
    connOf(creds),
    "/api/method/save_doctor_card",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        compact({
          doctor: code, card_name: cardName, speciality, degree, source_type: sourceType, card_image, ...prints,
          // What the card reader saw, kept beside what the rep entered.
          detected_speciality: detected?.speciality || "",
          detected_degree: detected?.degree || "",
        }),
      ),
    },
    "visiting cards",
    { says: true, missing: "This ERP can't save visiting cards yet (Doctor Card Save is missing). Ask the ERP team." },
  );
  return json?.message ?? {};
}

/**
 * Send one request (see REQUEST_DOCTYPE) as the signed-in user, with its
 * photo when there is one (`photo`: { blob, name }). -> ERP's record ({ name, … }).
 */
export async function sendDoctorRequest(creds, doc, photo = null) {
  if (!isBound(creds)) throw new SaveError("This page has no ERP login, so nothing can be sent.");
  const body = compact({ status: "Pending", ...doc });
  if (!String(body.doctor_name ?? "").trim()) throw new SaveError("The doctor's name is missing, so it can't be sent.");
  if (photo?.blob) body.card_image = await uploadPhoto(creds, photo.blob, photo.name || "photo.jpg");
  const json = await rest(
    connOf(creds),
    "/api/resource/" + encodeURIComponent(REQUEST_DOCTYPE),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    "doctor requests",
    { says: true },
  );
  return json?.data ?? body;
}

/**
 * A request already in ERP with the same photo or the same doctor (any of
 * `prints`: file_sha256, image_hash, text_hash). -> { name, doctor_name,
 * status, owner } | null. A failed read says nothing (null).
 */
export async function findSameRequest(creds, prints = {}) {
  if (!isBound(creds)) return null;
  const or = ["file_sha256", "image_hash", "text_hash"].filter((k) => prints[k]).map((k) => [k, "=", prints[k]]);
  if (!or.length) return null;
  const q = new URLSearchParams({
    fields: JSON.stringify(["name", "doctor_name", "status", "owner"]),
    or_filters: JSON.stringify(or),
    order_by: "creation desc",
    limit_page_length: "1",
  });
  try {
    const json = await rest(connOf(creds), `/api/resource/${encodeURIComponent(REQUEST_DOCTYPE)}?${q}`, { method: "GET" }, "doctor requests");
    return json?.data?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * READ: this doctor's visiting card already sent (not rejected), so a doctor
 * gets one card only -> { name, status } | null. Never throws.
 */
/**
 * A saved card's (private) photo from ERP -> a blob URL, or "" when it can't
 * be read. Through the app's file route (pages/api/erp/claim-file.js, the
 * user's own token): ERP sends no CORS header on /private/files.
 */
export async function fetchCardPhoto(creds, path) {
  if (!isBound(creds) || !path) return "";
  try {
    const q = new URLSearchParams({ endpoint: String(creds.erpUrl || ""), path: String(path) });
    const res = await fetch(`/api/erp/claim-file?${q}`, { headers: { "x-erp-token": String(creds.authToken || "") } });
    if (!res.ok) return "";
    return URL.createObjectURL(await res.blob());
  } catch {
    return "";
  }
}

export async function findDoctorCard(creds, code) {
  if (!isBound(creds) || !code) return null;
  const q = new URLSearchParams({
    fields: JSON.stringify([
      "name", "status", "card_image", "speciality", "detected_speciality", "degree", "detected_degree",
      "old_speciality", "remarks", "captured_by", "creation",
    ]),
    filters: JSON.stringify([
      ["doctor", "=", String(code)],
      ["source_type", "=", "Visiting card"],
      ["status", "!=", "Rejected"],
    ]),
    order_by: "creation desc",
    limit_page_length: "1",
  });
  try {
    const json = await rest(connOf(creds), `/api/resource/${encodeURIComponent(REQUEST_DOCTYPE)}?${q}`, { method: "GET" }, "doctor requests");
    return json?.data?.[0] ?? null;
  } catch {
    return null;
  }
}
