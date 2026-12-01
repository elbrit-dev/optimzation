/* 1 Dec 2026 · WHY REJECT, PER ITEM — the reasons come from the item itself, in groups:

     From the AI           each AI check that failed on this item ("Pin 3.2 km from the clinic")
     A question is wrong   one per question, worded by its type ("Prescription photo · unclear or wrong photo");
                           picking one also says WHICH question (meta.question), so the rep knows what to look at
     General               the screen's general ones ("Duplicate"); `general` can differ per item
   Only these are offered — nothing is typed.

   An item can bring its own instead: item.rejectReasons = [{ key, label, reasons: [{ text, question }] }]. */

/* the default reason for a question, by its type */
const PHRASE = {
  photo: 'unclear or wrong photo',
  file: 'unclear or wrong file',
  map: 'pin not at the place',
  table: "figures don't match",
  yesno: "answer doesn't match the photo",
  number: 'number looks wrong',
  choice: 'wrong option',
  multi: 'wrong options',
  text: 'incomplete',
  date: 'wrong date',
};
export const questionReason = (q) => `${q.title || 'A question'} · ${q.rejectReason || PHRASE[q.type] || 'not right'}`;

export function reasonGroupsFor(item, general = []) {
  if (!item) return [];
  if (Array.isArray(item.rejectReasons)) return item.rejectReasons.filter((g) => g?.reasons?.length);
  const ai = (item.checks || []).filter((c) => c && !c.ok).map((c) => ({ text: c.text }));
  const qs = (item.questions || []).map((q, i) => ({ text: questionReason(q), question: q.id ?? `q${i + 1}`, n: i + 1 }));
  const gen = (general || []).map((t) => ({ text: t }));
  return [
    { key: 'ai', label: 'From the AI', reasons: ai },
    { key: 'question', label: 'A question is wrong', reasons: qs },
    { key: 'general', label: 'General', reasons: gen },
  ].filter((g) => g.reasons.length);
}
