/**
 * doctorNameMatch -- is the name on a card (board, letterhead, Rx pad) this
 * ERP doctor's? Used by the visiting-card check (components/DoctorVisitingCard
 * checkCard); the very same rule runs again on the server
 * (erp/server-scripts/doctor_card_save.py name_matches). Change both together
 * and run lib/doctorNameMatch.cases.json against both.
 *
 * The rule (the user, 17 Dec 2026; tuned on the 249 cards saved by then and
 * the first day's help requests):
 *
 *   1. Words: lower case; Dr / Mr / Mrs / Prof dropped; 1-2 letters are
 *      initials ("S.", "G.C."), 3+ letters a name word.
 *   2. Indian spellings fold to one form before comparing: th->t dh->d bh->b
 *      kh->k gh->g sh->s ph->f x/tch->ks w->v z->j; b->p g->k d->t (Tamil
 *      writes them alike); ee/ii/ie->i oo/ou->u au/ov->o ya->a (not first); a final y->i;
 *      zh->l (Tamil ழ); double letters single. Gautham = Gowtham, Lakxmi = Lakshmi, Deepa =
 *      Dheeba, Meenakshi = Meenatchi, Prasath = Prasad, Mathan = Madhan.
 *   3. EVERY name word of the ERP name must be on the card (one shared word
 *      like "Ravi" or "Kumar" is not enough). A word is on the card when a
 *      card word (or two card words read as one, or two ERP words read as
 *      one: Senthil Kumar = Senthilkumar) is
 *        - the same after folding;
 *        - one letter away (Levenshtein 1, words of 5+ letters): a letter
 *          missing (Samuvel = Samuel, Yuvaraj = Uvaraj) or a VOWEL changed
 *          (Kalyani = Kalyane); a consonant changed is another name (Ramesh
 *          is not Rajesh, Meganathan is not Jeganathan) except inside a
 *          name of 9+ letters (Hanchilal = Hanchinal);
 *        - two letters MISSING in a long word (9+ letters, same start):
 *          Thiyarajan = Thiyagarajan, but Gokulakrishnan is not
 *          Gopalakrishnan (two letters changed);
 *        - the full form of the ERP short name, 6+ letters, at most 5 more
 *          letters (Baskar - Baskaran, Rajesh - Rajeshkumar);
 *        - a shortened pair (Manikumaran = Mani(kanda) + Kumaran);
 *        - the card's FIRST initial, for one ERP word, when another matched
 *          in full (Achutkumar Pattar = A. M. Pattar).
 *   4. An ERP name with no word of 3+ letters ("Dr A K") must have exactly
 *      those letters on the card.
 * Initials are not compared otherwise: ERP's are often wrong (Vishwas K on a
 * card printed Vishwas L).
 */

const TITLES = new Set(["dr", "drs", "mr", "mrs", "ms", "miss", "prof", "doctor", "smt"]);

/** "Dr. G.C. Hiremath" -> { words: ["hiremath"], initials: ["g", "c"] } (in order) */
export function nameParts(s) {
  const tokens = String(s || "").toLowerCase().split(/[^a-z]+/).filter((t) => t && !TITLES.has(t));
  const words = [];
  const initials = [];
  for (const t of tokens) {
    if (t.length >= 3) words.push(t);
    else initials.push(...t.split(""));
  }
  return { words, initials };
}

/** One spelling for the ways an Indian name is written in English letters. */
export function foldName(w) {
  let s = String(w || "").toLowerCase().replace(/[^a-z]/g, "");
  s = s.replace(/x/g, "ks").replace(/tch/g, "ks").replace(/ph/g, "f").replace(/w/g, "v").replace(/zh/g, "l").replace(/z/g, "j").replace(/q/g, "k").replace(/ck/g, "k");
  s = s.replace(/th/g, "t").replace(/dh/g, "d").replace(/bh/g, "b").replace(/kh/g, "k").replace(/gh/g, "g").replace(/jh/g, "j").replace(/sh/g, "s");
  s = s.replace(/b/g, "p").replace(/g/g, "k").replace(/d/g, "t");
  s = s.replace(/ee|ii|ie/g, "i").replace(/oo|ou/g, "u").replace(/au|ov/g, "o").replace(/(?<=.)ya/g, "a").replace(/y$/, "i");
  return s.replace(/(.)\1+/g, "$1");
}

/** Levenshtein edit distance. */
export function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/* Same length, one letter different, and that letter a vowel on both sides
   (Kalyani - Kalyane, Hiremath - Heremat); a consonant changed is another
   name (Ramesh - Rajesh, Rajkumar - Ramkumar, Meganathan - Jeganathan),
   except inside a long name (Hanchilal - Hanchinal). */
function vowelSwap(fa, fb, n) {
  for (let i = 0; i < fa.length; i += 1) {
    if (fa[i] === fb[i]) continue;
    if ("aeiou".includes(fa[i]) && "aeiou".includes(fb[i])) return true;
    // A long name (9+ letters) may have one consonant mistyped, not the first.
    return n >= 9 && i > 0;
  }
  return false;
}

/* The ERP word `a` and the card word `b` (as written) the same name? `joined`:
   one side is two words read as one -- no 2-letter slips then. */
function sameWord(a, b, joined = false) {
  const fa = foldName(a);
  const fb = foldName(b);
  if (!fa || !fb) return false;
  if (fa === fb) return true;
  const n = Math.min(a.length, b.length);
  const d = editDistance(fa, fb);
  if (d === 1 && n >= 5 && (fa.length !== fb.length ? fa[0] === fb[0] || fa.slice(1) === fb || fb.slice(1) === fa : vowelSwap(fa, fb, n))) return true;
  if (d === 2 && !joined && n >= 9 && Math.abs(fa.length - fb.length) === 2 && fa.slice(0, 3) === fb.slice(0, 3)) return true;
  // The ERP short name of the card's full one (Baskar - Baskaran).
  return a.length >= 6 && fb.startsWith(fa) && fb.length - fa.length <= 5;
}

/** Is `cardName` (read off a card) the ERP doctor `doctorName`? */
export function doctorNameMatches(doctorName, cardName) {
  const mine = nameParts(doctorName);
  const theirs = nameParts(cardName);
  if (!mine.words.length) {
    const a = mine.initials.join("");
    return Boolean(a) && a === theirs.initials.join("") + theirs.words.join("");
  }
  const B = theirs.words;
  if (!B.length) return false;
  const A = mine.words;
  const full = A.map(() => false);
  for (let k = 0; k < A.length; k += 1) {
    const a = A[k];
    if (B.some((b) => sameWord(a, b))) full[k] = true;
    for (let i = 0; i + 1 < B.length; i += 1) {
      if (sameWord(a, B[i] + B[i + 1], true)) full[k] = true;
      // A shortened pair: Manikumaran = Mani(kanda) + Kumaran.
      const fa = foldName(a);
      const tail = foldName(B[i + 1]);
      if (B[i].length >= 4 && B[i + 1].length >= 5 && fa.length > tail.length && fa.startsWith(foldName(B[i]).slice(0, 4)) && fa.endsWith(tail)) full[k] = true;
    }
    // Two ERP words written as one on the card: Senthil Kumar = Senthilkumar.
    if (k + 1 < A.length && B.some((b) => sameWord(a + A[k + 1], b, true))) {
      full[k] = true;
      full[k + 1] = true;
    }
  }
  const missing = A.filter((a, k) => !full[k]);
  if (missing.length === 0) return true;
  // One ERP word given only as the card's first initial (A. M. Pattar).
  return missing.length === 1 && missing.length < A.length && theirs.initials[0] === missing[0][0];
}
