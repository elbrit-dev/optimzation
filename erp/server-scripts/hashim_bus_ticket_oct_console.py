# SYSTEM CONSOLE -- Hashim M H (E00182): the bus ticket he could not add, into his Oct claim (prod, 29 Nov 2026).
# Paste into ERP > System Console (type Python), logged in as Administrator.
#   1) DRY = True, "Commit" unticked: only prints what it would do.
#   2) DRY = False, TICK "Commit", Execute.        Safe to re-run.
#
# His 5-6 Oct Chennai trip (meeting) is in HR-EXP-2026-00315, already approved at the rail fare
# Thrissur -> Chennai Rs 1,020. He travelled by SBM Transport sleeper bus, AbhiBus booking
# AZ5495102178, Ernakulam -> Chennai, departs 4 Oct 18:45, arrives 5 Oct 07:15, Rs 3,673.95
# (help requests TASK-2026-01815 / 01833; the e-ticket PDF is on TASK-2026-01727, where he tried it
# as a settlement bill and it was rightly blocked: travel goes in TA/DA).
#
# What this does -- the same lines the planner writes for a ticket over the fare (erp-claim.js):
#   1. the 5 Oct TA line becomes "TA by ticket" Rs 3,674 (was the Rs 1,020 fare), the PDF as its bill
#   2. the PDF is attached to the claim too (Accounts opens it there)
#   3. the trip goes BACK TO HIS OFFICER: decisions cleared, claim "Waiting for Approval"
#      (Rs 3,520 -> Rs 6,174). He must NOT send the trip again from the planner.
#   4. the ticket is put in the duplicate register (Bill Fingerprint) by its booking number
#   5. a reply on his help requests 01833 / 01727 (marked Completed)
# The Zomato bill (5 Oct, Rs 464.10) is NOT added: see the note at the end.

DRY = True
W = "WOULD " if DRY else ""

CLAIM = "HR-EXP-2026-00315"
EMP = "E00182"
ROW = "025o87arev"                         # TA · Mon 5 Oct · Thrissur -> Chennai · rail fare Rs 1,020
PDF = "/private/files/Abhibus_E_Ticket.pdf"
TICKET = 3674                              # Rs 3,673.95 rounded, as the planner rounds a bill
FARE = 1020
TRIP = "2026-10-05..2026-10-06 · Chennai"
DESC = ("TA by ticket · SBM Transport (AbhiBus AZ5495102178) · Mon 5 Oct · bus Ernakulam -> Chennai, departs 4 Oct 18:45 · "
        "ticket Rs 3,674 over the fare Rs 1,020 (+Rs 2,654) · added by the office from help request TASK-2026-01833")
WHY = "E-ticket checked by hand by the office (help request TASK-2026-01833); the planner could not take it."
REPLY = ("Done by the office: your SBM bus ticket (Ernakulam -> Chennai, 4 Oct, Rs 3,674) is added to your 5-6 Oct Chennai trip "
         "in place of the Rs 1,020 fare. The trip is back with your officer for approval -- do not send it again from the planner.")

bad = []
c = frappe.db.get_value("Expense Claim", CLAIM, ["name", "employee", "docstatus", "workflow_state", "total_claimed_amount"], as_dict=True)
if not c or c.employee != EMP:
    bad.append(CLAIM + " is not " + EMP + "'s")
elif c.docstatus != 0:
    bad.append(CLAIM + " is already submitted -- tell Accounts instead")
r = frappe.db.get_value("Expense Claim Detail", ROW, ["name", "parent", "expense_type", "expense_date", "amount", "description", "custom_bill"], as_dict=True)
if not r or r.parent != CLAIM:
    bad.append("line " + ROW + " is not on " + CLAIM)
if not frappe.db.exists("File", {"file_url": PDF}):
    bad.append("the ticket PDF " + PDF + " is not in the ERP")

if bad:
    print("NOTHING DONE:")
    for x in bad:
        print("   " + x)
elif str(r.description or "").startswith("TA by ticket"):
    print("already done -- the 5 Oct line is the ticket (Rs " + str(r.amount) + "); claim " + str(c.workflow_state))
elif not (r.expense_type == "Travel" and str(r.expense_date) == "2026-10-05" and abs(frappe.utils.flt(r.amount) - FARE) < 1 and not r.custom_bill):
    print("NOTHING DONE: line " + ROW + " is not the Rs 1,020 fare of 5 Oct any more: " + str(r))
else:
    lines = frappe.get_all("Expense Claim Detail", filters={"parent": CLAIM, "parenttype": "Expense Claim"}, fields=["name", "amount", "custom_trip"], limit_page_length=0)
    total = 0
    for l in lines:
        total = total + (TICKET if l.name == ROW else frappe.utils.flt(l.amount))
    print(CLAIM + " (" + str(c.workflow_state) + "): 5 Oct TA Rs " + str(r.amount) + " -> " + W + "ticket Rs " + str(TICKET)
          + "; total Rs " + str(c.total_claimed_amount) + " -> Rs " + str(total) + "; back to the officer")
    if not DRY:
        now = frappe.utils.now()
        meta = json.dumps({"bill": {"total": 3673.95, "date": "2026-10-04", "vendor": "SBM Transport", "bill_no": "AZ5495102178",
                                        "title": "Bus ticket", "from": "Ernakulam", "to": "Chennai", "departs": "2026-10-04 18:45"},
                               "trip": {"slot": "travels", "trip": {"id": "2026-10-05_2026-10-06", "from": "2026-10-05", "to": "2026-10-06"}},
                               "verification": {"status": "Checked by the office", "checked_at": now, "by": frappe.session.user}})
        frappe.db.set_value("Expense Claim Detail", ROW, {
            "amount": TICKET, "description": DESC, "custom_bill": PDF, "custom_bill_amount": TICKET, "custom_bill_date": "2026-10-04",
            "custom_bill_vendor": "SBM Transport", "custom_bill_meta": meta, "custom_ai_reason": WHY,
            "custom_trip_note": "Ticket added by the office 29 Nov 2026 -- back for approval"}, update_modified=False)
        # the trip back to the officer: every line of it undecided, the claim waiting
        for l in lines:
            if l.custom_trip == TRIP:
                frappe.db.set_value("Expense Claim Detail", l.name, {"custom_trip_decision": "", "custom_trip_decided_by": None, "custom_trip_decided_on": None},
                                    update_modified=False)
        frappe.db.set_value("Expense Claim", CLAIM, {"total_claimed_amount": total, "workflow_state": "Waiting for Approval"})
        if not frappe.db.exists("File", {"file_url": PDF, "attached_to_doctype": "Expense Claim", "attached_to_name": CLAIM}):
            frappe.get_doc({"doctype": "File", "file_url": PDF, "file_name": "Abhibus_E_Ticket.pdf", "is_private": 1,
                            "attached_to_doctype": "Expense Claim", "attached_to_name": CLAIM}).insert(ignore_permissions=True)
        if frappe.db.exists("DocType", "Bill Fingerprint") and not frappe.db.exists("Bill Fingerprint", {"bill_no": "AZ5495102178", "status": "Used"}):
            frappe.get_doc({"doctype": "Bill Fingerprint", "employee": EMP, "kind": "Bill", "trip": "2026-10-05_2026-10-06", "status": "Used",
                            "bill_date": "2026-10-04", "amount": TICKET, "vendor": "SBM Transport", "bill_no": "AZ5495102178", "file_url": PDF,
                            "note": "Added by the office (TASK-2026-01833) to " + CLAIM}).insert(ignore_permissions=True)
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Expense Claim", "reference_name": CLAIM,
                        "content": "5 Oct TA: rail fare Rs 1,020 -> bus ticket Rs 3,674 (SBM Transport, AbhiBus AZ5495102178), added by the office "
                                   "from TASK-2026-01833. Sent back to the officer for approval."}).insert(ignore_permissions=True)
        for t in ["TASK-2026-01833", "TASK-2026-01727"]:
            if frappe.db.exists("Task", t):
                frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": t,
                                "content": REPLY}).insert(ignore_permissions=True)
                frappe.db.set_value("Task", t, "status", "Completed")
        print("   done: line, attachment, register, back to the officer, replies on TASK-2026-01833 / 01727")

print("")
print("NOT ADDED -- the Zomato bill (5 Oct, Rs 464.10): 5 Oct already pays DA Rs 1,250 (50 % of Rs 2,500), and a")
print("day's stay + food bills are paid only when they come to MORE than that -- Rs 464 changes nothing. (Food bills")
print("are also for RBM and above in the planner; Hashim is an ABM.)")
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
