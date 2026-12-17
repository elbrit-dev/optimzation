/**
 * addDoctorErp — what the "Add new doctor" wizard (AddDoctorWizard.jsx) asks
 * of ERP. Everything runs as the SIGNED-IN USER (the bound Erp Url + Auth
 * Token), never a service account, so ERP's own permissions decide.
 *
 *   checkSameName     READ   Is a doctor of this name already in the reader's
 *                            list? (Lead, by name, as the reader sees it.)
 *   resolveRequester  READ   The reader's BE seat, team and ABM / RBM seats,
 *                            from the same org read the doctor detail makes
 *                            (DoctorDetail/lib/source.js fetchOrg, cached).
 *   sendAddRequest    WRITE  One "MSL Add Request". Called ONLY when the
 *                            wizard's saveToErp prop is on.
 *
 * Nothing else in the app sent an "MSL Add Request" before this file (checked
 * 9 Dec 2026), so there was no older code to reuse for the write. On that day
 * the doctype existed on UAT only (not production) and only System Manager
 * could create one; the wizard says so in plain words when ERP refuses.
 */

import { makeConn } from "./features/support-report/data/erpClient";
import { azName } from "./doctorRow";
import { DEMO_KNOWN } from "./addDoctorForm";

export const MSL_DOCTYPE = "MSL Add Request";

export function isBound({ erpUrl, authToken } = {}) {
  return !!(String(erpUrl ?? "").trim() && String(authToken ?? "").trim());
}

/** An ERP answer that was not OK, with the words the wizard shows for it. */
export class AddDoctorError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "AddDoctorError";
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
    throw new AddDoctorError("The ERP address on this page is not right, so the doctor can't be sent.");
  }
}

async function rest(conn, path, init = {}) {
  let res;
  try {
    res = await fetch(conn.origin + path, {
      ...init,
      headers: { Accept: "application/json", Authorization: conn.authToken, ...(init.headers ?? {}) },
    });
  } catch {
    throw new AddDoctorError("Couldn't reach ERP. Check the internet and try again.");
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* an empty or HTML answer */
  }
  if (!res.ok) {
    const said = plain(serverMessage(json));
    if (res.status === 401 || res.status === 403) {
      throw new AddDoctorError("ERP doesn't let your login add doctor requests yet. Ask the ERP team to allow it.", res.status);
    }
    if (res.status === 404 && /DoesNotExist/i.test(String(json?.exc_type ?? json?.exception ?? ""))) {
      throw new AddDoctorError("This ERP doesn't have Add Doctor requests yet.", 404);
    }
    throw new AddDoctorError(said ? "ERP said: " + said : "ERP couldn't take the request (error " + res.status + "). Try again.", res.status);
  }
  return json;
}

/* ------------------------------------------------------------- same name */

/** A name to compare on: no "Dr", no dots or spaces that differ. */
const nameKey = (n) => azName(n).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Is a doctor of this name already in the reader's list?
 *   true  — yes (same name once "Dr" and punctuation are set aside)
 *   false — no
 *   null  — could not tell (no answer, no rights): the wizard then says nothing
 *
 * Without an ERP login (demo on a page with nothing bound) it answers from the
 * design's own sample names, as the design does.
 */
export async function checkSameName({ erpUrl, authToken, name }) {
  const want = nameKey(name);
  if (!want) return null;
  if (!isBound({ erpUrl, authToken })) {
    return DEMO_KNOWN.includes(String(name).trim().toLowerCase().replace(/^dr\.?\s*/, "dr "));
  }
  try {
    const conn = connOf({ erpUrl, authToken });
    const like = "%" + want.split(" ").filter(Boolean).join("%") + "%";
    const params = new URLSearchParams({
      fields: JSON.stringify(["name", "lead_name"]),
      filters: JSON.stringify([["lead_name", "like", like]]),
      limit_page_length: "50",
    });
    const json = await rest(conn, "/api/resource/Lead?" + params);
    const rows = Array.isArray(json?.data) ? json.data : [];
    return rows.some((r) => nameKey(r.lead_name) === want);
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------- requester */

const requesters = new Map();

/**
 * The reader as a requester:
 *   { seat, name, email, department, abm: { seat, name } | null, rbm: … | null }
 * or null when ERP has no Employee row for this login. The ABM and RBM are the
 * first seats of those kinds up the reader's reports_to chain. Kept per login,
 * and a failed or empty answer is not kept, so the next try asks again.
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

/** Start the requester read early, so "Add doctor" does not wait on it. */
export function prefetchRequester(creds) {
  if (!isBound(creds)) return;
  resolveRequester(creds).catch(() => {});
}

/* ------------------------------------------------------------------ write */

/**
 * Send one "MSL Add Request". `build(requester)` returns the document; it is
 * called once the requester is known, because be_seat is required.
 * -> the saved document (its `name` is the request number, "MSLADD-00001").
 */
export async function sendAddRequest(creds, build) {
  if (!isBound(creds)) throw new AddDoctorError("This page has no ERP login, so the doctor can't be sent.");
  const conn = connOf(creds);
  let requester;
  try {
    requester = await resolveRequester(creds);
  } catch {
    throw new AddDoctorError("Couldn't read your details from ERP. Try again.");
  }
  if (!requester?.seat) throw new AddDoctorError("Your seat wasn't found in ERP, so the request can't be sent.");
  const doc = build(requester);
  const json = await rest(conn, "/api/resource/" + encodeURIComponent(MSL_DOCTYPE), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(doc),
  });
  return json?.data ?? { ...doc };
}
