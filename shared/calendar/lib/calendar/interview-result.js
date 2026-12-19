/* A final interview's questions, notes and result, filled in by the interviewer
   on the interview's planner event (16 Dec 2026).
   ERP side: Server Script "Interview Result API" (method interview_result,
   erp/server-scripts/interview_result_api.py), called with the interviewer's
   own token. It decides who may see or answer, saves the answers on the Final
   Interview Schedule and sets the Job Applicant's status; the applicant's own
   scripts then move the Onboarding Process card. */
import { AUTH_CONFIG } from "@calendar/components/auth/calendar-users";

/** Questions by job (the applicant's Designation). Other jobs get only the notes and the buttons. */
export const INTERVIEW_QUESTIONS = {
  "business executive": ["Monthly Business Value", "Doctor Visit monthly count"],
};

export const questionsFor = (role) => INTERVIEW_QUESTIONS[String(role || "").trim().toLowerCase()] ?? [];

/** The Final Interview Schedule this event belongs to, or "" for any other event. */
export function interviewScheduleOf(event) {
  const doctype = event?.reference_doctype?.name ?? event?.reference_doctype;
  return doctype === "Final Interview Schedule" ? String(event.reference_docname || "") : "";
}

const erpOrigin = () => {
  try {
    return new URL(AUTH_CONFIG.erpUrl).origin;
  } catch {
    return "";
  }
};
const tokenHeader = (t) => (/^(token|bearer)\s/i.test(String(t || "")) ? t : `token ${t}`);

/**
 * action: "get" | "save" (answers and notes only) | "decide" (also `result`:
 * "Selected" | "On Hold" | "Rejected"; Selected also ctc_from, ctc_to and joining_date). Replies { allowed, applicant, role,
 * answers: [{ q, rating, ok, comment }], notes, result, applicant_status, locked,
 * rating_max, selection_details, selection: { ctc_from, ctc_to, joining_date } }. `rating` is 1 to rating_max, 0 for none; `ok` is the tick / wrong
 * answer from before ratings (17 Dec 2026). No rating_max: this ERP's script
 * doesn't save ratings yet.
 */
export async function callInterviewResult(params) {
  let res;
  try {
    res = await fetch(`${erpOrigin()}/api/method/interview_result`, {
      method: "POST",
      headers: {
        Authorization: tokenHeader(AUTH_CONFIG.authToken),
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams(params),
    });
  } catch {
    throw new Error("Couldn't reach the ERP. Check the connection and try again.");
  }
  const json = await res.json().catch(() => ({}));
  if (res.ok) return json.message || {};
  let msg = null;
  try {
    msg = JSON.parse(JSON.parse(json._server_messages)[0]).message; // the script's own words (frappe.throw)
  } catch {
    /* none */
  }
  throw new Error(msg ? String(msg).replace(/<[^>]*>/g, "") : `This could not be saved (HTTP ${res.status}).`);
}
