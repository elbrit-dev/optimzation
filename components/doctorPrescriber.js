// components/doctorPrescriber.js
//
// Prescriber or Non Prescriber, for the side panel on a BE's seat (the user,
// 2026-12-16): a doctor is a Prescriber when the seat has support for them in
// the last 3 months -- a Doctor Support row dated from the 1st of the month 3
// months back whose Support Items line for the seat has an amount above 0.
// Doctor Support is one row per doctor per month, dated the month end; the
// seat's own share is its Support Items lines (custom_role_profile).
// One REST read per seat list, grouped by doctor (cached 5 min).

import { useEffect, useState } from "react";
import { cached, makeConn } from "./features/support-report/data/erpClient";
import { useDoctorDataVersion } from "./doctorAzList";

export const RX_MONTHS = 3;

/** "2026-09-01" for any day in December 2026. */
export function rxFrom(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() - RX_MONTHS, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/** The codes of the seats' doctors with support in the last 3 months. */
export function readPrescribers(conn, seats) {
  const list = [...new Set((seats ?? []).map(String).filter(Boolean))].sort();
  const from = rxFrom();
  return cached(conn, `doctor-rx-1|${from}|${list.join(",")}`, async () => {
    const q = new URLSearchParams({
      fields: JSON.stringify(["doctor"]),
      filters: JSON.stringify([
        ["date", ">=", from],
        ["Support Items", "custom_role_profile", "in", list],
        ["Support Items", "amount", ">", 0],
      ]),
      group_by: "doctor",
      limit_page_length: "0",
    });
    const res = await fetch(`${conn.origin}/api/resource/Doctor%20Support?${q}`, {
      headers: { Accept: "application/json", Authorization: conn.authToken },
    });
    if (!res.ok) throw new Error(`ERP doctor support: HTTP ${res.status}`);
    const j = await res.json();
    return [...new Set((j?.data || []).map((r) => String(r?.doctor || "")).filter(Boolean))].sort();
  });
}

/** The Prescriber codes for these seats; null while read (or with no seat). */
export function usePrescriberCodes({ erpUrl, authToken, seats, enabled = true }) {
  const key = (seats ?? []).map(String).filter(Boolean).sort().join(",");
  const version = useDoctorDataVersion();
  const [state, setState] = useState({ key: "", codes: null });
  useEffect(() => {
    if (!enabled || !erpUrl || !authToken || !key) return undefined;
    let dead = false;
    let conn;
    try {
      conn = makeConn({ url: erpUrl, token: authToken });
    } catch {
      return undefined;
    }
    readPrescribers(conn, key.split(",")).then(
      (codes) => !dead && setState({ key, codes }),
      (e) => {
        console.warn("[DoctorList] prescribers:", e?.message ?? e);
        if (!dead) setState({ key, codes: [] });
      },
    );
    return () => {
      dead = true;
    };
  }, [enabled, erpUrl, authToken, key, version]);
  return enabled && state.key === key ? state.codes : null;
}

/** The list clause for a pick: "rx" Prescriber, "nrx" Non Prescriber. */
export function prescriberClause(pick, codes) {
  if (!pick || !codes) return null;
  // IN / NOT_IN with nothing in it would match nothing on some ERPs; "-" is no doctor.
  const values = codes.length ? codes : ["-"];
  return { fieldname: "name", operator: pick === "rx" ? "IN" : "NOT_IN", values };
}
