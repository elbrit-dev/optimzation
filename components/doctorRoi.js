/**
 * doctorRoi — a doctor's ROI. One rule for the Doctor page's cards and popup
 * (doctorCardMetrics.js) and the doctor detail page (DoctorDetail/lib).
 *
 *   ROI   support / service: what the doctor gave back for every rupee given
 *         (the user, 17 Dec 2026 — the (support - service) / service "profit"
 *         rule and its 3x rounds were taken back the same day). 1x has only
 *         paid the service back.
 *   till date  all support over all service.
 *   latest     support from the latest service's month on, over every rupee of
 *              service from that service on (DoctorDetail/lib/analytics.js).
 *   need  The support still to come for the till-date ROI to reach the target.
 */

export const ROI_TARGET = 3;
/** Below this ROI is "Low ROI"; from here to the target, "Below target ROI". */
export const ROI_LOW = 1.5;

/** support / service, or null when nothing was given. */
export const roiOf = (support, service) => (service > 0 ? support / service : null);

/** Support still needed for `support / service` to reach the target. */
export const needOf = (support, service) => (service > 0 ? Math.max(0, ROI_TARGET * service - support) : 0);

/** "1.8x" or "—". A figure still short of the target never rounds up to it. */
export function roiText(v, digits = 1) {
  if (v == null || !Number.isFinite(v)) return "—";
  const step = 10 ** digits;
  const shown = v < ROI_TARGET ? Math.min(Math.round(v * step) / step, ROI_TARGET - 1 / step) : v;
  return `${shown < 0 ? "−" : ""}${Math.abs(shown).toFixed(digits)}x`;
}
