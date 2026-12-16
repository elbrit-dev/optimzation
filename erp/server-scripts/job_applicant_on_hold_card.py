# Server Script: Job Applicant - On Hold: Move Card
#   Script Type: DocType Event    Reference DocType: Job Applicant    Event: After Save
#
# WHAT IT DOES
#   When an applicant's Status becomes On Hold (the On-hold button in the planner, or HR in ERP), moves their card
#   on the Onboarding Process board to the On Hold column. Selected and Rejected are moved by "Job Applicant
#   Rejected to Onboarding Kanban". An applicant without a card gets none, and a card that has gone past the
#   interview (offer letter and later) is not pulled back.
#
# 16-Dec-2026: first version.

ONBOARDING_PROJECT = "PROJ-2026-2027-0003"

if doc.status == "On Hold" and doc.has_value_changed("status"):
    card = frappe.db.get_value("Task", {"custom_job_applicant": doc.name, "project": ONBOARDING_PROJECT},
                               ["name", "status"], as_dict=True)
    if card and card.status in ("Documents Required", "Documents Captured", "Final Interview"):
        frappe.db.set_value("Task", card.name, {"status": "On Hold",
                                                "subject": (doc.applicant_name or doc.name) + " - On Hold"})
