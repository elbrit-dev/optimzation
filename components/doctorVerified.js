// components/doctorVerified.js
//
// Which doctors are verified: a "Visiting Cards" record (source Visiting
// card, not Rejected) is linked to them, the same rule as the popup's
// "Profile verified" row. One read per login for the whole list, shared by
// every row, the Verified profile tile and its "No visiting card" filter; a
// card saved in the popup adds its doctor at once (markVerified).
// The list rows and the popup show a blue tick after the name (VerifiedTick).

import { useEffect, useMemo, useState } from "react";
import { cached, makeConn } from "./features/support-report/data/erpClient";

/** The codes of every verified doctor this login can see (cached 5 min). */
export function readVerifiedCodes(conn) {
  return cached(conn, "doctor-verified-1", async () => {
    const q = new URLSearchParams({
      fields: JSON.stringify(["doctor"]),
      filters: JSON.stringify([
        ["doctor", "is", "set"],
        ["source_type", "=", "Visiting card"],
        ["status", "!=", "Rejected"],
      ]),
      limit_page_length: "0",
    });
    const res = await fetch(`${conn.origin}/api/resource/Visiting%20Cards?${q}`, {
      headers: { Accept: "application/json", Authorization: conn.authToken },
    });
    if (!res.ok) throw new Error(`ERP visiting cards: HTTP ${res.status}`);
    const j = await res.json();
    return [...new Set((j?.data || []).map((row) => String(row?.doctor || "")).filter(Boolean))].sort();
  });
}

let store = { key: "", codes: null, promise: null };
const listeners = new Set();
const tell = () => listeners.forEach((f) => f(store.codes));

function load(erpUrl, authToken, force = false) {
  const key = `${erpUrl}|${authToken}`;
  if (!erpUrl || !authToken) return;
  if (!force && store.key === key && (store.promise || store.codes)) return;
  let conn;
  try {
    conn = makeConn({ url: erpUrl, token: authToken });
  } catch {
    return;
  }
  const keep = store.key === key ? store.codes : null;
  store = { key, codes: keep, promise: null };
  store.promise = readVerifiedCodes(conn).then(
    (codes) => {
      if (store.key !== key) return;
      // A card saved a moment ago stays ticked even if ERP's list lags.
      const mine = keep ? [...keep].filter((c) => !codes.includes(c) && justMarked.has(c)) : [];
      store = { key, codes: new Set([...codes, ...mine]), promise: null };
      tell();
    },
    () => {
      if (store.key === key) store.promise = null;
    },
  );
}

const justMarked = new Set();

/** A card was just saved for this doctor: tick it everywhere now. */
export function markVerified(code) {
  if (!code) return;
  justMarked.add(String(code));
  if (store.codes?.has(String(code))) return;
  store.codes = new Set(store.codes || []).add(String(code));
  tell();
}

/** Read the list again (doctorDataChanged). */
export function reloadVerified() {
  const [erpUrl, ...rest] = store.key.split("|");
  if (erpUrl) load(erpUrl, rest.join("|"), true);
}

function useCodes({ erpUrl, authToken }) {
  const [codes, setCodes] = useState(store.codes);
  useEffect(() => {
    listeners.add(setCodes);
    load(erpUrl, authToken);
    setCodes(store.codes);
    return () => listeners.delete(setCodes);
  }, [erpUrl, authToken]);
  return codes;
}

/** true when this doctor has a saved visiting card. */
export function useDoctorVerified(creds, code) {
  const codes = useCodes(creds);
  return Boolean(code) && Boolean(codes?.has(String(code)));
}

/** Every verified doctor's code (sorted), or null while it loads. */
export function useVerifiedCodes(creds) {
  const codes = useCodes(creds);
  return useMemo(() => (codes ? [...codes].sort() : null), [codes]);
}
