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
    kind: {
      type: "string",
      enum: SOURCE_KINDS,
      description: "What the photo shows: 'Visiting card' (a small printed card), 'Address board' (a name board or signboard outside or inside a clinic or hospital), 'Letterhead' (a printed letterhead or certificate), 'Prescription pad' (a prescription slip or pad). null when it is none of these or you are not sure.",
    },
  },
};

const FIELDS = ["name", "degrees", "spec", "mobile", "type", "place", "address"];
const SPEC_CODES = new Set(SPECS.map(([code]) => code));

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

/** Photo bytes -> { readable, reason, fields: { name?, degrees?, spec?, mobile?, type?, place?, address? }, kind, ms }. Throws when the AI failed. */
export async function readVisitingCard(bytes) {
  const jpeg = await toJpeg(bytes);
  const r = await readFile({
    schema: SCHEMA,
    label: "A photo with a doctor's details (a visiting card, a clinic name board, a prescription pad or letterhead, or anything else), to add the doctor to the company's list",
    jpegs: [jpeg],
  });
  const fields = r.readable ? clean(r.fields) : {};
  const kind = SOURCE_KINDS.includes(r.fields?.kind) ? r.fields.kind : null;
  const readable = r.readable && Object.keys(fields).length > 0;
  return {
    readable,
    reason: readable ? null : r.reason || "No doctor's details were found in the photo.",
    fields,
    kind,
    ms: r.ms,
  };
}
