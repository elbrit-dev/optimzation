// components/doctorVerified.js
//
// Which doctors are verified: a "Visiting Cards" record (source Visiting
// card, not Rejected) is linked to them, the same rule as the popup's
// "Verified" chip. One read per login for the whole list, shared by every row;
// a card saved in the popup adds its doctor at once (markVerified).
// The list rows show a green tick after the name (the user, 16 Dec 2026).

import { useEffect, useState } from "react";
import { makeConn } from "./features/support-report/data/erpClient";

let store = { key: "", codes: new Set(), promise: null };
const listeners = new Set();
const tell = () => listeners.forEach((f) => f(store.codes));

function load(erpUrl, authToken) {
  const key = `${erpUrl}|${authToken}`;
  if (!erpUrl || !authToken) return;
  if (store.key === key && (store.promise || store.codes.size)) return;
  store = { key, codes: new Set(), promise: null };
  let conn;
  try {
    conn = makeConn({ url: erpUrl, token: authToken });
  } catch {
    return;
  }
  const q = new URLSearchParams({
    fields: JSON.stringify(["doctor"]),
    filters: JSON.stringify([
      ["doctor", "is", "set"],
      ["source_type", "=", "Visiting card"],
      ["status", "!=", "Rejected"],
    ]),
    limit_page_length: "0",
  });
  store.promise = fetch(`${conn.origin}/api/resource/Visiting%20Cards?${q}`, {
    headers: { Accept: "application/json", Authorization: conn.authToken },
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (store.key !== key) return;
      (j?.data || []).forEach((row) => row?.doctor && store.codes.add(String(row.doctor)));
      store.promise = null;
      store.codes = new Set(store.codes);
      tell();
    })
    .catch(() => {
      if (store.key === key) store.promise = null;
    });
}

/** A card was just saved for this doctor: tick it everywhere now. */
export function markVerified(code) {
  if (!code || store.codes.has(String(code))) return;
  store.codes = new Set(store.codes).add(String(code));
  tell();
}

/** true when this doctor has a saved visiting card. */
export function useDoctorVerified({ erpUrl, authToken }, code) {
  const [codes, setCodes] = useState(store.codes);
  useEffect(() => {
    listeners.add(setCodes);
    load(erpUrl, authToken);
    setCodes(store.codes);
    return () => listeners.delete(setCodes);
  }, [erpUrl, authToken]);
  return Boolean(code) && codes.has(String(code));
}
