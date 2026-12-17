/**
 * addDoctorForm — the rules of the "Add new doctor" wizard (AddDoctorWizard.jsx).
 *
 * Copied from the design (D:\app\doctor-design\main.dc.html, `class Component`:
 * SPECS, SPEC_ICON, OPDS, REQ, STEP_OF, LABELS, SCAN, CITIES, QUICK, tone(),
 * errors(), placeOf(), the review rows) so the wizard checks and words things
 * exactly as the design does. Pure values and functions: no React, no ERP.
 * The speciality list and colours are the app's own (ERP's full list, the
 * cards' colours), not the design's ten.
 */

import { toneOf } from "./doctorRow";
import { locationRow } from "./doctorSave";
import { locationKey, pharmacyRow } from "./doctorPharmacies";

/* ------------------------------------------------------------ the lists */

/**
 * A speciality's colours in the wizard: the SAME colours the doctor cards and
 * the popup give it (doctorRow.js toneOf), so a doctor added as Cardiology is
 * the same red here as on its card. Shaped as the design's tone() was.
 */
export function tone(spec) {
  const { avatar, chip, text } = toneOf(spec).hex;
  return { avatarBg: avatar, chipBg: chip, fg: text };
}

/**
 * [ERP value, full name] — every speciality ERP has (its "Specialty" list,
 * read 2026-12-09: 19 names), written exactly as ERP stores them, since the
 * request sends this value. The design showed only ten. ERP has both
 * "RHEUMATO" (4 doctors) and "Rheumatology" (41): the same speciality, one
 * colour on the cards, so the wizard offers it once, as the one most doctors
 * have. In order of the full name, so a rep finds one quickly.
 */
export const SPECS = [
  ["ANDRO", "Andrology"],
  ["CARDIO", "Cardiology"],
  ["Chest Phy", "Chest physician"],
  ["CP", "Consulting physician"],
  ["Diabeto", "Diabetology"],
  ["ENT", "Ear, nose and throat"],
  ["Endo", "Endocrinology"],
  ["GASTRO", "Gastroenterology"],
  ["Gastro Surgeon", "Gastro surgeon"],
  ["GP", "General practice"],
  ["GYNAE", "Gynaecology"],
  ["NEPHRO", "Nephrology"],
  ["NEURO", "Neurology"],
  ["ORTHO", "Orthopaedics"],
  ["PHYSICIAN", "Physician"],
  ["Rheumatology", "Rheumatology"],
  ["Surgeon", "Surgeon"],
  ["URO", "Urology"],
];

const CUP = "M5 3v5a4 4 0 0 0 8 0V3M9 12v2.5a4.5 4.5 0 0 0 9 0V13M16 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0";
const SCALPEL = "M14.5 3.5l6 6-9.5 9.5-4-4 7.5-11.5ZM7 15l-4 4";
// The design's icons for its ten, and icons in the same style for the rest.
export const SPEC_ICON = {
  CP: CUP,
  GP: CUP,
  PHYSICIAN: CUP,
  Diabeto: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z",
  NEURO: "M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1",
  CARDIO: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10ZM7.5 12h2l1.5-2.5 2 4 1.5-1.5h2",
  NEPHRO: "M15 4c3 0 5 3 5 7s-2 9-6 9c-2 0-3-1.5-3-3 0-2 2-2.5 2-5s-2-3-2-5 1.5-3 4-3ZM8 7c-2 1-4 3-4 6s2 5 4 5",
  GYNAE: "M7 9a5 5 0 1 0 10 0a5 5 0 1 0-10 0M12 14v7M9 18h6",
  Surgeon: SCALPEL,
  "Gastro Surgeon": SCALPEL,
  ORTHO: "M7.5 4.5a2.5 2.5 0 0 0-3.5 3.5 2.5 2.5 0 0 0 3.5 3.5l5 5a2.5 2.5 0 0 0 3.5 3.5 2.5 2.5 0 0 0 3.5-3.5 2.5 2.5 0 0 0-3.5-3.5l-5-5a2.5 2.5 0 0 0-3.5-3.5Z",
  ANDRO: "M5 14a5 5 0 1 0 10 0a5 5 0 1 0-10 0M13.5 10.5 20 4M15 4h5v5",
  "Chest Phy": "M12 3v8m0 0-2 2m2-2 2 2M10 9c-3 0-5 3-5 7v2.5A1.5 1.5 0 0 0 6.5 20c2 0 3.5-1 3.5-4V9ZM14 9c3 0 5 3 5 7v2.5a1.5 1.5 0 0 1-1.5 1.5c-2 0-3.5-1-3.5-4V9Z",
  ENT: "M7 9a5 5 0 0 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0M10 9a2 2 0 0 1 4 0c0 1.5-2 2-2 3.5",
  Endo: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M7.5 14h9",
  GASTRO: "M9 3v4c0 1.5-1 2.5-2.5 3.5S4 13 4 15.5A5.5 5.5 0 0 0 9.5 21c3 0 4.5-2 6.5-2 2.5 0 4-2 4-5 0-4-3-6-5.5-6S11 7 11 5V3",
  Rheumatology: "M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v7.5c0 4-2.5 7.5-6.5 7.5-3 0-4.5-1.5-6-4l-1.8-3a1.5 1.5 0 0 1 2.6-1.5L8 15",
  URO: "M12 3v4M8 7h8a3 3 0 0 1 3 3v3a7 7 0 0 1-14 0v-3a3 3 0 0 1 3-3ZM12 20v1",
};

/** [value, words for a screen reader] — patients a day. */
export const OPDS = [["10", "10"], ["20", "20"], ["30", "30"], ["40", "40"], ["50", "50"], ["50+", "More than 50"]];

export const REQ = ["name", "mobile", "degrees", "spec", "locs"];
export const STEP_OF = { name: 2, mobile: 2, degrees: 2, spec: 2, locs: 3 };
export const LABELS = { name: "Doctor name", mobile: "Mobile", degrees: "Degrees", spec: "Speciality", locs: "Locations" };

/**
 * The design's sample visiting card. Used ONLY in demo mode (saveToErp off):
 * the design fills these six details when a card is "read".
 */
export const DEMO_CARD = {
  name: "Dr Kavitha Raman",
  degrees: "MBBS, MD (OG)",
  spec: "GYNAE",
  mobile: "9841023456",
  place: "Raman Women's Clinic",
  address: "14, 2nd Main Road, Anna Nagar, Chennai 600040",
};

/** The design's sample "already in your list" names, for demo mode without ERP. */
export const DEMO_KNOWN = ["dr yuvaraj", "dr sabesan", "dr punitha", "dr sivakumar"];

const CITIES = ["chennai", "coimbatore", "madurai", "trichy", "salem", "erode", "vellore", "tirunelveli", "nagercoil", "tirupur", "hyderabad", "karimnagar", "thrissur", "bengaluru", "kochi", "tenkasi"];

export const QUICK = ["High OPD", "Own pharmacy", "Near my route", "Relevant speciality"];

/** [type, sub line, icon] — "Works at a". */
export const TYPES = [
  ["Clinic", "Clinic or nursing home", "M12 3v6m-3-3h6M4 21V10l8-5 8 5v11M9 21v-5h6v5"],
  ["Hospital", "Pharmacy is attached", "M3 21h18M5 21V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v16M10 8h4m-2-2v4M9 14h.01M15 14h.01M9 17h.01M15 17h.01"],
];

/** [form key, label, sub line, icon] — "Pharmacy", for a clinic. */
export const PHARM = [
  ["att", "Attached", "Inside the clinic", "M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6"],
  ["out", "Outside", "A nearby medical shop", "M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"],
];

/** The review rows' icons. */
export const RV_ICON = {
  mobile: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  degrees: "M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5",
  address: "M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  opd: "M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.15a3.5 3.5 0 0 1 0 6.7",
  pharmacy: "M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7l-6 6ZM8.5 8.5l7 7",
};

/* ------------------------------------------------------------------ the form */

/** An empty form (the design's `fresh().form`). */
export function freshForm() {
  return { name: "", mobile: "", degrees: "", spec: "", type: "Clinic", place: "", address: "", opd: "", att: false, out: false, tags: [], newTag: "", remark: "" };
}

/**
 * What is still wrong with the form, in the design's words. `locs` are the
 * Locations step's places (ClinicDrawer drafts): at least one, each with
 * patients a day and, for a clinic, its pharmacy set-up.
 */
export function errorsOf(f, locs = []) {
  const e = {};
  if (!f.name.trim()) e.name = "Enter the doctor's name";
  else if (f.name.trim().length < 3) e.name = "This name looks too short";
  if (!f.mobile) e.mobile = "Enter a 10-digit mobile number";
  else if (!/^[6-9]\d{9}$/.test(f.mobile)) e.mobile = "Must be 10 digits, starting with 6 to 9";
  if (!f.degrees.trim()) e.degrees = "Enter at least one degree, like MBBS";
  if (!f.spec) e.spec = "Choose a speciality";
  const L = Array.isArray(locs) ? locs : [];
  const noOpd = L.find((d) => !d.opd);
  const noSetup = L.find((d) => d.kind !== "Hospital" && !d.att && !d.out);
  if (!L.length) e.locs = "Add at least one clinic or hospital";
  else if (noOpd) e.locs = `Open "${noOpd.name}" and choose patients a day`;
  else if (noSetup) e.locs = `Open "${noSetup.name}" and choose its pharmacy set-up`;
  return e;
}

/** True once anything has been typed or picked (leaving then asks first). */
export function isDirty(f) {
  return !!(f.name || f.mobile || f.degrees || f.spec || f.place || f.address || f.opd || f.att || f.out || f.remark || f.tags.length);
}

/**
 * The area and city of an address, for "Pinned: …" — the design's placeOf():
 * the last two parts that are words, not numbers or a PIN. "" when the address
 * has too little to go on.
 */
export function placeOf(addr) {
  const parts = String(addr)
    .split(",")
    .map((x) => x.replace(/\b\d{6}\b/g, "").trim())
    .filter((x) => x && !/^\d/.test(x) && /[a-z]/i.test(x));
  const city = CITIES.some((c) => String(addr).toLowerCase().includes(c));
  return parts.length < 2 && !city ? "" : parts.slice(-2).join(", ");
}

/** "9841023456" -> "98410 23456". */
export function fmtMobile(d) {
  return d.length > 5 ? d.slice(0, 5) + " " + d.slice(5) : d;
}

/** "kavitha raman" / "Dr. Kavitha" -> "Dr Kavitha raman" / "Dr Kavitha". */
export function drName(raw) {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  return /^dr\b/i.test(t) ? t.replace(/^dr\.?\s*/i, "Dr ") : "Dr " + t;
}

const SKIP = { dr: 1, "dr.": 1, mr: 1, mrs: 1, ms: 1, prof: 1 };
/** The review avatar's letters, as the design works them out. */
export function initialsFor(name) {
  const ws = String(name).split(/\s+/).filter((w) => w && !SKIP[w.toLowerCase()]);
  return ws.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";
}

/** The pharmacy line on the review and in the request. */
export function pharmacyText(f) {
  if (f.type === "Hospital") return "Attached at the hospital";
  if (f.att && f.out) return "Attached and outside";
  if (f.att) return "Attached, inside the clinic";
  if (f.out) return "Outside, a nearby shop";
  return "";
}

export function specName(code) {
  const s = SPECS.find((x) => x[0] === code);
  return s ? s[1] : "";
}

/* -------------------------------------------------------------- the request */

const pad = (n) => String(n).padStart(2, "0");
/** ERP's Datetime form, in the phone's own (Indian) time. */
export function erpNow(d = new Date()) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

/**
 * The finished form as an ERP "MSL Add Request" (UAT doctype, 16 Nov 2026).
 * The doctype has no columns of its own for mobile, address, OPD or pharmacy,
 * so every answer also rides whole in `answers` (its "Form Answers (JSON)").
 * `requester` is who is asking and their manager seats (addDoctorErp.js);
 * without it the seats are left out (demo mode builds this only to hand it to
 * onSaved, and never sends it).
 */
export function buildRequest({ form: f, scanned = {}, geoPlace = "", requester = null, now = new Date() }) {
  const name = drName(f.name);
  const spec = f.spec;
  const fromCard = Object.keys(scanned).filter((k) => scanned[k]);
  const answers = {
    doctor_name: name,
    mobile: f.mobile,
    degrees: f.degrees.trim(),
    speciality: spec,
    speciality_name: specName(spec),
    works_at: f.type,
    place_name: f.place.trim(),
    address: f.address.trim(),
    pinned_area: geoPlace || placeOf(f.address),
    patients_a_day: f.opd,
    pharmacy: pharmacyText(f),
    pharmacy_attached: f.type === "Hospital" ? true : !!f.att,
    pharmacy_outside: f.type === "Hospital" ? false : !!f.out,
    tags: f.tags.slice(),
    remark: f.remark.trim(),
    from_visiting_card: fromCard,
    source: "Add new doctor (Doctor page)",
  };
  const doc = {
    doctor_name: name,
    degree: answers.degrees,
    speciality: spec,
    facility: answers.place_name,
    be_remarks: answers.remark,
    answers: JSON.stringify(answers),
    status: "Pending",
    requested_on: erpNow(now),
  };
  if (requester) {
    Object.assign(doc, {
      be_seat: requester.seat || "",
      be_name: requester.name || "",
      be_user: requester.email || "",
      dept: requester.department || "",
      abm_seat: requester.abm?.seat || "",
      abm_name: requester.abm?.name || "",
      rbm_seat: requester.rbm?.seat || "",
      rbm_name: requester.rbm?.name || "",
      requested_by: requester.email || "",
    });
  }
  // Leave empty values out: ERP fills its own defaults, and "" says nothing.
  for (const k of Object.keys(doc)) if (doc[k] === "") delete doc[k];
  return { doc, answers };
}

/**
 * The finished form as an ERP "Visiting Cards" request (live ERP, 12 Dec
 * 2026; doctorSave.js REQUEST_DOCTYPE): a new doctor, no code yet, with the
 * details read or typed, one "Add" address row, and the fingerprints.
 *   prints     { file_sha256, image_hash, text_hash } (doctorSave photoPrints / textPrint)
 *   hasPhoto   a photo goes with it (source = photoKind, else "Visiting card";
 *              no photo -> "Other")
 *   photoKind  the photo reader's guess (lib/cardReader SOURCE_KINDS) | null
 * The rest of the form (OPD, pharmacy, tags, remark, the seats) rides along
 * under its own names; ERP keeps those once the doctype has the fields.
 */
export function buildDoctorRequest({ form: f, scanned = {}, geoPlace = "", requester = null, prints = {}, hasPhoto = false, photoKind = null, locs = null }) {
  const { answers } = buildRequest({ form: f, scanned, geoPlace });
  const area = String(geoPlace || placeOf(f.address));
  const city = area.split(",").map((s) => s.trim()).filter(Boolean).pop() || "";
  const addr = answers.address.replace(/\s+/g, " ");
  const doc = {
    doctor_name: answers.doctor_name,
    card_for: "New doctor",
    // What the photo shows, as the photo reader saw it (Address board,
    // Letterhead, Prescription pad); "Visiting card" when it couldn't tell.
    source_type: hasPhoto ? photoKind || "Visiting card" : "Other",
    status: "Pending",
    degree: answers.degrees,
    speciality: answers.speciality_name || answers.speciality,
    mobile: f.mobile,
    addresses: Array.isArray(locs) && locs.length
      ? locs.map((d, i) => locationRow(d, locationKey(i)))
      : [
      {
        action: "Add",
        clinic_type: f.type === "Hospital" ? "Hospital" : "Clinic",
        clinic_name: answers.place_name.slice(0, 140),
        address_line1: addr.slice(0, 240),
        address_line2: addr.slice(240, 480),
        city,
      },
    ],
    pharmacies: Array.isArray(locs) ? locs.flatMap((d, i) => (d.pharmacies ?? []).map((ph) => pharmacyRow(ph, locationKey(i)))) : [],
    locations_summary: Array.isArray(locs) ? JSON.stringify(locs.map((d) => ({ name: d.name, kind: d.kind, addr: d.addr, opd: d.opd, att: !!d.att, out: !!d.out, pharmacies: (d.pharmacies ?? []).map((p) => p.name) }))) : "",
    image_hash: prints.image_hash || "",
    file_sha256: prints.file_sha256 || "",
    text_hash: prints.text_hash || "",
    // The tags picked on the Review step, as one comma-separated line.
    patient_tags: (f.tags ?? []).join(", "),
    remarks: answers.remark,
    extra_answers: JSON.stringify(answers),
    be_seat: requester?.seat || "",
    be_name: requester?.name || "",
    abm_seat: requester?.abm?.seat || "",
    abm_name: requester?.abm?.name || "",
    rbm_seat: requester?.rbm?.seat || "",
    rbm_name: requester?.rbm?.name || "",
    department: requester?.department || "",
  };
  for (const k of Object.keys(doc)) if (doc[k] === "") delete doc[k];
  for (const row of doc.addresses) for (const k of Object.keys(row)) if (row[k] === "") delete row[k];
  return { doc, answers };
}

/* ------------------------------------------------------------------- styles */

const STYLE_CACHE = new Map();
/**
 * A design style string ("display:flex;gap:8px") as a React style object, so
 * the wizard can carry the design's inline styles over word for word. Cached:
 * the returned object is shared, so spread it before adding to it.
 */
export function sx(css) {
  let out = STYLE_CACHE.get(css);
  if (out) return out;
  out = {};
  for (const decl of css.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const value = decl.slice(i + 1).trim();
    if (!prop || !value) continue;
    const key = prop.startsWith("--")
      ? prop
      : prop
          .replace(/^-(webkit|moz)-/, (m, v) => v.charAt(0).toUpperCase() + v.slice(1) + "-")
          .replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    out[key] = value;
  }
  STYLE_CACHE.set(css, out);
  return out;
}
