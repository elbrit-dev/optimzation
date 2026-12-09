/* Upload bills (9 Dec 2026): is it switched on for the signed-in rep? ERP field_bill_trips action=enabled
   (Field Expense Settings.upload_bills_employees: codes or "all"). -> true | false */
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

export async function fetchUploadOn() {
  let origin = "";
  try {
    origin = new URL(AUTH_CONFIG.erpUrl).origin;
  } catch {
    return false;
  }
  const t = String(AUTH_CONFIG.authToken || "");
  const r = await fetch(`${origin}/api/method/field_bill_trips?action=enabled`, {
    headers: { Authorization: /^(token|bearer)\s/i.test(t) ? t : `token ${t}`, Accept: "application/json" },
  });
  if (!r.ok) return false;
  const j = await r.json().catch(() => ({}));
  return !!j.message?.on;
}
