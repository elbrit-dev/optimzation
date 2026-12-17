import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";
import { toPoint } from "@calendar/lib/calendar/doctorPlaces";

const TIMEOUT_MS = 8000;

// REST: ERP's GraphQL Address has no latitude / longitude.
async function readRows(doctype, fields, filters, signal) {
  const { erpUrl, authToken } = AUTH_CONFIG;
  if (!erpUrl || !authToken) throw new Error("ERP is not configured");
  const base = erpUrl.replace(/(\/api(?:\/method)?\/graphql|\/graphql)\/?$/i, "").replace(/\/$/, "");
  const query = new URLSearchParams({
    fields: JSON.stringify(fields),
    filters: JSON.stringify(filters),
    limit_page_length: "100",
  });
  const response = await fetch(`${base}/api/resource/${doctype}?${query}`, {
    headers: { Accept: "application/json", Authorization: `token ${authToken}` },
    signal,
  });
  if (!response.ok) throw new Error(`ERP ${doctype}: HTTP ${response.status}`);
  return (await response.json())?.data ?? [];
}

/**
 * Where the doctor can be visited, read fresh from ERP:
 *   clinics: the mapped Clinic / Hospital addresses that carry a map point
 *   own:     the point on the Lead, or null
 * A read that fails counts as "none", so one failing doesn't lose the other.
 */
export async function fetchDoctorPlaces(doctorId) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  const orNone = (error) => {
    console.warn("Doctor location could not be read", error);
    return [];
  };
  try {
    const [addresses, leads] = await Promise.all([
      readRows(
        "Address",
        ["name", "address_title", "address_type", "custom_latitude", "custom_longitude"],
        [
          ["Dynamic Link", "link_doctype", "=", "Lead"],
          ["Dynamic Link", "link_name", "=", doctorId],
          ["address_type", "in", ["Clinic", "Hospital"]],
          ["custom_latitude", "is", "set"],
          ["disabled", "=", 0],
        ],
        abort.signal
      ).catch(orNone),
      readRows(
        "Lead",
        ["name", "custom_latitude", "custom_longitude"],
        [["name", "=", doctorId]],
        abort.signal
      ).catch(orNone),
    ]);
    return {
      clinics: addresses
        .map((row) => {
          const point = toPoint(row.custom_latitude, row.custom_longitude);
          return point && { ...point, name: (row.address_title || row.name).trim(), type: row.address_type };
        })
        .filter(Boolean),
      own: toPoint(leads[0]?.custom_latitude, leads[0]?.custom_longitude),
    };
  } finally {
    clearTimeout(timer);
  }
}
