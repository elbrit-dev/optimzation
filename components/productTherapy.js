/**
 * productTherapy — the therapy area a product is sold in (AntiDiabetes,
 * Cardiac, Antihypertensive, Ortho, Gynae…) and its composition as one tag
 * per molecule.
 *
 * Since 14 Dec 2026 the area is a real Item field (custom_therapy_area); on
 * 15 Dec MIS's sheet renamed/split the areas to the names in RULES below
 * (Diabetes→AntiDiabetes, Gyno→Gynae, Nutrition→Nutraceutical, Cardiac split
 * into Cardiac + Antihypertensive). The rules below only fill an EMPTY field.
 *
 * ERP keeps no therapy-area field on Item. The area is read from what ERP
 * does keep, in this order:
 *   1. Therapeutic Class (custom_therapeutic_class, free text);
 *   2. the composition's molecules (14 products have no class);
 *   3. the first specialist in Target Doctors (kly_target_doc) who is not a
 *      general physician / internal medicine.
 * A brand takes the area most of its products have. Anything left is "Others".
 * Changing an area means changing RULES here (one place for list, popup and
 * product page).
 */

/* Order matters: Gynae before AntiDiabetes (PCOS insulin sensitisers),
   Antihypertensive before Cardiac, Cardiac before Ortho ("calcium channel" vs
   "calcium"), Nutraceutical last (catch-all for supplements). */
const RULES = [
  ["Gynae", /progest|luteal|pregnan|ovar|pcos|preconception|female fertility|vaginal|dydrogesterone|gyn|obstet/i],
  ["AntiDiabetes", /antidiabet|dpp-?4|sglt|sulfonylurea|biguanide|glucosidase|gliptin|metformin|glimepiride|gliclazide|voglibose|gliflozin|diabetolog/i],
  ["Antihypertensive", /antihypert|sartan|\barb\b|angiotensin receptor|thiazide|chlorthalidone|cilnidipine|nebivolol|metoprolol/i],
  ["Cardiac", /statin|lipid|beta.?block|calcium channel|\bccb\b|\barb\b|angiotensin|\barni\b|diuretic|antihypert|anticoag|antiplatelet|p2y12|nitrate|antiangin|heart|cardio|venotonic|vascular|nicorandil|torsemide|sartan|olol\b|dipine/i],
  ["Ortho", /nsaid|joint|bone|osteo|calcitriol|proteolytic|anti-?edema|muscle relax|orthop|rheumat/i],
  ["Neuro", /neuroprot|nootropic|anticonvuls|gabapentin|pregabalin|antidepress|ssri|vertigo|neuropath|nerve|neurolog|psychiat/i],
  ["Gastro", /proton pump|\bppi\b|probiotic|synbiotic|\bgut\b|gastro|prazole/i],
  ["Nutraceutical", /vitamin|supplement|antioxidant|hematinic|immun|zinc|magnesium|amino acid|calcium/i],
];

export const OTHERS = "Others";
/** Every area, in the order the filter lists them when counts tie. */
export const THERAPIES = [...RULES.map(([name]) => name), OTHERS];

/* The field's names before MIS's 15 Dec sheet, still read as the new ones. */
const OLD_NAMES = { Diabetes: "AntiDiabetes", Gyno: "Gynae", Nutrition: "Nutraceutical" };
/** The ERP field's value as one of THERAPIES, or null (empty / unknown). */
export function areaName(v) {
  const s = String(v ?? "").trim();
  const n = OLD_NAMES[s] ?? s;
  return THERAPIES.includes(n) ? n : null;
}

const GENERAL = /general physician|internal medicine|^physicians?$/i;
const ruleFor = (text) => (text ? RULES.find(([, re]) => re.test(text))?.[0] ?? null : null);

/** One product's area: { cls, comp, targets } are its ERP texts. */
export function therapyOf({ cls, comp, targets } = {}) {
  const byClass = ruleFor(String(cls ?? ""));
  if (byClass) return byClass;
  const byComp = ruleFor(String(comp ?? ""));
  if (byComp) return byComp;
  const first = String(targets ?? "")
    .split(/[\r\n•]+/)
    .map((s) => s.trim())
    .find((s) => s && !GENERAL.test(s));
  return ruleFor(first) ?? OTHERS;
}

/** A brand's area: the one most of its products have (ties: RULES order). */
export function brandTherapy(areas) {
  const n = new Map();
  for (const a of areas) if (a && a !== OTHERS) n.set(a, (n.get(a) ?? 0) + 1);
  if (!n.size) return OTHERS;
  return [...n.entries()].sort((a, b) => b[1] - a[1] || THERAPIES.indexOf(a[0]) - THERAPIES.indexOf(b[0]))[0][0];
}

/* Lines that are label text, not a molecule. */
const NOT_MOLECULE = /^(\(|brand name|each\b|eq\.? to|colou?rs?\b|dosage|appropriate overages|to compensate|alu alu|moq\b|excipients?|q\.?s\.?$|titanium dioxide|(?:red|yellow|black) oxide)/i;
const PHARMACOPOEIA = /\s+(?:I\.?P\.?|U\.?S\.?P\.?|B\.?P\.?|L\.?P\.?)(?=\s|$)/g;

/**
 * The composition as tags, one per molecule: "Glimepiride 2 mg",
 * "Metformin 500 mg". ERP writes it many ways ("a + b", "• a\n• b",
 * "a ; b", label claims with dotted leaders); a line naming the brand itself
 * ("Droxit 20 SR") is dropped.
 */
export function compTags(raw, brand = "") {
  const b = String(brand ?? "").trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const piece of String(raw ?? "").split(/[\r\n•·;+]+/)) {
    let s = piece
      .replace(/[.…]{2,}/g, " ")
      .replace(/\s+/g, " ")
      .replace(PHARMACOPOEIA, "")
      .replace(/^[\s:,-]+|[\s:,.-]+$/g, "")
      .trim();
    if (!s || NOT_MOLECULE.test(s) || /contains\s*:?$/i.test(s)) continue;
    if (b && s.toLowerCase().startsWith(b)) continue;
    s = s.replace(/\s*\((?:eq|equivalent)\b[^)]*\)/gi, "").replace(/([a-z])(\d+(?:\.\d+)?\s?(?:mg|mcg|g|iu)\b)/gi, "$1 $2").replace(/(\d)\s?(mg|mcg|g|iu|ml)\b/gi, (_, d, u) => `${d} ${u.toLowerCase() === "iu" ? "IU" : u.toLowerCase()}`);
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}
