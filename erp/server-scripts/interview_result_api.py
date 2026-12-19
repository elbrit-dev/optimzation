# Server Script: Interview Result API
#   Script Type: API    API Method: interview_result    Allow Guest: off
#
# WHAT IT DOES
#   The questions, notes and Selected / On Hold / Rejected buttons on a final interview's planner event in
#   app.elbrit.org (shared/calendar .../event-details/InterviewResult.jsx). The app calls this with the user's own
#   token; `schedule` is the Final Interview Schedule the event belongs to.
#     action get     what is saved so far, and whether this user may answer
#     action save    saves the answers and notes only
#     action decide  also sets the result: the Job Applicant's Status becomes Selected, On Hold or Rejected. The
#                    Job Applicant's own scripts then move the Onboarding Process card (and, for Selected, make the
#                    draft Job Offer). The answers go on the applicant's timeline for HR.
#
# WHO MAY USE IT
#   The interview's own interviewer, and HR (HR Manager, HR User, System Manager). Everyone else gets allowed: false.
#   Only a Confirmed interview can be answered. Once the applicant is Selected, Accepted, Rejected or Withdrawn the
#   answers are locked and only HR changes the status, on the Job Applicant. On Hold can still be changed here.
#
# NEEDS two fields on the Final Interview Schedule DocType:
#   custom_interview_result   Select    (blank) / Selected / On Hold / Rejected
#   custom_interview_answers  Long Text (the answers as JSON)
#
# NOTES (this ERP's server scripts): no functions, no import, no .format().
# 16-Dec-2026: first version.
# 17-Dec-2026: each question has a rating, 1 to 5, in place of tick / wrong. "ok" is kept for interviews already
#              answered with ticks. The reply's rating_max tells the app that ratings are saved here.
# 19-Dec-2026: Selected also needs the CTC range (ctc_from, ctc_to, per year) and the joining date (joining_date,
#              YYYY-MM-DD, not in the past). They are saved with the answers ("selection"), go on the applicant's
#              timeline, and the joining date fills the draft Job Offer's Date of Joining (if it is still blank),
#              which the board's offer letter popup shows. The reply's selection_details tells the app to ask them.

args = frappe.form_dict
action = str(args.get("action") or "get")
name = str(args.get("schedule") or "")
RESULTS = ("Selected", "On Hold", "Rejected")
CLOSED = ("Selected", "Accepted", "Rejected", "Withdrawn")
RATING_MAX = 5

user = frappe.session.user
fis = frappe.db.get_value("Final Interview Schedule", name,
                          ["name", "status", "job_applicant", "applicant_name", "interviewer", "interviewer_user", "interviewer_name",
                           "custom_interview_result", "custom_interview_answers"], as_dict=True) if name else None

allowed = False
if fis and user != "Guest":
    is_interviewer = user == (fis.interviewer_user or "") or (
        bool(fis.interviewer) and user == (frappe.db.get_value("Employee", fis.interviewer, "user_id") or ""))
    roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
    allowed = is_interviewer or "HR Manager" in roles or "HR User" in roles or "System Manager" in roles

if not allowed or fis.status != "Confirmed":
    if action != "get":
        frappe.throw("You can't record a result for this interview.")
    frappe.response["message"] = {"allowed": False}
else:
    applicant = frappe.get_doc("Job Applicant", fis.job_applicant)
    saved = json.loads(fis.custom_interview_answers or "{}")
    result = fis.custom_interview_result or ""

    if action in ("save", "decide"):
        if applicant.status in CLOSED:
            frappe.throw("This application is already " + applicant.status + ". Please ask HR if it should change.")
        if action == "decide" and args.get("result") not in RESULTS:
            frappe.throw("Please choose Selected, On-hold or Rejected.")

        selection = None
        if action == "decide" and args.get("result") == "Selected":
            ctc_from = frappe.utils.flt(args.get("ctc_from"))
            ctc_to = frappe.utils.flt(args.get("ctc_to"))
            joining = str(args.get("joining_date") or "").strip()
            if ctc_from <= 0 or ctc_to <= 0 or not joining:
                frappe.throw("Please enter the CTC range and the joining date.")
            if ctc_to < ctc_from:
                frappe.throw("The CTC range's upper amount must not be below the lower one.")
            joining = str(frappe.utils.getdate(joining))
            if joining < frappe.utils.nowdate():
                frappe.throw("The joining date can't be in the past.")
            selection = {"ctc_from": ctc_from, "ctc_to": ctc_to, "joining_date": joining}

        rows = []
        for a in (json.loads(args.get("answers") or "[]") or [])[:30]:
            ok = a.get("ok")
            rating = frappe.utils.cint(a.get("rating"))
            rows.append({"q": str(a.get("q") or "")[:200], "rating": rating if 1 <= rating <= RATING_MAX else 0,
                         "ok": ok if ok in (True, False) else None,
                         "comment": str(a.get("comment") or "")[:1000]})
        saved = {"answers": rows, "notes": str(args.get("notes") or "")[:3000], "by": user, "on": frappe.utils.now()}
        if selection:
            saved["selection"] = selection
        values = {"custom_interview_answers": json.dumps(saved)}
        if action == "decide":
            result = args.get("result")
            values["custom_interview_result"] = result
        # set_value, not save: a save would run the schedule's own email and planner scripts again
        frappe.db.set_value("Final Interview Schedule", fis.name, values)

        if action == "decide":
            text = "<b>Final interview: " + result + "</b> (" + frappe.utils.escape_html(frappe.db.get_value("User", user, "full_name") or user) + ")"
            for r in rows:
                stars = "&#9733;" * r["rating"] + "&#9734;" * (RATING_MAX - r["rating"]) + " " + str(r["rating"]) + "/" + str(RATING_MAX)
                mark = stars if r["rating"] else "&#10004;" if r["ok"] is True else ("&#10008;" if r["ok"] is False else "-")
                text = text + "<br>" + mark + " " + frappe.utils.escape_html(r["q"]) \
                    + (": " + frappe.utils.escape_html(r["comment"]) if r["comment"] else "")
            if saved["notes"]:
                text = text + "<br>Notes: " + frappe.utils.escape_html(saved["notes"]).replace("\n", "<br>")
            if selection:
                text = text + "<br>CTC range: " + frappe.utils.fmt_money(selection["ctc_from"], 0, "INR") + " to " \
                    + frappe.utils.fmt_money(selection["ctc_to"], 0, "INR") + " per year" \
                    + "<br>Joining date: " + frappe.utils.formatdate(selection["joining_date"], "dd-MM-yyyy")
            if applicant.status != result:
                applicant.status = result
                applicant.flags.ignore_mandatory = True
                applicant.save(ignore_permissions=True)
            applicant.add_comment("Comment", text)

            # The draft Job Offer (made by the applicant's own script on Selected) gets the joining date
            if selection:
                offer = frappe.db.get_value("Job Offer", {"job_applicant": applicant.name, "docstatus": 0},
                                            ["name", "custom_date_of_joining"], as_dict=True)
                if offer and not offer.custom_date_of_joining:
                    frappe.db.set_value("Job Offer", offer.name, "custom_date_of_joining", selection["joining_date"])

    frappe.response["message"] = {
        "allowed": True,
        "applicant": fis.applicant_name or fis.job_applicant,
        "role": applicant.designation or "",
        "answers": saved.get("answers") or [],
        "notes": saved.get("notes") or "",
        "result": result,
        "applicant_status": applicant.status,
        "locked": applicant.status in CLOSED,
        "rating_max": RATING_MAX,
        "selection_details": True,
        "selection": saved.get("selection") or {},
    }
