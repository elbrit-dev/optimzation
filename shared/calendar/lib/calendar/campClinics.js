/* A camp's clinics and doctors, all from ERP (17 Dec 2026, the user: "no
   hardcode data"; the Other work prototype's camp flow).

   clinics   ERP Address rows of type Clinic or Hospital, linked to the town's
             doctors (Lead) by Dynamic Link -- as the Doctor page's clinics.
             The map point is the Address's own (live ERP has custom_latitude /
             custom_longitude on Address) or, where it has none (UAT), the
             middle of its doctors' own map points (Lead custom_latitude /
             custom_longitude). A clinic with neither has no pin and no
             distances -- nothing is guessed.
   lookup    the place as the public map knows it (Photon, OpenStreetMap: the
             Doctor page's free search): what it is listed as, its town and
             point. Only a result whose name shares a word with the place
             counts, so a namesake never fills the card. */

import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

const tokenHeader = (t) => (/^(token|bearer)\s/i.test(String(t)) ? t : `token ${t}`);
const erpOrigin = () => new URL(AUTH_CONFIG.erpUrl).origin;

/* ---------- names and points ---------- */

const titled = (s) => {
  const t = String(s ?? "").trim().replace(/\s+/g, " ");
  if (/[a-z]/.test(t)) return t; // already mixed case: kept, acronyms and all
  return t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
};
// "No 112", "No: 21", "12/45", "A-139", "Door 4", "1St Street" -> not a name
const doorish = (p) => {
  const rest = p.replace(/^(no|door|plot|flat|shop|#)\s*[.:-]?\s*/i, "");
  return rest !== p ? /^[\d/\-a-z]{0,8}$/i.test(rest) || /^\d/.test(rest) : /^\d/.test(p) || /^[a-z]?-?\d[\d/\-a-z]{0,6}$/i.test(p);
};

/** "No 112,Annai Amaravathi Hospital, Gandhi Rd" -> { name: "Annai Amaravathi Hospital", area: "Gandhi Rd" } */
export function clinicName(row) {
  const parts = [row.address_title, row.address_line1, row.address_line2]
    .flatMap((x) => String(x ?? "").split(","))
    .map((p) => p.trim())
    .filter(Boolean);
  const seen = new Set();
  const words = parts.filter((p) => !doorish(p) && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
  const name = titled(words[0] || parts[0] || row.name);
  const city = titled(row.city);
  const area = titled(words.find((p, i) => i > 0 && p.toLowerCase() !== String(row.city ?? "").toLowerCase()) || "");
  return { name, area, city };
}

const num = (v, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n !== 0 && Math.abs(n) <= max ? n : null;
};
export const pointOf = (lat, lng) => {
  const a = num(lat, 90);
  const b = num(lng, 180);
  return a != null && b != null ? { lat: a, lng: b } : null;
};
export const doctorPoint = (d) => pointOf(d?.custom_latitude, d?.custom_longitude);

/** km between two points, near enough for a town */
export function km(a, b) {
  if (!a || !b) return null;
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}
export const kmLabel = (d) => (d == null ? "" : d < 1 ? `${Math.max(0.1, Math.round(d * 10) / 10)} km` : `${Math.round(d * 10) / 10} km`);

/** "RAGUL" / "Dr. Ragul" -> "Dr Ragul" */
export const drName = (label) => {
  const t = titled(String(label ?? "").replace(/^dr\.?\s+/i, ""));
  return t ? `Dr ${t}` : "";
};

/* ---------- clinics of a town's doctors ---------- */

async function addressList(ids, withPoint) {
  const fields = ["name", "address_title", "address_line1", "address_line2", "city", "address_type", "`tabDynamic Link`.link_name as lead"];
  if (withPoint) fields.push("custom_latitude", "custom_longitude");
  const res = await fetch(`${erpOrigin()}/api/method/frappe.client.get_list`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: tokenHeader(AUTH_CONFIG.authToken) },
    body: JSON.stringify({
      doctype: "Address",
      fields,
      filters: [
        ["Dynamic Link", "link_doctype", "=", "Lead"],
        ["Dynamic Link", "link_name", "in", ids],
        ["address_type", "in", ["Clinic", "Hospital"]],
      ],
      limit_page_length: 0,
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(`ERP clinics: HTTP ${res.status}`);
    err.noPoint = /not permitted|unknown column/i.test(JSON.stringify(json ?? ""));
    throw err;
  }
  return json?.message ?? [];
}

const cache = new Map(); // town -> Promise<result>

/**
 * The town's doctors -> { clinics: [{ id, name, area, city, type, doctorIds, point }], byDoctor: Map(id -> [clinic]) }
 * One read per town a visit; the doctors are the ones the camp list already read.
 */
export function townClinics(town, doctors) {
  if (!town || !doctors?.length) return Promise.resolve({ clinics: [], byDoctor: new Map() });
  if (cache.has(town)) return cache.get(town);
  const ask = (async () => {
    const ids = doctors.map((d) => d.value);
    const docById = new Map(doctors.map((d) => [d.value, d]));
    const rows = [];
    // in parts: a long "in" list is one request each 400 doctors
    for (let i = 0; i < ids.length; i += 400) {
      const part = ids.slice(i, i + 400);
      let got;
      try {
        got = await addressList(part, true);
      } catch (err) {
        if (!err.noPoint) throw err;
        got = await addressList(part, false); // this ERP has no map point on Address
      }
      rows.push(...got);
    }
    const byId = new Map();
    rows.forEach((r) => {
      const c =
        byId.get(r.name) ??
        { id: r.name, ...clinicName(r), type: titled(r.address_type), doctorIds: [], point: pointOf(r.custom_latitude, r.custom_longitude) };
      if (r.lead && docById.has(r.lead) && !c.doctorIds.includes(r.lead)) c.doctorIds.push(r.lead);
      byId.set(r.name, c);
    });
    // two Address rows that read the same are one clinic
    const same = new Map();
    [...byId.values()].forEach((c) => {
      const k = `${c.name}|${c.area || c.city}`.toLowerCase();
      const had = same.get(k);
      if (!had) same.set(k, c);
      else {
        c.doctorIds.forEach((id) => had.doctorIds.includes(id) || had.doctorIds.push(id));
        had.point = had.point ?? c.point;
      }
    });
    const clinics = [...same.values()].filter((c) => c.doctorIds.length);
    clinics.forEach((c) => {
      if (c.point) return;
      const pts = c.doctorIds.map((id) => doctorPoint(docById.get(id))).filter(Boolean);
      if (pts.length) c.point = { lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lng: pts.reduce((a, p) => a + p.lng, 0) / pts.length };
    });
    const byDoctor = new Map();
    clinics.forEach((c) => c.doctorIds.forEach((id) => byDoctor.set(id, [...(byDoctor.get(id) ?? []), c])));
    return { clinics, byDoctor };
  })();
  cache.set(town, ask);
  ask.catch(() => cache.delete(town)); // a failed read is tried again on the next open
  return ask;
}

/** what the camp location field shows for a clinic */
export const clinicPlace = (c) => [c.name, c.area || c.city].filter(Boolean).join(", ");

/* ---------- the place as the public map lists it ---------- */

const PHOTON = "https://photon.komoot.io/api/";
const INDIA_BOX = "68.1,6.5,97.5,35.7";
const KIND = {
  clinic: "a clinic", doctors: "a clinic", hospital: "a hospital", pharmacy: "a pharmacy", dentist: "a dental clinic",
  community_centre: "a community hall", school: "a school", college: "a college", university: "a university",
  hotel: "a hotel", conference_centre: "a convention centre", events_venue: "an events venue", exhibition_centre: "an exhibition centre",
  townhall: "a town hall", place_of_worship: "a place of worship", office: "an office", theatre: "a theatre",
};
const looked = new Map();
// words every clinic shares: a match on these alone is a different place
const COMMON = new Set("clinic clinics hospital hospitals nursing home medical centre center care health multi speciality specialty super hall road street main nagar chennai india".split(" "));
const significant = (s) => String(s ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !COMMON.has(w));

/** "Annai Nursing Home, Guindy" in "Chennai" -> { listedAs, city, point } or null */
export function lookupPlace(place, town) {
  const q = String(place ?? "").trim();
  if (!q || /^current location/i.test(q)) return Promise.resolve(null);
  const key = `${q}|${town}`.toLowerCase();
  if (!looked.has(key)) {
    const url = `${PHOTON}?q=${encodeURIComponent(`${q}, ${town}`)}&limit=3&lang=en&bbox=${INDIA_BOX}`;
    const want = significant(q.split(",")[0]);
    if (!want.length) return Promise.resolve(null); // "City Clinic": nothing of its own to match on
    looked.set(
      key,
      fetch(url, { signal: AbortSignal.timeout(7000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          // a building of a kind we can name, whose name shares a word with the place
          const f = (j?.features ?? []).find((x) => KIND[x?.properties?.osm_value] && want.some((w) => significant(x?.properties?.name).includes(w)));
          if (!f) return null;
          const p = f.properties ?? {};
          const [lng, lat] = f.geometry?.coordinates ?? [];
          return {
            name: p.name,
            listedAs: KIND[p.osm_value],
            city: p.city || p.county || p.state || "",
            point: pointOf(lat, lng),
          };
        })
        .catch(() => null)
    );
  }
  return looked.get(key);
}
