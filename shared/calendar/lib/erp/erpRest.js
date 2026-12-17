"use client";

/* ERP's REST resources, with the signed-in reader's token: the planner's one
   way to read and write ERP records outside GraphQL. ERP is the only copy;
   nothing here is kept in the browser. */

import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

export const tokenHeader = (t) => (/^(token|bearer)\s/i.test(String(t)) ? t : `token ${t}`);
export const erpOrigin = () => new URL(AUTH_CONFIG.erpUrl).origin;

export class ErpError extends Error {}

async function call(path, init = {}) {
  let res;
  try {
    res = await fetch(erpOrigin() + path, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: tokenHeader(AUTH_CONFIG.authToken),
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch {
    throw new ErpError("Couldn't reach ERP. Check the internet and try again.");
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty or HTML */
  }
  if (!res.ok) {
    const exc = String(json?.exc_type ?? json?.exception ?? "");
    const e = new ErpError(
      res.status === 403
        ? "ERP doesn't let your login do this. Ask the ERP team to allow it."
        : /DoesNotExist/i.test(exc) || res.status === 404
          ? "This ERP doesn't have the table for this yet."
          : `ERP refused the change (error ${res.status}).`
    );
    e.status = res.status;
    e.missing = res.status === 404 || /DoesNotExist/i.test(exc);
    throw e;
  }
  return json?.data ?? json?.message;
}

const res = (doctype) => `/api/resource/${encodeURIComponent(doctype)}`;

/** Every record matching `filters`, with `fields`. */
export const erpList = (doctype, fields, filters, { order = "creation desc", limit = 0 } = {}) =>
  call(
    `${res(doctype)}?fields=${encodeURIComponent(JSON.stringify(fields))}&filters=${encodeURIComponent(JSON.stringify(filters))}` +
      `&limit_page_length=${limit}&order_by=${encodeURIComponent(order)}`
  );
export const erpInsert = (doctype, doc) => call(res(doctype), { method: "POST", body: JSON.stringify(doc) });
export const erpUpdate = (doctype, name, fields) =>
  call(`${res(doctype)}/${encodeURIComponent(name)}`, { method: "PUT", body: JSON.stringify(fields) });

/** "2026-12-17 14:05:00", ERP's datetime. */
export const erpNow = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
