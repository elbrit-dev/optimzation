/**
 * doctorRow — how ONE ERP Lead row becomes the values a doctor card shows.
 *
 * Shared by DoctorCard, its preview popup and DoctorList. The card works a
 * row out once and hands the result to the popup, and both draw from the same
 * rules here, so a doctor can never read one way on its card and another in
 * the popup.
 *
 * Pure functions and plain values only: no React, no ERP reads.
 *
 * ROLE SCOPING is not done here. Which visits, support, POB and service rows a
 * reader may see is decided where the history is read (DoctorDetail/lib/
 * loadDoctor.js -> scopeRawRows), so nothing these helpers return can widen it.
 */

/* ------------------------------------------------------------------ rows */

/** Unwrap edge/connection/array wrappers down to the ONE row inside. */
export function normalizeRow(data) {
  if (data == null) return null;
  if (Array.isArray(data)) return normalizeRow(data[0]);
  if (typeof data !== "object") return null;
  if (data.node && typeof data.node === "object") return normalizeRow(data.node);
  if (Array.isArray(data.edges)) return normalizeRow(data.edges[0]);
  if (Array.isArray(data.nodes)) return normalizeRow(data.nodes[0]);
  return data;
}

/**
 * Read a field whether the row is flattened ("territory__name") or nested
 * ({ territory: { name } }), tolerating a scalar Link value at the parent.
 */
export function readField(row, key) {
  if (!row || !key) return undefined;
  if (row[key] != null) return row[key];
  const parts = String(key).includes("__") ? String(key).split("__") : String(key).split(".");
  let cursor = row;
  for (const part of parts) {
    if (cursor == null) return undefined;
    if (typeof cursor !== "object") return cursor;
    cursor = cursor[part];
  }
  return cursor;
}

/** First non-empty value among the configured field and its known aliases. */
export function pick(row, field, aliases) {
  const keys = [field, ...(aliases ?? [])].filter(Boolean);
  for (const key of keys) {
    const value = readField(row, key);
    if (value == null) continue;
    // A Link field can arrive as the linked document ({ name, territory_name })
    // instead of a scalar — take its label rather than stringifying the object.
    const text =
      typeof value === "object"
        ? (value.name ?? value.territory_name ?? value.label ?? value.value ?? "")
        : value;
    const trimmed = String(text).trim();
    if (trimmed) return trimmed;
  }
  return "";
}

/* ---------------------------------------------------------------- labels */

export const SALUTATIONS = new Set(["dr", "dr.", "mr", "mr.", "mrs", "mrs.", "ms", "ms.", "miss", "prof", "prof."]);

// A salutation at the front of a name. It only counts when something other
// than a letter or digit follows it (a dot, a space, a bracket), so a name
// that merely STARTS with those letters ("Dravid", "Mrinal") is left whole,
// and "Dr.Shanmugam" (no space) is still recognised.
const LEADING_SALUTATION = /^(?:dr|prof|mrs|mr|ms|miss)(?=[^\p{L}\p{N}])/iu;
// Anything in front of the first letter or digit: stray dots, spaces,
// brackets and dashes ERP has left in ("Dr Dr .Ajay", "(Mrs) Rani").
const LEADING_PUNCTUATION = /^[^\p{L}\p{N}]+/u;

/**
 * A name with everything in front of the real name taken off: salutations
 * and stray punctuation, in any order and however many times ERP repeats
 * them. "Dr Dr .Ajay Kumar" -> "Ajay Kumar", "Dr.Shanmugam" -> "Shanmugam",
 * "Dr (Mrs) Rani" -> "Rani".
 */
function stripLead(name) {
  let s = String(name ?? "").trim();
  for (;;) {
    const next = s.replace(LEADING_PUNCTUATION, "").replace(LEADING_SALUTATION, "");
    if (next === s) return s.trim();
    s = next;
  }
}

// A dot between two letters ends an initial: "A.RAMESH" is "A. RAMESH",
// "R.K.KUMAR" is "R. K. KUMAR".
const JOINED_INITIAL = /(\p{L})\.(?=\p{L})/gu;

/** The words of a name, salutations in front set aside and initials apart. */
function nameWords(name) {
  return stripLead(name).replace(JOINED_INITIAL, "$1. ").split(/\s+/);
}

/**
 * "Dr Meenakshi R" -> "MR", "Dr Shanmugam" -> "S", "Dr Dr .Ajay" -> "A",
 * "A.RAMESH" -> "AR": salutations and punctuation never count, only the
 * letters of the name.
 */
export function initialsOf(name) {
  const words = nameWords(name)
    .map((w) => w.replace(LEADING_PUNCTUATION, ""))
    .filter((w) => w && !SALUTATIONS.has(w.toLowerCase()));
  if (words.length === 0) return "?";
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}

/** "Elbrit Trichy - ELPL" -> "Elbrit Trichy" (drop the trailing company abbr). */
export function stripCompanySuffix(text) {
  return String(text ?? "")
    .trim()
    .replace(/\s+-\s+[A-Za-z]{2,8}$/, "")
    .trim();
}

/**
 * "TRICHY" -> "Trichy", "navi-mumbai" -> "Navi-Mumbai": lower-cased, then a
 * capital after every space or hyphen. The design's own rule for City and HQ.
 */
export function titleCase(text) {
  return String(text ?? "")
    .trim()
    .toLowerCase()
    .replace(/(^|[\s-])\S/g, (m) => m.toUpperCase());
}

// Punctuation ERP names pick up around a word: stuck to its front (".Ajay",
// "-Kumar") or trailing it ("Kumar,"). An opening bracket is kept, so a
// "(Retd)" after the name survives; a full stop is handled on its own below.
const WORD_LEAD = /^[.,;:!?·•*_~`'"\-–—/\\|]+/u;
const WORD_TAIL = /[,;:!?·•*_~`'"\-–—/\\|]+$/u;

/**
 * The name as the card and the popup show it -- the design's rule:
 *   "DR. SHANMUGAM K" -> "Dr Shanmugam K"
 *   "SHANMUGAM K"     -> "Shanmugam K"     ("Dr" is never ADDED)
 *   "Dr .Ajay Kumar"  -> "Dr Ajay Kumar"   (stray punctuation dropped)
 *   "A.RAMESH"        -> "A. Ramesh"       (an initial stuck to the name)
 * Any leading salutation is dropped, "Dr" is put back only when ERP's name
 * had it, a dot between two letters gets a space after it ("R.K.KUMAR" ->
 * "R. K. Kumar"), and whole-word capitals of three letters or more are
 * softened, so initials ("RK", "K. S.") keep their capitals.
 *
 * Stray punctuation goes too: whatever stands in front of the real name
 * ("Dr Dr .Ajay"), words that are nothing but punctuation ("Ajay . Kumar"),
 * dots and dashes stuck to the front of a word, commas trailing one, and a
 * full stop after a whole word ("Vandhana. M", "Kumar.") -- but not one after
 * an initial ("Kumar R."). Display only: the raw name still travels to onDoctorClick,
 * and ERP is never written to.
 */
export function displayName(name) {
  const raw = String(name ?? "").trim();
  if (!raw) return "";
  // "Dr" only counts when something other than a letter follows it, so a
  // name that merely STARTS with those letters ("Dravid") is left whole, and
  // "Dr.Shanmugam" (no space, common in ERP) is still recognised.
  const hasDr = /^[^\p{L}\p{N}]*dr(?=[^\p{L}\p{N}])/iu.test(raw);
  const words = nameWords(raw)
    .map((w) => w.replace(WORD_LEAD, "").replace(WORD_TAIL, ""))
    .filter((w) => /[\p{L}\p{N}]/u.test(w))
    // A full stop after a whole word ("Vandhana. M", "Kumar.") is stray; one
    // after an initial ("R.", "R.K.") is not.
    .map((w) => (/^\p{L}{2,}\.$/u.test(w) ? w.slice(0, -1) : w));
  const core = words
    .map((w) => (/^[A-Z]{3,}$/.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w))
    .join(" ");
  // A "name" that is nothing but punctuation is shown as ERP has it.
  if (!core) return raw;
  return hasDr ? `Dr ${core}` : core;
}

/** "HQ-Trichy" -> "Trichy": wherever it is shown, it is already labelled HQ. */
export function stripHqPrefix(text) {
  return String(text ?? "").trim().replace(/^HQ[\s-]+/i, "").trim();
}

/**
 * The A–Z bar's filing rule (the design's azName): a doctor files under the
 * first letter of the name once any salutation is set aside, so "Dr. Anand"
 * is under A. Stray punctuation ERP has left in front is skipped too, however
 * it is mixed with the salutations: "Dr Dr .Ajay" and "Dr .Dr Ajay" are both
 * under A. The same rule as the avatar initials (stripLead).
 */
export function azName(name) {
  return stripLead(name);
}

/** The letter a name files under, A to Z, or "#" for anything else. */
export function azLetter(name) {
  const first = azName(name).charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : "#";
}

/**
 * A speciality as the card's pill, the popup's pill and the Doctor List's
 * chips all write it: in capitals, whatever case ERP stored it in.
 *   "Diabeto" -> "DIABETO", "cp" -> "CP", "Gynae" -> "GYNAE"
 * Display only: filters and colours still use ERP's own value.
 */
export function specialityLabel(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

// Inter is loaded for the Plasmic pages in pages/_document.jsx, but a code
// component otherwise inherits the app's Roboto, so the doctor views name it
// themselves. An object, because the popup renders in a portal outside the card.
export const DOCTOR_FONT = { fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" };

/*
 * The loading placeholders' shimmer: a light band sweeping over grey bars,
 * used by DoctorList's placeholder cards and the popup's placeholder history.
 * One copy, so the two always shimmer alike. Each renders it as
 *   <style href={SKELETON_CSS_HREF} precedence="default">{SKELETON_CSS}</style>
 * and React keeps a single copy in <head> whichever mounts first.
 *
 * The grey is deliberately a step darker than a border grey: the paler
 * #e6e9f0 it used to be read as plain white on a bright phone screen.
 * With "reduce motion" switched on the bars stay plain grey and still.
 */
export const SKELETON_CSS_HREF = "elbrit-doctor-skeleton";
export const SKELETON_CSS = `
@keyframes drShimmer{from{background-position:100% 50%}to{background-position:0 50%}}
.dr-sk{display:block;background:linear-gradient(90deg,#dde1ea 25%,#eff1f6 37%,#dde1ea 63%);background-size:400% 100%;animation:drShimmer 1.4s ease infinite}
@media (prefers-reduced-motion:reduce){.dr-sk{animation:none;background:#dde1ea}}
`;

/* ----------------------------------------------------------------- tones */

/**
 * Speciality colours. ONE speciality, ONE colour, everywhere it is shown: the
 * card's avatar and pill, and the popup's header, avatar and pill. (The Doctor
 * List's speciality chips stay plain white, as the design has them.)
 *
 * Three colours each, as plain values rather than class names, because the
 * avatar is a GRADIENT from the avatar tint to the pill background and the
 * popup's header fades from the pill background -- neither of which a
 * Tailwind class can say. Applied through inline styles.
 *   avatar -- the avatar's tint
 *   chip   -- the pill's light background (and the popup header's)
 *   text   -- the pill's text and dot, and the avatar's initials
 *
 * GYNAE, ORTHO, GP, CP and SURGEON are the design's own (main.dc.html, MTONE),
 * unchanged. The other ERP specialities follow the same recipe, each in a
 * colour of its own, kept apart from the design's five and from the app's
 * violet as far as eighteen soft colours allow. Related specialities sit next
 * to each other (GASTRO / Gastro Surgeon, NEPHRO / URO / ANDRO, PHYSICIAN /
 * Chest Phy). Every new text colour is at least 5:1 on its pill (WCAG asks
 * 4.5:1) and on white, so the popup's white pill passes too.
 *
 * Names match whatever their capitals or spacing: "Diabeto", "DIABETO" and
 * " diabeto" are one speciality. RHEUMATO and Rheumatology are the same
 * speciality and share a colour. A speciality not listed here, or none at all,
 * is a neutral grey, so it never looks like one it is not.
 */
const SPECIALITY_COLOURS = {
  // The design's five.
  gynae: ["#e9d5ff", "#f3e8ff", "#7e22ce"], // violet
  ortho: ["#fde9a8", "#fef3c6", "#a34400"], // orange
  gp: ["#bae6fd", "#e0f2fe", "#0369a1"], // blue
  cp: ["#d0fae5", "#ecfdf5", "#007a55"], // green
  surgeon: ["#d5dcec", "#e8ecf5", "#1e2a5a"], // grey-navy
  // The rest of ERP's specialities.
  cardio: ["#ffd9d4", "#ffeeec", "#c2181d"], // red
  rheumato: ["#ffd6e4", "#feedf3", "#b8196f"], // raspberry pink
  rheumatology: ["#ffd6e4", "#feedf3", "#b8196f"], // = RHEUMATO
  ent: ["#ffd3fa", "#ffecfc", "#a32b9e"], // orchid
  endo: ["#fcd4d6", "#ffe9ea", "#7f1e30"], // maroon
  neuro: ["#edd7f4", "#f6eafa", "#642b74"], // plum
  gastro: ["#e7e7ad", "#f4f5d9", "#6b6902"], // olive
  "gastro surgeon": ["#f7d9c3", "#fcece0", "#6c3803"], // brown
  physician: ["#ceefbd", "#e8f8e0", "#3a7400"], // leaf green
  "chest phy": ["#cbe9d1", "#e4f4e7", "#02572a"], // forest green
  nephro: ["#b8efe0", "#ddf8f0", "#006756"], // teal
  uro: ["#a6f3f7", "#d8fafc", "#057176"], // aqua
  andro: ["#bee8f1", "#def4f9", "#05515d"], // petrol
  diabeto: ["#d5e4fe", "#edf3fe", "#1e5cd8"], // royal blue
};
const NO_SPECIALITY = ["#e5e7eb", "#f3f4f6", "#4a5565"]; // grey

const TONES = new Map(
  Object.entries(SPECIALITY_COLOURS).map(([name, [avatar, chip, text]]) => [name, { hex: { avatar, chip, text } }]),
);
const NO_TONE = { hex: { avatar: NO_SPECIALITY[0], chip: NO_SPECIALITY[1], text: NO_SPECIALITY[2] } };

/** A speciality's colours, as { hex: { avatar, chip, text } }. */
export function toneOf(speciality) {
  const key = String(speciality ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return TONES.get(key) ?? NO_TONE;
}

/* -------------------------------------------------- departments & HQ rows */

/**
 * The doctor's department labels. Not drawn on the card or in the popup (the
 * design has no division chips); they ride in the `tags` of onDoctorClick's
 * payload, as they always have. Accepts the ERP child table
 * (custom_role_profile[{ department__name, role_profile_list__name, hq__name }]),
 * a plain array of strings, or a comma-separated string. Rows whose label is
 * null are dropped.
 */
export function readTags(row, tagsField, tagLabelField) {
  const raw = readField(row, tagsField);
  if (raw == null) return [];
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [raw];
  const seen = new Set();
  const out = [];
  list.forEach((entry) => {
    if (entry == null) return;
    const text =
      typeof entry === "object"
        ? pick(entry, tagLabelField, [
            "department__name",
            "department",
            "role_profile_list__name",
            "role_profile_list",
            "label",
            "name",
          ])
        : String(entry);
    const label = stripCompanySuffix(text);
    if (!label || seen.has(label)) return;
    seen.add(label);
    out.push(label);
  });
  return out;
}

/**
 * The (department, HQ) pairs behind those labels.
 *
 * Same `custom_role_profile` child table `readTags` reads for the labels, but
 * kept as rows: each one is a real pairing (Aura & Proxima Kerala AT
 * HQ-Kottayam). The card uses them for one thing: the HQ of a doctor whose own
 * `territory` field is empty (see deriveDoctor).
 */
export function readRoleRows(row, tagsField) {
  const raw = readField(row, tagsField);
  if (!Array.isArray(raw)) return [];

  const seen = new Set();
  const out = [];
  raw.forEach((entry) => {
    if (!entry || typeof entry !== "object") return;
    const department = stripCompanySuffix(
      pick(entry, "department__name", ["department", "department_name"])
    );
    const hq = pick(entry, "hq__name", ["hq", "territory__name", "territory"]);
    if (!department && !hq) return;
    const key = `${hq}|${department}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ department, hq: hq || null });
  });
  return out;
}

/**
 * The seats (Role Profiles) holding this doctor, from the same child table:
 * the Team plan card finds the doctor's BE among them.
 */
export function readSeats(row, tagsField) {
  const raw = readField(row, tagsField);
  if (!Array.isArray(raw)) return [];
  const out = [];
  raw.forEach((entry) => {
    if (!entry || typeof entry !== "object") return;
    const seat = pick(entry, "role_profile_list__name", ["role_profile_list"]);
    if (seat && !out.includes(seat)) out.push(seat);
  });
  return out;
}

/* ------------------------------------------------------------- one doctor */

const CODE_ALIASES = ["name", "custom_doctor_code", "value", "code"];
const NAME_ALIASES = ["lead_name", "first_name", "doctor_name", "title", "label", "name"];
const SPECIALITY_ALIASES = [
  "custom_specialty__name",
  "custom_speciality",
  "custom_specialty",
  "fsl_speciality__name",
  "speciality",
];
const HQ_ALIASES = ["territory", "territory__name", "custom_hq__name", "hq"];
// The doctor's MAIN category (GY, SC, P30, OR, SM 25 ...): the one pill the
// design shows on the card and in the popup. The same field the Excel download
// writes as "Category". Not the C1 / C2 / C3 focus fields.
const CATEGORY_FIELD = "custom_category__name";
const CATEGORY_ALIASES = ["custom_category"];
// The doctor's degree (MBBS, MS.ORTHO ...): a field on the Lead itself, not
// ERP's standard qualification_status ("Unqualified"), which is unrelated.
const QUALIFICATION_FIELD = "custom_qualification__name";
const QUALIFICATION_ALIASES = ["custom_qualification"];

/** The Studio field props, with the defaults DoctorCard registers. */
export const DEFAULT_FIELDS = {
  nameField: "lead_name",
  codeField: "name",
  specialityField: "custom_specialty__name",
  hqField: "territory",
  cityField: "city",
  tagsField: "custom_role_profile",
  tagLabelField: "department__name",
};

/**
 * Everything a card or the popup shows for ONE doctor, from ONE row.
 *
 * EVERY field is optional. Each one falls back through the usual aliases, so
 * both the nested (`territory { name }`) and flattened (`territory__name`)
 * GraphQL shapes work, and anything null comes back as "" / [] rather than as
 * an empty line on screen.
 */
export function deriveDoctor(data, fields = DEFAULT_FIELDS) {
  const f = { ...DEFAULT_FIELDS, ...fields };
  const doctor = normalizeRow(data);

  const code = pick(doctor, f.codeField, CODE_ALIASES);
  // lead_name is the display name, but it can be null — fall back to the first
  // name, then to the code, so a row never renders as a nameless card.
  const rawName = pick(doctor, f.nameField, NAME_ALIASES);
  const name = rawName || code;
  const speciality = pick(doctor, f.specialityField, SPECIALITY_ALIASES);
  const city = pick(doctor, f.cityField, ["city"]);
  const tags = readTags(doctor, f.tagsField, f.tagLabelField);
  const roleRows = readRoleRows(doctor, f.tagsField);
  // `territory` is null on thousands of Leads whose COVERAGE rows still name the
  // HQ — the import wrote the child table and skipped the parent field. So the
  // HQ falls back to the first HQ the doctor is actually worked from rather
  // than going blank on data ERP already has.
  const hq = pick(doctor, f.hqField, HQ_ALIASES) || (roleRows.find((r) => r.hq)?.hq ?? "");

  // "" when the doctor has none, so no empty pill is drawn.
  const category = pick(doctor, CATEGORY_FIELD, CATEGORY_ALIASES);
  // The degree as ERP stores it ("MS.ORTHO"); "" for none or a bare "-".
  const degree = String(pick(doctor, QUALIFICATION_FIELD, QUALIFICATION_ALIASES) ?? "").trim();
  const qualification = /^[-–—]+$/.test(degree) ? "" : degree;

  return {
    row: data,
    doctor,
    code,
    rawName,
    name,
    speciality,
    hq,
    city,
    tags,
    roleRows,
    seats: readSeats(doctor, f.tagsField),
    category,
    qualification,
    tone: toneOf(speciality),
    initials: initialsOf(name),
    shownName: rawName ? displayName(rawName) : code || "Unnamed doctor",
  };
}

/** What onDoctorClick receives -- unchanged in shape from before the redesign. */
export function payloadOf(d) {
  return {
    doctor: d.doctor,
    row: d.doctor,
    name: d.name,
    code: d.code,
    speciality: d.speciality,
    hq: d.hq,
    city: d.city,
    tags: d.tags,
  };
}

/* ------------------------------------------------------------- clipboard */

/**
 * Copy text; resolves true when it landed. Older in-app webviews have no
 * async clipboard, and the deprecated path is the only one they offer.
 */
export async function copyText(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  } catch {
    // Clipboard blocked (no permission / insecure origin).
    return false;
  }
}
