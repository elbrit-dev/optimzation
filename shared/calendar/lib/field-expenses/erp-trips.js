/* THE ERP DRIVES THE TRIPS (29 Nov 2026, the owner: "data and controllability from here").
   For the people the ERP names (Field Expense Settings "ERP-driven trips for"), the app no longer keeps
   its trips and bills itself: the ERP's Field Trip Engine (Server Script, method field_trip_engine)
   holds them -- the cards (its own grouping, sent trips locked to the dates they were claimed with,
   the office's merges and splits), each card's bills (Bill Fingerprint records), and the office's
   adjustments -- and the app builds its screen from those, as it always did, with its own code.

   The first time such a phone opens the month, it HANDS OVER what only it has: its whole local store
   is archived in the ERP (Field Phone Sync) and each of its bills put in the ERP's records. Only when
   the ERP's view of the bills then matches the phone's does the phone switch; otherwise it carries on
   as before and tries again next time. The local store is kept untouched as a backup. */

import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

const erpOrigin = () => {
  const u = String(AUTH_CONFIG.erpUrl || "").trim();
  try {
    return new URL(u).origin;
  } catch {
    return u.replace(/\/api\/.*$/, "").replace(/\/+$/, "");
  }
};
const tokenHeader = (t) => (/^(token|bearer)\s/i.test(String(t || "")) ? t : `token ${t}`);

export class ErpTripsError extends Error {
  constructor(message, { stale = false, status = 0 } = {}) {
    super(message);
    this.stale = stale;
    this.status = status;
  }
}

async function call(method, params) {
  const get = method === "GET";
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const r = await fetch(`${erpOrigin()}/api/method/field_trip_engine${get ? `?${qs}` : ""}`, {
    method,
    headers: { Authorization: tokenHeader(AUTH_CONFIG.authToken), Accept: "application/json", ...(get ? {} : { "Content-Type": "application/x-www-form-urlencoded" }) },
    ...(get ? {} : { body: qs }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    let msg = body.exception || `HTTP ${r.status}`;
    let title = "";
    try {
      const m = JSON.parse(JSON.parse(body._server_messages)[0]);
      msg = m.message || msg;
      title = m.title || "";
    } catch {
      /* keep msg */
    }
    throw new ErpTripsError(String(msg).replace(/<[^>]*>/g, "").replace(/^[\w.]+Error:\s*/, ""), { stale: title === "STALE", status: r.status });
  }
  return body.message || {};
}

/* -> { erp, version, cards: [{ id, from, to, name, kind, eve, source, state, total, office }], store: { trips } } */
export const fetchTripState = (month) => call("GET", { action: "state", month });
/* the phone's store, archived and merged -> state + { handover: { ok, sync, report } } */
export const handOver = (month, localStore, device, appVersion) =>
  call("POST", { action: "handover", month, store: JSON.stringify(localStore || {}), device: device || "", app_version: appVersion || "" });
export const addBillErp = (month, version, cardId, kind, bill) =>
  call("POST", { action: "add_bill", month, version: version || "", fp: bill?.fp || "", card: cardId, kind, bill: JSON.stringify(bill) });
export const removeBillErp = (month, version, cardId, fp) => call("POST", { action: "remove_bill", month, version: version || "", card: cardId, fp });
/* the ERP writes the card(s)' lines -- its own result, the office's amounts included -- into the month's one claim
   -> state + { submitted: { claim, was_sent, lines: [{ id, bill, type, date }], total } } */
export const submitErp = (month, version, cardIds) => call("POST", { action: "submit", month, version: version || "", card: [].concat(cardIds).join(",") });
/* -> state + { recalled: { claim | null, was_sent, left } } */
export const recallErp = (month, version, cardIds) => call("POST", { action: "recall", month, version: version || "", card: [].concat(cardIds).join(",") });

/* Someone else is using the rep's account on this device (the header's Impersonate -- components/Impersonation.jsx:
   a saved own token, another one in use). Such a device only READS the ERP's view: it never hands over its copy of
   the rep's store, which may be old (only the rep's own phone does that). 29 Nov 2026. */
export const impersonating = () => {
  try {
    const r = JSON.parse(window.localStorage.getItem("elbrit.impersonation") || "null");
    const t = window.localStorage.getItem("token");
    return !!(r?.originalToken && t && t !== r.originalToken);
  } catch {
    return false;
  }
};

/* this device, once handed over to the ERP for an employee (kept per employee; the local store stays) */
const HANDED = (emp) => `fx-erp-handed:${emp}`;
export const handedOver = (emp) => {
  try {
    return !!(emp && window.localStorage.getItem(HANDED(emp)));
  } catch {
    return false;
  }
};
export const markHandedOver = (emp, sync) => {
  try {
    window.localStorage.setItem(HANDED(emp), JSON.stringify({ sync, at: new Date().toISOString() }));
  } catch {
    /* private window: hands over again next time, which is harmless */
  }
};
export const deviceId = () => {
  try {
    let id = window.localStorage.getItem("fx-device-id");
    if (!id) {
      id = `${navigator.userAgent.slice(0, 60)} · ${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem("fx-device-id", id);
    }
    return id;
  } catch {
    return "unknown device";
  }
};
