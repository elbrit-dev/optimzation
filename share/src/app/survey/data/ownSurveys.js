/* YOUR OWN SURVEYS ON THE TEAM VIEW (16 Dec 2026, user: "I don't need mine, that should lead to team only, but a BE can open
 * the surveys from there too") — the surveys sent to the signed-in person, in survey_team's own answer shape, so the one
 * screen (/survey/team) shows them as it shows a rep's page. Only the live ones.
 *
 *   what was sent      survey_my_list: the answers sent, a prescription each (as survey_team counts them: Submitted only)
 *                      with the line written on it (rx_lines, 16 Dec 2026), as their managers read it
 *   not sent yet       the photos on this phone (rxLoad), without the ones Survey Center refused: those are leaving it */

import { RX_Q, rxCounts, rxLoad, rxRefused } from "./rx";
import { surveysFromMyList } from "./shape";

const parse = (v) => {
  if (v && typeof v === "object") return v;
  try {
    return JSON.parse(v || "null");
  } catch {
    return null;
  }
};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const filesIn = (answers) => Object.values(answers || {}).flatMap((v) => (Array.isArray(v) ? v.filter((f) => f && typeof f === "object" && f.url) : []));
const given = (v) => !(v == null || v === "" || (typeof v === "object" && !Object.keys(v).length));

/* id: the person's employee (survey_team's me); taken: the surveys their team has too → [{ sv, team }] */
export function ownSurveys(list, id, taken = new Set()) {
  const me = list?.me || {};
  const who = id || me.user || "me";
  const name = me.full_name || "You";
  return surveysFromMyList(list)
    .filter((s) => s.kind !== "announcement" && (!s.due_date || String(s.due_date).slice(0, 10) >= today()))
    .map((s) => {
      const rx = parse(s.rx);
      const sent = s.rows.filter((r) => r.state === "done");
      const rows = rx
        ? sent
            .map((r) => [
              r.subject?.name || "",
              r.subject?.label || r.subject?.name || "",
              r.subject?.code || "",
              r.response,
              r.submitted_on || "",
              (Array.isArray(r.answers?.[RX_Q]) ? r.answers[RX_Q] : []).filter((f) => f?.url).map((f) => [Number(f.rx?.found) ? 1 : 0, f.rx?.qty ?? f.rx?.qty_ai ?? null, f.rx?.date || "", f.url, ...(r.rx_lines?.[f.url] || ["", ""])]),
            ])
            .filter((r) => r[5].length)
        : s.rows
            .filter((r) => r.response)
            .map((r) => [r.response, r.subject?.label || s.title, r.subject?.code || "", r.state === "done" ? "Submitted" : "Pending", r.submitted_on || "", Object.values(r.answers || {}).filter(given).length, filesIn(r.answers).length, r.subject?.doctype || ""]);
      const c = rx ? rxCounts(rxLoad(me.user, s.campaign).filter((it) => !rxRefused(it)), []) : null;
      const both = taken.has(s.campaign);
      return {
        sv: {
          campaign: both ? `${s.campaign}|you` : s.campaign,
          of: s.campaign,
          self: true,
          /* answers an approver sent back to them */
          back: s.rows.filter((r) => r.returned).length,
          title: both ? `${s.title} · you` : s.title,
          due_date: s.due_date || "",
          status: "Active",
          rx: rx ? { product: rx.product || "", label: rx.label || rx.product || "", min: Number(rx.min) || 0 } : null,
          reps: 1,
          mine: 1,
        },
        team: {
          me: { id: who, name },
          people: [{ id: who, name, designation: me.designation || "", tier: /business executive/i.test(me.designation || "") ? "BE" : "", hq: "", reports_to: null, rep: 1 }],
          rows: { [who]: rows },
          waiting: c?.photos ? { [who]: { photos: c.photos, last: "" } } : {},
        },
      };
    });
}
