# SYSTEM CONSOLE -- Santosh Kumar Yadav (E00403): hotel bill counted without its advance (prod, 29 Nov 2026).
# Paste into ERP > System Console (type Python), logged in as Administrator.
#   1) DRY = True, "Commit" unticked: only prints what it would do.
#   2) DRY = False, TICK "Commit", Execute.        Safe to re-run.
#
# Samrat Ashoka Lodge, bill no 2627/SAL/BB1197 (help request TASK-2026-01776): check-in 5 Oct 06:22,
# check-out 7 Oct 22:44, 3 days, room 2,570.40 + SGST 64.26 + CGST 64.26 = TOTAL Rs 2,698.92.
# Rs 1,000 was paid as an ADVANCE on 5 Oct (CR00003970) and Rs 1,699 at check-out ("Net amount").
# The bill reader took the net amount (Rs 1,699) as the total and 7 Oct as the check-in.
#
# HR-EXP-2026-00532 (Oct, approved by sanjay.kumar@), trip 5-8 Oct: the stay + food bills are pooled for
# the trip, kept between half (Rs 3,750) and all (Rs 7,500) of its outstation DA:
#   now   stay 1,699 + food 1,445 = 3,144 -> topped up 606 to 3,750
#   fixed stay 2,699 + food 1,445 = 4,144 -> no top-up                 => the trip +Rs 394
# What this does:
#   1. the Stay line: Rs 2,699, 5-7 Oct, the read corrected (total 2,698.92, check-in 5 Oct, check-out 7 Oct)
#   2. the DA top-up line: Rs 0 (the bills are over half the DA now)
#   3. the duplicate register row BF-00936: Rs 2,699, dated 5 Oct
#   4. the trip BACK TO HIS OFFICER: its lines undecided, the claim "Waiting for Approval"
#      (the other trips keep their approval). He must not send the trip again from the planner.
#   5. a reply on TASK-2026-01776 (marked Completed) and a comment on the claim

DRY = True
W = "WOULD " if DRY else ""

CLAIM = "HR-EXP-2026-00532"
EMP = "E00403"
STAY = "fco51k279n"        # Stay · SAMRAT ASHOKA LODGE · Wed 7 Oct · Rs 1,699
TOPUP = "fcore5hjq7"       # DA top-up · Mon 5 Oct · Rs 606
TRIP = "2026-10-05..2026-10-08"
NEW = 2699
FP = "BF-00936"
TASK = "TASK-2026-01776"
STAY_DESC = ("Stay · SAMRAT ASHOKA LODGE · 5-7 Oct (3 days) · bill Rs 2,698.92 = Rs 1,000 advance (5 Oct, CR00003970) + Rs 1,699 at check-out "
             "· corrected by the office from TASK-2026-01776 (read as Rs 1,699)")
TOPUP_DESC = "DA top-up · Mon 5 Oct · none: the trip's stay + food bills Rs 4,144 are over half its DA (Rs 3,750) -- corrected 29 Nov 2026"
REPLY = ("Done by the office: your Samrat Ashoka Lodge bill is now counted at Rs 2,699 (Rs 1,000 advance + Rs 1,699 at check-out), "
         "5-7 Oct. Your 5-8 Oct trip goes up by Rs 394 and is back with your officer for approval -- do not send it again from the planner.")

bad = []
c = frappe.db.get_value("Expense Claim", CLAIM, ["name", "employee", "docstatus", "workflow_state", "total_claimed_amount"], as_dict=True)
if not c or c.employee != EMP:
    bad.append(CLAIM + " is not " + EMP + "'s")
elif c.docstatus != 0:
    bad.append(CLAIM + " is already submitted -- tell Accounts instead")
s = frappe.db.get_value("Expense Claim Detail", STAY, ["name", "parent", "expense_type", "amount", "custom_bill_meta"], as_dict=True)
t = frappe.db.get_value("Expense Claim Detail", TOPUP, ["name", "parent", "expense_type", "amount", "description"], as_dict=True)
if not s or s.parent != CLAIM or s.expense_type != "Stay":
    bad.append("line " + STAY + " is not the Samrat Ashoka stay on " + CLAIM)
if not t or t.parent != CLAIM or not str(t.description or "").startswith("DA top-up"):
    bad.append("line " + TOPUP + " is not the trip's DA top-up on " + CLAIM)

if bad:
    print("NOTHING DONE:")
    for x in bad:
        print("   " + x)
elif abs(frappe.utils.flt(s.amount) - NEW) < 1:
    print("already done -- the stay line is Rs " + str(s.amount) + "; claim " + str(c.workflow_state))
elif abs(frappe.utils.flt(s.amount) - 1699) > 1 or abs(frappe.utils.flt(t.amount) - 606) > 1:
    print("NOTHING DONE: the lines changed since 29 Nov (stay Rs " + str(s.amount) + ", top-up Rs " + str(t.amount) + ") -- check by hand")
else:
    lines = frappe.get_all("Expense Claim Detail", filters={"parent": CLAIM, "parenttype": "Expense Claim"}, fields=["name", "amount", "custom_trip"], limit_page_length=0)
    total = 0
    for l in lines:
        total = total + (NEW if l.name == STAY else (0 if l.name == TOPUP else frappe.utils.flt(l.amount)))
    print(CLAIM + " (" + str(c.workflow_state) + "): stay Rs 1,699 -> " + W + "Rs " + str(NEW) + ", top-up Rs 606 -> Rs 0; total Rs "
          + str(c.total_claimed_amount) + " -> Rs " + str(total) + "; the 5-8 Oct trip back to the officer")
    if not DRY:
        now = frappe.utils.now()
        meta = {}
        try:
            meta = json.loads(s.custom_bill_meta or "{}")
        except Exception:
            meta = {}
        b = meta.get("bill") or {}
        b["total"] = 2698.92
        b["check_in"] = "2026-10-05"
        b["check_out"] = "2026-10-07"
        b["advance"] = 1000
        b["net_paid_at_checkout"] = 1699
        meta["bill"] = b
        tr = meta.get("trip") or {}
        tr["nights"] = ["2026-10-05", "2026-10-06"]
        tr["billed"] = NEW
        tr["counted"] = NEW
        meta["trip"] = tr
        meta["verification"] = {"status": "Corrected by the office", "checked_at": now, "by": frappe.session.user,
                                "why": ["read the net amount (Rs 1,699) -- the bill's total is Rs 2,698.92 with a Rs 1,000 advance"]}
        frappe.db.set_value("Expense Claim Detail", STAY, {
            "amount": NEW, "expense_date": "2026-10-05", "description": STAY_DESC, "custom_bill_amount": NEW, "custom_bill_date": "2026-10-05",
            "custom_bill_meta": json.dumps(meta), "custom_ai_reason": "Corrected by the office (TASK-2026-01776): total Rs 2,698.92 incl. Rs 1,000 advance.",
            "custom_trip_note": "Stay corrected by the office 29 Nov 2026 -- back for approval"}, update_modified=False)
        frappe.db.set_value("Expense Claim Detail", TOPUP, {"amount": 0, "description": TOPUP_DESC}, update_modified=False)
        for l in lines:
            if str(l.custom_trip or "").startswith(TRIP):
                frappe.db.set_value("Expense Claim Detail", l.name, {"custom_trip_decision": "", "custom_trip_decided_by": None, "custom_trip_decided_on": None},
                                    update_modified=False)
        frappe.db.set_value("Expense Claim", CLAIM, {"total_claimed_amount": total, "workflow_state": "Waiting for Approval"})
        if frappe.db.exists("Bill Fingerprint", FP):
            frappe.db.set_value("Bill Fingerprint", FP, {"amount": NEW, "bill_date": "2026-10-05",
                                                        "note": "Corrected 29 Nov 2026: total Rs 2,698.92 (Rs 1,000 advance + Rs 1,699), stay 5-7 Oct"}, update_modified=False)
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Expense Claim", "reference_name": CLAIM,
                        "content": "Samrat Ashoka Lodge stay (5-7 Oct): Rs 1,699 -> Rs 2,699 (the Rs 1,000 advance was left out by the bill reader); "
                                   "DA top-up Rs 606 -> Rs 0. The 5-8 Oct trip +Rs 394, sent back to the officer (" + TASK + ")."}).insert(ignore_permissions=True)
        if frappe.db.exists("Task", TASK):
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": TASK,
                            "content": REPLY}).insert(ignore_permissions=True)
            frappe.db.set_value("Task", TASK, "status", "Completed")
        print("   done: stay line, top-up, register, back to the officer, reply on " + TASK)

print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
