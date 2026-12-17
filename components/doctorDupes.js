/**
 * Add doctor: is this doctor already in ERP? Before a new doctor goes for
 * approval, it is compared with the doctors (ERP Lead) of the rep's own HQs
 * and scored out of 100:
 *
 *   name        40   ignoring Dr, dots, initials and word order; a spelling
 *                    slip still scores high
 *   place       40   same plus code, or within 100 m by lat / long (full);
 *                    less as it gets further, nothing past 500 m
 *   speciality  20   the same speciality
 *
 * When either side has no map point, place cannot be judged: the score is
 * name + speciality out of 60, scaled to 100 and capped at 79 (a warning,
 * never a block).
 *
 *   80% or more  -> already in ERP: the request is not sent
 *   50% - 79%    -> a possible duplicate: shown, the rep may still send
 *                   with a reason
 *
 * READ only. Never throws: a failed read gives { status: "error" }.
 */
import { plusCode } from "./doctorLocations";
import { SPECS } from "./addDoctorForm";
import { makeConn } from "./features/support-report/data/erpClient";

export const BLOCK_AT = 80;
export const WARN_AT = 50;

const W_NAME = 40;
const W_PLACE = 40;
const W_SPEC = 20;

/* ------------------------------------------------------------------ name */

const wordsOf = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/\bdr\b\.?/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);

function edits(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const alike = (a, b) => {
  const max = Math.max(a.length, b.length);
  return max ? 1 - edits(a, b) / max : 0;
};

/** 0..1: how alike two doctor names are. */
export function nameScore(a, b) {
  const wa = wordsOf(a);
  const wb = wordsOf(b);
  if (!wa.length || !wb.length) return 0;
  // Every word of the shorter name against its best match in the other.
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  let sum = 0;
  for (const w of short) sum += Math.max(...long.map((x) => alike(w, x)));
  const words = sum / short.length;
  // Spaces differ ("Senthil Kumar" / "Senthilkumar"): compare all joined.
  const joined = alike([...wa].sort().join(""), [...wb].sort().join(""));
  const glued = alike(wa.join(""), wb.join(""));
  // A shorter name that fully matches part of a longer one is not the same
  // as an equal name: a little off for every extra word.
  const extra = (long.length - short.length) * 0.08;
  return Math.max(0, Math.min(1, Math.max(words - extra, joined, glued)));
}

/* ----------------------------------------------------------------- place */

export function metresApart(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 0..1 for the nearest pair of points, and how far apart they are. */
function placeScore(points, ll) {
  let best = { s: 0, m: null };
  for (const p of points) {
    const m = metresApart(p, ll);
    const sameCode = plusCode(p[0], p[1]) === plusCode(ll[0], ll[1]);
    const s = sameCode || m <= 100 ? 1 : m <= 500 ? 1 - ((m - 100) / 400) * 0.7 : 0;
    if (best.m == null || s > best.s || (s === best.s && m < best.m)) best = { s, m };
  }
  return best;
}

/* ------------------------------------------------------------ speciality */

const SPEC_BY = new Map();
for (const [code, name] of SPECS) {
  SPEC_BY.set(String(code).toLowerCase(), code);
  SPEC_BY.set(String(name).toLowerCase(), code);
}
const specCode = (v) => SPEC_BY.get(String(v || "").trim().toLowerCase()) || String(v || "").trim().toUpperCase();

/* ---------------------------------------------------------------- score */

/**
 * The new doctor { name, spec, points: [[lat, lng], …] } against one ERP
 * doctor -> { pct, nameS, placeS, specS, metres, noPlace }.
 */
// A name that only partly matches counts for much less: two different
// doctors of the same speciality often sit in the same hospital.
const nameWeight = (s) => (s >= 0.85 ? s : s >= 0.6 ? s * 0.4 : 0);

export function scoreAgainst(mine, lead) {
  const nameS = nameScore(mine.name, lead.lead_name || lead.first_name || "");
  const nameW = nameWeight(nameS);
  const specS = mine.spec && specCode(lead.custom_specialty || lead.custom_speciality) === specCode(mine.spec) ? 1 : 0;
  const ll = [Number(lead.custom_latitude), Number(lead.custom_longitude)];
  const hasLL = ll[0] > 0 && ll[1] > 0;
  const points = (mine.points || []).filter((p) => Array.isArray(p) && p[0] > 0 && p[1] > 0);
  if (!hasLL || !points.length) {
    const pct = Math.min(BLOCK_AT - 1, Math.round(((nameW * W_NAME + specS * W_SPEC) / (W_NAME + W_SPEC)) * 100));
    return { pct, nameS, placeS: null, specS, metres: null, noPlace: true };
  }
  const pl = placeScore(points, ll);
  let pct = Math.round(nameW * W_NAME + pl.s * W_PLACE + specS * W_SPEC);
  // A clearly different name is never a block, only at most a warning.
  if (nameS < 0.85) pct = Math.min(pct, BLOCK_AT - 1);
  // A different name altogether is not a duplicate, even next door with the same speciality.
  if (nameS < 0.6) pct = Math.min(pct, WARN_AT - 1);
  return { pct, nameS, placeS: pl.s, specS, metres: Math.round(pl.m), noPlace: false };
}

/* ------------------------------------------------------------ ERP read */

const LEAD_FIELDS = ["name", "lead_name", "first_name", "custom_specialty", "custom_speciality", "territory", "custom_latitude", "custom_longitude", "status"];
const cache = new Map();

/** The doctors (ERP Lead) of these HQs, once per login and HQ list. */
function leadsOfHqs(creds, hqs) {
  const key = `${creds.erpUrl}|${creds.authToken}|${[...hqs].sort().join("|")}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const conn = makeConn({ url: creds.erpUrl, token: creds.authToken });
    const q = new URLSearchParams({
      fields: JSON.stringify(LEAD_FIELDS),
      // A doctor's HQ is on its seat rows (as the doctor list filters it),
      // not only its territory, which is empty for about 1 in 8 doctors.
      filters: JSON.stringify([["Role Profile Multiselect", "hq", "in", [...hqs]]]),
      limit_page_length: "20000",
    });
    const res = await fetch(`${conn.origin}/api/resource/Lead?${q}`, {
      headers: { Accept: "application/json", Authorization: conn.authToken },
    });
    if (!res.ok) throw new Error(`ERP said ${res.status}`);
    const json = await res.json();
    const rows = Array.isArray(json?.data) ? json.data : [];
    // A doctor with several seat rows in these HQs comes back once per row.
    const seen = new Set();
    return rows.filter((r) => !seen.has(r.name) && seen.add(r.name));
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

/** The rep's own HQs (the planner's seat: own HQ options and the team's seats). */
async function myHqs(creds, me) {
  const { bindPlanner, loadTeam, deriveSeat } = await import("./doctorPlanVisit");
  if (!bindPlanner({ erpUrl: creds.erpUrl, authToken: creds.authToken, me })) return [];
  const team = await loadTeam();
  const seat = deriveSeat(team);
  const set = new Set();
  (seat.ownHqOptions || []).forEach((o) => o?.value && set.add(o.value));
  if (seat.ownSeatHq) set.add(seat.ownSeatHq);
  seat.seatHqs?.forEach?.((h) => h && set.add(h));
  return [...set];
}

/**
 * The likely duplicates of a new doctor in the rep's HQs, best first.
 * mine: { name, spec, points }
 * -> { status: "ready", list: [{ code, name, hq, pct, metres, noPlace }], top, hqs }
 *  | { status: "nohq" } | { status: "error", error }
 */
export async function findDuplicates(creds, me, mine) {
  try {
    if (!creds?.erpUrl || !creds?.authToken) return { status: "error", error: "Not signed in" };
    const hqs = await myHqs(creds, me);
    if (!hqs.length) return { status: "nohq" };
    const leads = await leadsOfHqs(creds, hqs);
    const list = leads
      .map((l) => ({ l, s: scoreAgainst(mine, l) }))
      .filter((x) => x.s.pct >= WARN_AT)
      .sort((a, b) => b.s.pct - a.s.pct)
      .slice(0, 5)
      .map(({ l, s }) => ({
        code: l.name,
        name: l.lead_name || l.first_name || l.name,
        hq: l.territory || "",
        spec: l.custom_specialty || l.custom_speciality || "",
        pct: s.pct,
        metres: s.metres,
        noPlace: s.noPlace,
      }));
    return { status: "ready", list, top: list[0]?.pct ?? 0, hqs };
  } catch (e) {
    return { status: "error", error: e?.message || "Couldn't check ERP" };
  }
}
