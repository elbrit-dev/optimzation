/**
 * Server-only: a photo with a doctor's details (visiting card, name board,
 * prescription, anything) -> the Add doctor form's details.
 *
 * The same reader as the bills and survey files (lib/fileReader.js: Gemma 4 on
 * Cloudflare Workers AI), with the Add doctor form's own fields as its schema.
 * The AI only copies what is on the card; a detail not on it comes back null
 * and the form field is left for the rep to type. The photo is read once and
 * not kept.
 *
 * ⚠️ Never import from a component: it reads CLOUDFLARE_AI_TOKEN.
 */
import { fileReaderOn, readFile, toJpeg } from "./fileReader";
import { SPECS } from "../components/addDoctorForm";

export const cardReaderOn = fileReaderOn;

// ERP "Visiting Cards" source_type choices the reader may pick; anything else
// (or nothing) is saved as "Visiting card" (addDoctorForm buildDoctorRequest).
export const SOURCE_KINDS = ["Visiting card", "Address board", "Letterhead", "Prescription pad"];

const SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "The doctor's name as printed, with 'Dr' if printed. Not the clinic's name." },
    name_en: {
      type: "string",
      description:
        "The doctor's name written in English letters -- the ONE field that is not copied as printed. When the name is printed in an Indian script (Tamil, Malayalam, Hindi, Telugu, Kannada, Bengali …), write it out in English letters the way it is said (transliterate it: never translate its meaning), e.g. 'டாக்டர் ரா. முருகன்' -> 'Dr R Murugan', 'डॉ. अमित शर्मा' -> 'Dr Amit Sharma'. When the name is printed in English, copy it. null only when there is no doctor's name.",
    },
    degrees: { type: "string", description: "The doctor's degrees / qualifications as printed, e.g. 'MBBS, MD (OG)'." },
    spec: {
      type: "string",
      enum: SPECS.map(([code]) => code),
      description:
        "The doctor's speciality as ONE of these codes: " +
        SPECS.map(([code, label]) => `${code} = ${label}`).join("; ") +
        ". Pick from the speciality or degrees printed (e.g. MD (OG) or Obstetrician -> GYNAE, DM Cardiology -> CARDIO, MBBS only -> GP). null when none fits.",
    },
    mobile: { type: "string", description: "The doctor's Indian mobile number: 10 digits starting with 6-9, digits only, without +91 or 0. Prefer a mobile over a landline; null if only landlines are printed." },
    type: { type: "string", enum: ["Clinic", "Hospital"], description: "Hospital when the place is a hospital; Clinic for a clinic, nursing home or centre." },
    place: { type: "string", description: "The clinic's or hospital's name as printed." },
    address: { type: "string", description: "The clinic's or hospital's full address as printed, on one line, with the PIN code." },
    doctors: {
      type: "array",
      description:
        "EVERY doctor named on the photo, in the order printed, the first one too (a board or card often lists two or more doctors). One entry per doctor; each with that doctor's own name, degrees and speciality. Not staff who are not doctors (dietitian, educator, nurse).",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "This doctor's name as printed, with 'Dr' if printed." },
          name_en: { type: "string", description: "This doctor's name in English letters: copied when printed in English, written out (transliterated, never translated) when printed in an Indian script." },
          degrees: { type: "string", description: "This doctor's degrees as printed." },
          spec: { type: "string", enum: SPECS.map(([code]) => code), description: "This doctor's speciality as ONE of the codes listed for spec above, from this doctor's own speciality or degrees. null when none fits." },
        },
      },
    },
    kind: {
      type: "string",
      enum: SOURCE_KINDS,
      description: "What the photo shows: 'Visiting card' (a small printed card), 'Address board' (a name board or signboard outside or inside a clinic or hospital), 'Letterhead' (a printed letterhead or certificate), 'Prescription pad' (a prescription slip or pad). null when it is none of these or you are not sure.",
    },
  },
};

const FIELDS = ["name", "degrees", "spec", "mobile", "type", "place", "address"];
const SPEC_CODES = new Set(SPECS.map(([code]) => code));

/* A name with letters of an Indian (or any non-Latin) script in it. */
const NON_LATIN = /[^\u0000-\u024F\u1E00-\u1EFF\s\p{P}\p{N}\p{S}]/u;

/**
 * The doctor's name in English letters (the user, 17 Dec 2026): a card printed
 * in Tamil or Malayalam was refused as "a different doctor", and the Add doctor
 * form was filled with a name ERP's search can't find. When the printed name
 * has non-Latin letters, the reader's `name_en` (written out in English
 * letters) becomes the name; the printed one is kept as `printed`. The
 * name check (DoctorVisitingCard cardNameMatches + server name_matches) then
 * compares English with English.
 */
function englishName(fields) {
  const printed = String(fields?.name ?? "").replace(/\s+/g, " ").trim();
  const en = String(fields?.name_en ?? "").replace(/\s+/g, " ").trim();
  if (!printed || !NON_LATIN.test(printed)) return { name: printed, printed: null };
  if (!en || NON_LATIN.test(en) || !/[a-z]{2}/i.test(en)) return { name: printed, printed: null };
  return { name: en, printed };
}

/* The AI's answer -> only values the form can take. */
function clean(fields) {
  const out = {};
  for (const k of FIELDS) {
    let v = fields?.[k];
    if (v == null) continue;
    v = String(v).replace(/\s+/g, " ").trim();
    if (!v) continue;
    if (k === "mobile") {
      v = v.replace(/\D/g, "").replace(/^(91|0)(?=[6-9]\d{9}$)/, "");
      if (!/^[6-9]\d{9}$/.test(v)) continue;
    }
    if (k === "spec" && !SPEC_CODES.has(v)) continue;
    if (k === "type" && v !== "Clinic" && v !== "Hospital") continue;
    out[k] = v.slice(0, 300);
  }
  return out;
}

/*
 * Every doctor on the photo (the user, 17 Dec 2026: a board listed the rep's
 * doctor second, and the card was refused as the first doctor's). Each in
 * English letters, with their own degrees and speciality; the top-level name
 * (the first doctor) leads, so the list is never empty when a name was read.
 * -> [{ name, printed, degrees, spec }]
 */
function doctorList(raw, first) {
  const out = [];
  const seen = new Set();
  const add = (d) => {
    const { name, printed } = englishName(d);
    const key = name.toLowerCase().replace(/[^a-z]/g, "");
    if (!name || !key || seen.has(key)) return;
    seen.add(key);
    const c = clean({ degrees: d?.degrees, spec: d?.spec });
    out.push({ name: name.slice(0, 140), printed, degrees: c.degrees || "", spec: c.spec || "" });
  };
  add(first);
  for (const d of Array.isArray(raw) ? raw.slice(0, 12) : []) add(d);
  return out;
}

/**
 * Photo bytes -> { readable, reason, fields: { name?, degrees?, spec?, mobile?, type?, place?, address? }, printed, doctors, kind, ms }.
 * `doctors`: every doctor on the photo, first one first (doctorList).
 * fields.name is always in English letters when the reader could write it so;
 * `printed` is the name as printed when that was in another script, else null.
 * Throws when the AI failed.
 */
export async function readVisitingCard(bytes) {
  const jpeg = await toJpeg(bytes);
  const r = await readFile({
    schema: SCHEMA,
    label: "A photo with a doctor's details (a visiting card, a clinic name board, a prescription pad or letterhead, or anything else), to add the doctor to the company's list",
    jpegs: [jpeg],
  });
  const { name, printed } = englishName(r.fields);
  const fields = r.readable ? clean({ ...r.fields, name }) : {};
  const doctors = r.readable ? doctorList(r.fields?.doctors, r.fields) : [];
  // A card naming several doctors may leave the top-level name empty and list
  // them only in `doctors`: the first one then fills the form.
  if (!fields.name && doctors.length) {
    fields.name = doctors[0].name;
    if (!fields.degrees && doctors[0].degrees) fields.degrees = doctors[0].degrees;
    if (!fields.spec && doctors[0].spec) fields.spec = doctors[0].spec;
  }
  const kind = SOURCE_KINDS.includes(r.fields?.kind) ? r.fields.kind : null;
  const readable = r.readable && Object.keys(fields).length > 0;
  return {
    readable,
    reason: readable ? null : r.reason || "No doctor's details were found in the photo.",
    fields,
    printed: readable && fields.name ? printed || doctors[0]?.printed || null : null,
    doctors: readable ? doctors : [],
    kind,
    ms: r.ms,
  };
}
