/**
 * doctorRoi — a doctor's ROI, in rounds (the user, 17 Dec 2026). One rule for
 * the Doctor page's cards and popup (doctorCardMetrics.js) and the doctor
 * detail page (DoctorDetail/lib/console.js).
 *
 *   ROI   (support - service) / service: the profit for every rupee given.
 *         Below 0 is a loss, 0 has only paid the service back.
 *   round Starts in the month a service is given. Each month's support and
 *         any new service add up until ROI reaches the target; the round then
 *         closes, what is above the target is dropped, and the next round
 *         starts in the month of the next service. Support that comes in
 *         between two rounds is in neither.
 *   need  The support still to come for this round to reach the target.
 *
 * Worked month by month, because ERP has support once a month (dated its last
 * day) while a service has its own day.
 */

export const ROI_TARGET = 3;
/** Below this a running round is "Low ROI"; from here to the target, "Below target ROI". */
export const ROI_LOW = 1.5;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** (support - service) / service, or null when nothing was given. */
export const roiOf = (support, service) => (service > 0 ? (support - service) / service : null);

/**
 * The doctor's round now. `support` and `service`: [{ month: "YYYY-MM", amt }].
 *   state    "none" (no service ever) | "running" | "reached" (and no service since)
 *   roi      the running round's; once reached, what it reached (3.1x), kept
 *            until the next service; null when no service was ever given
 *   need     rupees of support to the target (0 unless running)
 *   support, service   the running round's totals
 *   start    the running round's first month; reachedIn: the last month a target was reached
 */
export function roiRound(support, service) {
  const months = new Map();
  const add = (rows, key) =>
    (rows ?? []).forEach((r) => {
      const m = String(r?.month ?? "");
      if (!/^\d{4}-\d{2}$/.test(m)) return;
      if (!months.has(m)) months.set(m, { support: 0, service: 0 });
      months.get(m)[key] += num(r.amt);
    });
  add(support, "support");
  add(service, "service");

  let sup = 0;
  let svc = 0;
  let start = null;
  let reachedIn = null;
  let reachedRoi = null;
  [...months.keys()].sort().forEach((m) => {
    const row = months.get(m);
    if (start == null) {
      if (!(row.service > 0)) return;
      start = m;
    }
    sup += row.support;
    svc += row.service;
    if (roiOf(sup, svc) >= ROI_TARGET) {
      reachedRoi = roiOf(sup, svc);
      reachedIn = m;
      start = null;
      sup = 0;
      svc = 0;
    }
  });

  if (start == null) return { state: reachedIn ? "reached" : "none", roi: reachedRoi, need: 0, support: 0, service: 0, start: null, reachedIn };
  return { state: "running", roi: roiOf(sup, svc), need: (ROI_TARGET + 1) * svc - sup, support: sup, service: svc, start, reachedIn };
}

/** "1.8x", "−0.2x", or "—". A round still short of the target never rounds up to it. */
export function roiText(v, digits = 1) {
  if (v == null || !Number.isFinite(v)) return "—";
  const step = 10 ** digits;
  const shown = v < ROI_TARGET ? Math.min(Math.round(v * step) / step, ROI_TARGET - 1 / step) : v;
  return `${shown < 0 ? "−" : ""}${Math.abs(shown).toFixed(digits)}x`;
}
