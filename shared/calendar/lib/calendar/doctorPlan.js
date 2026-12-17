import { isSameDay } from "date-fns";
import { TAG_IDS } from "@calendar/components/calendar/constants";
import { resolveSeatHqs, resolveVisibleRoleIds } from "@calendar/lib/employeeHeirachy";
import { roleCodeFromProfile } from "@calendar/lib/meetingRoles";

/* Doctor visits -- the Team plan sheet's data (Planner, Dec 2026).

   Pure functions only: the sheet reads the team from the role hierarchy the
   calendar already holds (elbritRoleEdges + users), the doctors from each
   seat's mapping (fetchDoctorsByRoles, loaded by useSeatDoctors), and today's
   plan from the events the calendar already holds. Nothing here talks to ERP.

   A "seat" is a Role Profile (BE1-CND-CH-ERD). Doctors are mapped to seats, not
   to people, so a vacant seat still has doctors to plan. */

export const ALL_ID = "__all";

export const PLAN_MODES = [
  { key: "need", short: "To plan", label: "Not planned" },
  { key: "plan", short: "Planned", label: "Today’s plan" },
  { key: "done", short: "Visited", label: "Visited today" },
];

const initialsOf = (name) => {
  const words = String(name ?? "")
    .replace(/^\s*dr\.?\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "?";
};

export const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] || "";

export const doctorInitials = initialsOf;

// Avatar tones from the reference: violet, teal, amber, by seat order.
const TONES = [
  ["#9333ea", "#ffffff"],
  ["#5fbdbd", "#1b2559"],
  ["#d97706", "#1b2559"],
];

/* The team under the viewer, as a tree of seats.
   -> { rootId, nodes: Map(id -> node) }
   node: { id, code, hq, isGroup, parent, kids: [], person: { id, name } | null,
           label, first, av, avBg, avFg }

   The root is the viewer's own seat when it heads everything they can see (a
   BE, ABM, RBM, SM). An admin sees several unrelated trees, so they get a
   virtual "All teams" root over the top seats instead. */
export function buildTeam(elbritRoleEdges = [], users = [], viewerRoleId) {
  // The seats you see, plus every seat you plan for (head office -- Admin, IT,
  // GM, CEO -- plans for all of them, though no seat reports to theirs), and
  // the managers above those so each one hangs in its own team.
  const visible = new Set(resolveVisibleRoleIds(elbritRoleEdges, viewerRoleId));
  const parentOf = new Map(
    elbritRoleEdges.map(({ node }) => [node?.role_id, node?.parent_elbrit_role_id__name ?? null])
  );
  resolveSeatHqs(elbritRoleEdges, viewerRoleId).forEach((_hq, seat) => {
    for (let id = seat; id && !visible.has(id); id = parentOf.get(id)) visible.add(id);
  });
  const nodes = new Map();
  const personBySeat = new Map();
  users.forEach((user) => {
    if (user?.roleId && !personBySeat.has(user.roleId)) {
      personBySeat.set(user.roleId, { id: user.id, name: user.name });
    }
  });

  let order = 0;
  elbritRoleEdges.forEach(({ node }) => {
    const id = node?.role_id;
    if (!id || !visible.has(id) || nodes.has(id)) return;
    const person = personBySeat.get(id) ?? null;
    const code = roleCodeFromProfile(id) ?? "";
    const tone = TONES[order++ % TONES.length];
    const label = person?.name ?? `${code} (vacant)`;
    nodes.set(id, {
      id,
      code,
      hq: node.hq ?? null,
      isGroup: !!node.is_group,
      parent: node.parent_elbrit_role_id__name ?? null,
      kids: [],
      person,
      label,
      first: person ? firstName(person.name) : code,
      vacant: !person,
      av: person ? initialsOf(person.name) : code.slice(0, 2),
      avBg: tone[0],
      avFg: tone[1],
    });
  });

  nodes.forEach((node) => {
    const parent = node.parent && nodes.get(node.parent);
    if (parent) parent.kids.push(node.id);
  });
  const byName = (a, b) => nodes.get(a).label.localeCompare(nodes.get(b).label);
  nodes.forEach((node) => node.kids.sort(byName));

  const tops = [...nodes.values()].filter((n) => !n.parent || !nodes.has(n.parent)).map((n) => n.id);
  if (tops.length === 1 && tops[0] === viewerRoleId) {
    return { rootId: viewerRoleId, nodes };
  }
  nodes.set(ALL_ID, {
    id: ALL_ID,
    code: "",
    hq: null,
    isGroup: true,
    parent: null,
    kids: tops.sort(byName),
    person: null,
    label: "All teams",
    first: "All teams",
    av: "All",
    avBg: "#eaf0ff",
    avFg: "#1b2559",
  });
  return { rootId: ALL_ID, nodes };
}

// Every seat at and under `id`.
export function seatsUnder(team, id) {
  const out = [];
  const walk = (seatId) => {
    const node = team.nodes.get(seatId);
    if (!node) return;
    if (seatId !== ALL_ID) out.push(seatId);
    node.kids.forEach(walk);
  };
  walk(id);
  return out;
}

/* The seats under `id` that can hold doctors: those with a real HQ
   ("HQ-Erode"). A manager's own territory is often a region no doctor is
   mapped to, and asking ERP for it would only cost a round trip. */
export function doctorSeatsUnder(team, id) {
  return seatsUnder(team, id).filter((seatId) => /^HQ-/i.test(team.nodes.get(seatId)?.hq ?? ""));
}

const doctorIdsOf = (doctor) =>
  (Array.isArray(doctor) ? doctor : [doctor])
    .map((entry) => (entry && typeof entry === "object" ? entry.value ?? entry.name : entry))
    .filter(Boolean)
    .map(String);

/* The day's doctor visits, one entry per (seat, doctor).
   -> Map("seat:doctor" -> { seat, doctorId, doctorName, status: "plan" | "done",
                              visitedAt, event }) */
export function dayVisits(allEvents = [], day, users = []) {
  const seatByEmployee = new Map(users.map((u) => [String(u.id), u.roleId]));
  const out = new Map();
  allEvents.forEach((event) => {
    if (event?.tags !== TAG_IDS.DOCTOR_VISIT_PLAN || !event.startDate) return;
    if (!isSameDay(new Date(event.startDate), day)) return;
    const doctorName = String(event.title ?? "").split("-")[0].trim();
    const staff = (event.participants ?? []).filter((p) => p?.type === "Employee");
    doctorIdsOf(event.doctor).forEach((doctorId) => {
      staff.forEach((p) => {
        const seat = p.role_profile?.name ?? p.role_profile ?? seatByEmployee.get(String(p.id));
        if (!seat || typeof seat !== "string") return;
        const done = String(p.attending).toLowerCase() === "yes";
        const key = `${seat}:${doctorId}`;
        const prev = out.get(key);
        // A doctor planned twice in a day counts once; a done visit wins.
        if (prev && (prev.status === "done" || !done)) return;
        out.set(key, {
          seat,
          doctorId,
          doctorName,
          status: done ? "done" : "plan",
          visitedAt: done && p.custom_visit_time ? new Date(p.custom_visit_time) : null,
          event,
        });
      });
    });
  });
  return out;
}

/* Every doctor card for the seats in view, with its status for the day.
   doctorsBySeat: Map(seat -> [doctor option from fetchDoctorsByRoles])
   -> [{ key, seat, doctorId, name, spec, city, hq, status, visitedAt, event, doctor }] */
export function buildDoctorCards(seats, doctorsBySeat, visits) {
  const cards = [];
  const seen = new Set();
  seats.forEach((seat) => {
    (doctorsBySeat.get(seat) ?? []).forEach((doctor) => {
      const key = `${seat}:${doctor.value}`;
      if (seen.has(key)) return;
      seen.add(key);
      const visit = visits.get(key);
      cards.push({
        key,
        seat,
        doctorId: String(doctor.value),
        name: doctor.label || doctor.value,
        spec: doctor.fsl_speciality__name || "",
        city: doctor.city || "",
        hq: doctor.territory__name || "",
        status: visit?.status ?? "need",
        visitedAt: visit?.visitedAt ?? null,
        event: visit?.event ?? null,
        doctor,
      });
    });
  });
  // Visits to doctors not on the seat's mapping (a joint call, an old
  // mapping) still belong on the plan.
  const inView = new Set(seats);
  visits.forEach((visit, key) => {
    if (seen.has(key) || !inView.has(visit.seat)) return;
    seen.add(key);
    cards.push({
      key,
      seat: visit.seat,
      doctorId: visit.doctorId,
      name: visit.doctorName || visit.doctorId,
      spec: "",
      city: "",
      hq: visit.event?.hqTerritory || "",
      status: visit.status,
      visitedAt: visit.visitedAt,
      event: visit.event,
      doctor: null,
    });
  });
  return cards;
}

const nameKey = (card) => String(card.name).replace(/^\s*dr\.?\s+/i, "").trim();

/* Cards for one mode, in the reference's default order: not planned -- the
   longest since a visit first (never visited leads); planned and visited --
   by name. lastVisitByDoctor: Map(doctorId -> timestamp). */
export function cardsForMode(cards, mode, lastVisitByDoctor) {
  const list = cards.filter((card) => card.status === mode);
  if (mode === "need") {
    const last = (card) => lastVisitByDoctor.get(card.doctorId) ?? -1;
    return list.sort((a, b) => last(a) - last(b) || nameKey(a).localeCompare(nameKey(b)));
  }
  if (mode === "done") {
    return list.sort((a, b) => (b.visitedAt ?? 0) - (a.visitedAt ?? 0) || nameKey(a).localeCompare(nameKey(b)));
  }
  return list.sort((a, b) => nameKey(a).localeCompare(nameKey(b)));
}

export function countByMode(cards) {
  const counts = { need: 0, plan: 0, done: 0 };
  cards.forEach((card) => {
    counts[card.status] += 1;
  });
  return counts;
}

/* ---------- card figures (step 2) ---------- */

// The ROI a doctor is held to. The reference's target; one place to change it.
export const ROI_TARGET = 3;
// Below this the ROI has "dropped" (red), between it and the target "below" (amber).
const ROI_LOW = 1.5;
const GONE_DAYS = 90;
const DAY = 86400000;

export const ISSUES = [
  { key: "roi", label: "ROI dropped", bg: "#fee2e2" },
  { key: "gone", label: "No visit for months", bg: "#fee2e2" },
  { key: "pob", label: "No POB lately", bg: "#fde68a" },
  { key: "below", label: "Below target ROI", bg: "#fde68a" },
  { key: "due", label: "Visit due", bg: "#fde68a" },
];
const ISSUE_RANK = Object.fromEntries(ISSUES.map((x, n) => [x.key, n]));

const inSeat = (row, seat) =>
  (row.hq == null || !seat.hq || row.hq === seat.hq) && (row.dept == null || !seat.dept || row.dept === seat.dept);

const shortMoney = (n) => (n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `₹${Math.round(n / 1e3)}k` : `₹${Math.round(n)}`);
export const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "4 Dec"; a date from another year says which: "19 Dec ’25".
const dayMonth = (t) => {
  const d = new Date(t);
  const year = d.getFullYear() === new Date().getFullYear() ? "" : ` ’${String(d.getFullYear()).slice(2)}`;
  return `${d.getDate()} ${MONTH[d.getMonth()]}${year}`;
};

/* One card's figures from its doctor's raw rows (doctorStats.js), cut to the
   card's seat: its HQ and department, as the doctor popup cuts a BE's view.
   seat: { hq, dept }; teamSeats: Set of seats the reader may see visits of;
   nameOf(employeeId) -> name. -> null while the rows are not read. */
export function summariseStats(raw, seat, teamSeats, nameOf, now = Date.now()) {
  if (!raw) return null;
  const support = raw.support.filter((r) => inSeat(r, seat));
  const service = raw.service.filter((r) => inSeat(r, seat)).sort((a, b) => b.t - a.t);

  // Latest ROI, the popup's rule (analytics.js computeRoi): support earned from
  // the month of the latest service on, over every rupee of service since it.
  let roi = null;
  let need = null;
  if (service.length) {
    const s = service[0];
    const start = new Date(new Date(s.t).getFullYear(), new Date(s.t).getMonth(), 1).getTime();
    const earned = support.filter((r) => r.t >= start).reduce((a, r) => a + r.amt, 0);
    const spent = service.filter((r) => r.t >= s.t).reduce((a, r) => a + r.amt, 0);
    if (spent > 0) {
      roi = earned / spent;
      need = Math.max(0, Math.round(spent * ROI_TARGET - earned));
    }
  }
  const firstService = service.length ? service[service.length - 1].t : null;
  const years = firstService == null ? null : Math.max(0, (now - firstService) / (365.25 * DAY));

  const visits = raw.visits
    .filter((v) => !teamSeats || v.seats.some((s) => teamSeats.has(s)))
    .slice(0, 6)
    .map((v) => {
      const who = v.staff.map((id) => initialsOf(nameOf(id) ?? "")).filter((x) => x && x !== "?");
      const pob = raw.pob.get(v.id) ?? 0;
      return {
        id: v.id,
        t: v.t,
        date: dayMonth(v.t),
        who: who.slice(0, 2).join("+") || "—",
        pob,
        pobText: pob ? shortMoney(pob) : "No POB",
      };
    });

  const lastVisit = visits[0]?.t ?? null;
  const days = lastVisit == null ? null : Math.floor((now - lastVisit) / DAY);
  const noPob = visits.length > 0 && visits.slice(0, 3).every((v) => !v.pob);
  let issue;
  if (roi != null && roi < ROI_LOW) issue = { key: "roi", text: `ROI dropped to ${roi.toFixed(1)}x` };
  else if (days == null) issue = { key: "gone", text: "No visit on record" };
  else if (days >= GONE_DAYS) issue = { key: "gone", text: `No visit for ${Math.floor(days / 30)} months` };
  else if (noPob) issue = { key: "pob", text: `No POB in last ${Math.min(3, visits.length)} visits` };
  else if (need) issue = { key: "below", text: "Below target ROI" };
  else issue = { key: "due", text: "Visit due this month" };

  return {
    ok: raw.ok,
    roi,
    roiText: roi == null ? "—" : `${roi.toFixed(1)}x`,
    roiTone: roi == null ? "#6b7280" : roi >= ROI_TARGET ? "#15803d" : roi >= ROI_LOW ? "#b45309" : "#dc2626",
    // The bar runs to 125 % of the target, with the target mark at 80 %.
    barPct: roi == null ? 0 : Math.max(3, Math.min(100, (roi / (ROI_TARGET * 1.25)) * 100)),
    targetPct: roi == null ? null : Math.round((roi / ROI_TARGET) * 100),
    need,
    needText: need == null ? "—" : need ? rupees(need) : "None",
    yearsText: years == null ? "—" : years < 1 ? `${Math.max(1, Math.round(years * 12))} mo ago` : `${+years.toFixed(1)} yrs ago`,
    visits,
    lastVisit,
    issue,
    issueBg: ISSUES.find((x) => x.key === issue.key).bg,
  };
}

/* Most urgent first: the issue's rank, then the most support needed. Cards
   whose figures are not read yet keep their place at the end. */
export function byUrgency(statsOf) {
  return (a, b) => {
    const x = statsOf(a);
    const y = statsOf(b);
    if (!x || !y) return (x ? 0 : 1) - (y ? 0 : 1);
    return ISSUE_RANK[x.issue.key] - ISSUE_RANK[y.issue.key] || (y.need ?? 0) - (x.need ?? 0);
  };
}

/* ---------- filters and sort (step 3) ---------- */

export const SORTS = [
  { key: "urgent", label: "Most urgent first" },
  { key: "roi", label: "Last ROI, low to high" },
  { key: "need", label: "Support needed, high to low" },
  { key: "old", label: "Last visit, oldest first" },
  { key: "name", label: "Doctor name, A to Z" },
];
export const DEFAULT_SORT = "urgent";
// Sorts that need each card's ROI / visit figures read first.
export const STATS_SORTS = new Set(["urgent", "roi", "need", "old"]);

// The filter groups, in the panel's order. Tags join in step 5.
export const FILTER_GROUPS = [
  { key: "hq", label: "HQ" },
  { key: "issue", label: "Issue" },
  { key: "tags", label: "Tags" },
  { key: "spec", label: "Speciality" },
];
export const NO_FILTERS = Object.freeze({ hq: [], issue: [], tags: [], spec: [] });

const NO_SPEC = "Not set";
export const hqLabel = (hq) => String(hq ?? "").replace(/^HQ-/i, "") || "No HQ";

// The value a card files under, per group. Issue needs the card's figures.
export function filterValue(group, card, stats) {
  if (group === "hq") return card.hq || "";
  if (group === "spec") return card.spec || NO_SPEC;
  if (group === "issue") return stats?.issue.key ?? null;
  return null;
}

export const filterCount = (fil) => FILTER_GROUPS.reduce((n, g) => n + (fil[g.key]?.length ?? 0), 0);

/** Whether a card passes every filter group (OR within a group, AND across).
    A card can carry several tags, so `tagsOf(card)` lists them. */
export function matchesFilters(card, fil, statsOf, tagsOf = () => []) {
  return FILTER_GROUPS.every(({ key }) => {
    const want = fil[key];
    if (!want?.length) return true;
    if (key === "tags") {
      const have = tagsOf(card);
      return want.some((tag) => have.includes(tag));
    }
    return want.includes(filterValue(key, card, key === "issue" ? statsOf(card) : null));
  });
}

/** The options of one group across `cards`, with how many cards each holds.
    Tags take `tags` = { keys, tagsOf, info }: the tags to offer, in order. */
export function filterOptions(group, cards, statsOf, tags) {
  if (group === "tags") {
    if (!tags) return [];
    const counts = new Map();
    cards.forEach((card) => tags.tagsOf(card).forEach((key) => counts.set(key, (counts.get(key) ?? 0) + 1)));
    return tags.keys.map((key) => ({ value: key, label: tags.info(key)?.label ?? key, n: counts.get(key) ?? 0 }));
  }
  if (group === "issue") {
    const counts = new Map();
    cards.forEach((card) => {
      const key = statsOf(card)?.issue.key;
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return ISSUES.map((x) => ({ value: x.key, label: x.label, n: counts.get(x.key) ?? 0 }));
  }
  const counts = new Map();
  cards.forEach((card) => {
    const value = filterValue(group, card);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  });
  return [...counts]
    .map(([value, n]) => ({ value, label: group === "hq" ? hqLabel(value) : titleCaseWords(value), n }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

// "PHYSICIAN" / "gynae" -> "Physician" / "Gynae". Short capitals are
// acronyms (CP, GP, ENT) and mixed case is already right: both left alone.
function titleCaseWords(text) {
  const s = String(text ?? "");
  if (/^[A-Z.]{1,4}$/.test(s)) return s;
  return s === s.toUpperCase() || s === s.toLowerCase() ? s.toLowerCase().replace(/(^|[\s/-])\S/g, (c) => c.toUpperCase()) : s;
}

export function optionLabel(group, value, tagLabel) {
  if (group === "tags") return tagLabel?.(value) ?? value;
  if (group === "issue") return ISSUES.find((x) => x.key === value)?.label ?? value;
  if (group === "hq") return `HQ ${hqLabel(value)}`;
  return titleCaseWords(value);
}

/* The list's order for a sort key. Cards whose figures are not read yet go
   last on a figures sort; ties fall back to the name. On "most urgent",
   doctors tagged Urgent come first, as in the reference. */
export function sorter(key, statsOf, lastVisitOf, taggedUrgent = () => false) {
  const byName = (a, b) => nameKey(a).localeCompare(nameKey(b));
  if (key === "name") return byName;
  if (key === "urgent") {
    const urgent = byUrgency(statsOf);
    return (a, b) => (taggedUrgent(b) ? 1 : 0) - (taggedUrgent(a) ? 1 : 0) || urgent(a, b) || byName(a, b);
  }
  const value = (card) => {
    const stats = statsOf(card);
    if (key === "old") return stats?.lastVisit ?? lastVisitOf(card) ?? -Infinity;
    if (!stats) return null;
    return key === "roi" ? stats.roi : stats.need;
  };
  return (a, b) => {
    const x = value(a);
    const y = value(b);
    if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0) || byName(a, b);
    return (key === "need" ? y - x : x - y) || byName(a, b);
  };
}

/* ---------- Step 6: map and "Not in field today" ---------- */

// ERP towns come in any case ("kanpur", "VELLORE"); shown as "Kanpur".
export const titleCase = (text) =>
  String(text ?? "").trim().toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

// India's box: a point outside it is a slip (0,0, a blank), not a place.
const inLat = (v) => v >= 6 && v <= 37.5;
const inLng = (v) => v >= 68 && v <= 98;

/* A doctor's Lead latitude/longitude, or null. Swapped pairs are read the
   right way round. */
export function doctorPoint(doctor) {
  const lat = Number(doctor?.custom_latitude);
  const lng = Number(doctor?.custom_longitude);
  if (!lat || !lng) return null;
  if (inLat(lat) && inLng(lng)) return { lat, lng };
  if (inLat(lng) && inLng(lat)) return { lat: lng, lng: lat };
  return null;
}

const hashOf = (text) => {
  let h = 7;
  for (let n = 0; n < text.length; n += 1) h = (h * 31 + text.charCodeAt(n)) % 100003;
  return h;
};

// The value at fraction q of the sorted list.
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/* The map's points, after the reference's tpRaw. A doctor sits at their own
   latitude/longitude; one without sits close around the middle of the
   located doctors of the same town (the reference's town spread). Points are
   in map units: x = longitude shrunk by the latitude's cosine, y = -latitude,
   so a kilometre is the same length both ways. The view (zoom, pan, the
   clusters) is the map component's.
   -> { points: [{ card, town, x, y }], towns: [{ label, x, y, n }],
        box: [x0, x1, y0, y1] (the 3rd-97th percentile, so one stray point
        does not shrink the first view to a dot), unplaced } */
export function mapPoints(cards) {
  const townOf = (card) => titleCase(card.city) || hqLabel(card.hq);
  const located = cards.map((card) => ({ card, at: doctorPoint(card.doctor), town: townOf(card) }));
  const sums = new Map();
  located.forEach(({ at, town }) => {
    if (!at) return;
    const s = sums.get(town) ?? { lat: 0, lng: 0, n: 0 };
    sums.set(town, { lat: s.lat + at.lat, lng: s.lng + at.lng, n: s.n + 1 });
  });
  const lats = located.filter((p) => p.at).map((p) => p.at.lat);
  const midLat = lats.length ? lats.reduce((a, b) => a + b, 0) / lats.length : 23;
  const squeeze = Math.cos((midLat * Math.PI) / 180);

  const points = [];
  let unplaced = 0;
  located.forEach(({ card, at, town }) => {
    let lat = at?.lat;
    let lng = at?.lng;
    if (!at) {
      const s = sums.get(town);
      if (!s) {
        unplaced += 1;
        return;
      }
      // About a kilometre or two round the town's middle, the same each time.
      const h = hashOf(card.key);
      const turn = ((h % 360) * Math.PI) / 180;
      const r = 0.004 + (h % 9) * 0.0015;
      lat = s.lat / s.n + Math.sin(turn) * r;
      lng = s.lng / s.n + Math.cos(turn) * r;
    }
    points.push({ card, town, x: lng * squeeze, y: -lat });
  });

  const towns = [...sums.entries()]
    .map(([label, s]) => ({ label, n: s.n, x: (s.lng / s.n) * squeeze, y: -(s.lat / s.n) }))
    .sort((a, b) => b.n - a.n);

  const range = (values) => {
    if (!values.length) return [0, 0];
    const sorted = [...values].sort((a, b) => a - b);
    const cut = sorted.length >= 30 ? 0.03 : 0;
    return [quantile(sorted, cut), quantile(sorted, 1 - cut)];
  };
  const [x0, x1] = range(points.map((p) => p.x));
  const [y0, y1] = range(points.map((p) => p.y));
  return { points, towns, box: [x0, x1, y0, y1], unplaced };
}

export const AWAY_KINDS = [
  { key: "leave", chip: "On leave", sum: "on leave", bg: "#fde68a" },
  { key: "other", chip: "Other work", sum: "other work", bg: "#fde68a" },
  { key: "noplan", chip: "No plan", sum: "no plan", bg: "#fee2e2" },
];

/* Not in field today, after the reference's TP_AWAY: the people on `seats`
   who are on leave, on other work (an Other event that day), or -- with
   doctors to see -- have no visit planned. A vacant seat has no one to ask.
   leaves: Map(employee id -> { type, half, open }) for the day.
   -> [{ seat, kind, chip, bg, why }] leave first, then other work, then no plan */
export function awayToday({ team, seats, visits, leaves, allEvents = [], day, users = [], doctorsBySeat, isToday }) {
  const seatByEmployee = new Map(users.map((u) => [String(u.id), u.roleId]));
  const planned = new Set([...visits.values()].map((v) => v.seat));
  const other = new Map();
  allEvents.forEach((event) => {
    if (event?.tags !== TAG_IDS.OTHER || !event.startDate || !isSameDay(new Date(event.startDate), day)) return;
    (event.participants ?? [])
      .filter((p) => p?.type === "Employee")
      .forEach((p) => {
        const seat = p.role_profile?.name ?? p.role_profile ?? seatByEmployee.get(String(p.id));
        if (typeof seat === "string" && !other.has(seat)) other.set(seat, String(event.title ?? "").trim());
      });
  });
  const kind = (key) => AWAY_KINDS.find((k) => k.key === key);
  const out = [];
  seats.forEach((seat) => {
    const node = team.nodes.get(seat);
    if (!node?.person) return;
    const leave = leaves?.get(String(node.person.id));
    let away = null;
    if (leave) {
      away = {
        ...kind("leave"),
        why: `${leave.type || "Leave"}, ${leave.half ? "half day" : "full day"}${leave.open ? " · not approved yet" : ""}`,
      };
    } else if (other.has(seat)) {
      away = { ...kind("other"), why: other.get(seat) || "Other work" };
    } else if (!planned.has(seat) && doctorsBySeat.get(seat)?.length) {
      away = { ...kind("noplan"), why: `Has not planned a doctor visit ${isToday ? "for today" : "for this day"}` };
    }
    if (away) out.push({ seat, kind: away.key, chip: away.chip, bg: away.bg, why: away.why });
  });
  const order = AWAY_KINDS.map((k) => k.key);
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
