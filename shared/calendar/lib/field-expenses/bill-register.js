/* Which duplicate-bill register an ERP uses (27 Nov 2026).
 *
 * The new "Bill Check API" (method bill_check, DocType Bill Check -- category
 * A-E, solid keys, a review Task for every flagged bill) is being tested on
 * the UAT ERP only. Every other ERP -- prod included, which app-uat also
 * talks to -- keeps "Bill Fingerprint API" exactly as before.
 * NEXT_PUBLIC_BILL_CHECK_HOSTS (comma-separated hosts) overrides the list.
 * Safe in the browser and on the server.
 */
const HOSTS = String(process.env.NEXT_PUBLIC_BILL_CHECK_HOSTS || "erp-uat.elbrit.org")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

export function billCheckOn(origin) {
  try {
    return HOSTS.includes(new URL(String(origin || "")).host.toLowerCase());
  } catch {
    return false;
  }
}

/* the ERP API method for the register at `origin` */
export const billRegisterMethod = (origin) => (billCheckOn(origin) ? "bill_check" : "bill_fingerprint");
