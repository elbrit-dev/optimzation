import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import { toPoint } from "@calendar/lib/calendar/doctorPlaces";

const TIMEOUT_MS = 8000;

/**
 * The doctor's clinics and hospitals that carry a map point. REST: ERP's
 * GraphQL Address has no latitude / longitude. Throws when ERP can't be read.
 */
export async function fetchDoctorPlaces(doctorId) {
  const { erpUrl, authToken } = AUTH_CONFIG;
  if (!doctorId || !erpUrl || !authToken) return [];
  const base = erpUrl.replace(/(\/api(?:\/method)?\/graphql|\/graphql)\/?$/i, "").replace(/\/$/, "");
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "address_title", "address_type", "custom_latitude", "custom_longitude"]),
    filters: JSON.stringify([
      ["Dynamic Link", "link_doctype", "=", "Lead"],
      ["Dynamic Link", "link_name", "=", doctorId],
      ["address_type", "in", ["Clinic", "Hospital"]],
      ["custom_latitude", "is", "set"],
      ["disabled", "=", 0],
    ]),
    limit_page_length: "100",
  });
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${base}/api/resource/Address?${query}`, {
      headers: { Accept: "application/json", Authorization: `token ${authToken}` },
      signal: abort.signal,
    });
    if (!response.ok) throw new Error(`ERP addresses: HTTP ${response.status}`);
    const rows = (await response.json())?.data ?? [];
    return rows
      .map((row) => {
        const point = toPoint(row.custom_latitude, row.custom_longitude);
        return point && { ...point, name: (row.address_title || row.name).trim(), type: row.address_type };
      })
      .filter(Boolean);
  } finally {
    clearTimeout(timer);
  }
}
