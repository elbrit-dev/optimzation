# SYSTEM CONSOLE -- PROD, 1 Dec 2026: BOTH FIXES IN ONE RUN.
# 1. Server Script "Settlement Closing API": a bill paid in full from a cash advance (Sanjay S P's SE-00216,
#    Rs 14,868, status Paid) shows as Closed, not "Approved . to close" (the page said Rs 21,725 / 20 employees).
# 2. The Final closing of the 33 October bills put back today (their 14:28 Journal Entries cancelled): one
#    "Settlement Reimbursement" Additional Salary per employee (19, Rs 6,857), payroll date 30 Nov -- exactly what
#    the Final closing button does, so nothing needs pressing on the page.
#    Only approved (Verified) October bills with no Additional Salary and no Journal Entry; an employee who left
#    before 30 Nov is skipped and named.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
OLD = '        elif se.journal_entry:\n            stage = "booked"\n        else:\n            stage = "approved"\n'
NEW = '        elif se.journal_entry:\n            stage = "booked"\n        elif se.status == "Paid":\n            stage = "closed"        # paid in full from a cash advance at the closing (1 Dec 2026)\n        else:\n            stage = "approved"\n'
FIRST = "2026-10-01"
LAST = "2026-10-31"
PAYROLL = "2026-11-30"
COMPONENT = "Settlement Reimbursement"
flt = frappe.utils.flt
me = frappe.session.user

# ---- 1. the stage fix
sc = frappe.get_doc("Server Script", "Settlement Closing API")
src = (sc.script or "").replace(chr(13) + chr(10), chr(10))
fix = ""
if src.count(NEW) == 1:
    print("1. Settlement Closing API already shows advance-paid bills as Closed")
elif src.count(OLD) == 1:
    fix = "go"
    print("1. " + W + "patch Settlement Closing API: a bill paid from an advance shows as Closed")
else:
    fix = "stop"
    print("1. STOPPED -- the Settlement Closing API is not the expected version")

# ---- 2. the 33 bills -> one Additional Salary per employee
bills = frappe.get_all("Settlement Expense", filters=[["bill_date", ">=", FIRST], ["bill_date", "<=", LAST], ["status", "=", "Verified"],
                                                     ["additional_salary", "is", "not set"], ["journal_entry", "is", "not set"], ["settlement", "is", "set"]],
                       fields=["name", "employee", "employee_name", "amount", "settlement"], order_by="employee_name asc, name asc", limit_page_length=0)
groups = {}
order = []
for b in bills:
    if frappe.db.get_value("Settlement Request", b.settlement, "status") != "Approved":
        continue
    if b.employee not in groups:
        groups[b.employee] = {"name": b.employee_name, "bills": [], "amount": 0, "request": b.settlement}
        order.append(b.employee)
    g = groups[b.employee]
    g["bills"].append(b.name)
    g["amount"] = flt(g["amount"] + b.amount, 2)
total = 0
for e in order:
    total = flt(total + groups[e]["amount"], 2)
print("2. " + str(len(order)) + " employees · " + str(len(bills)) + " bills · Rs " + str(total) + " -> Settlement Reimbursement, payroll " + PAYROLL)
if not frappe.db.exists("Salary Component", COMPONENT):
    fix = "stop"
    print("   STOPPED -- the salary component " + COMPONENT + " is missing")

if fix == "stop":
    print("STOPPED -- nothing changed.")
else:
    if fix == "go" and not DRY:
        frappe.get_doc({"doctype": "File", "file_name": "settlement-closing-api-before-paid-stage-" + STAMP + ".py", "content": sc.script,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
        sc.script = src.replace(OLD, NEW)
        sc.save(ignore_permissions=True)
    made = 0
    paid = 0
    for e in order:
        g = groups[e]
        emp = frappe.db.get_value("Employee", e, ["company", "relieving_date"], as_dict=True) or {}
        if emp.get("relieving_date") and str(emp.get("relieving_date")) < PAYROLL:
            print("   SKIP " + str(g["name"]) + " -- left " + str(emp.get("relieving_date")) + ", pay Rs " + str(g["amount"]) + " in the Full & Final")
            continue
        print("   " + W + str(g["name"]) + ": " + str(len(g["bills"])) + " bills · Rs " + str(g["amount"]))
        if DRY:
            continue
        ads = frappe.get_doc({"doctype": "Additional Salary", "employee": e, "company": emp.get("company") or "Elbrit Lifesciences Private Limited",
                              "salary_component": COMPONENT, "amount": g["amount"], "payroll_date": PAYROLL, "overwrite_salary_structure_amount": 0,
                              "ref_doctype": "Settlement Request", "ref_docname": g["request"]})
        ads.flags.ignore_permissions = True
        ads.insert()
        ads.submit()
        now = frappe.utils.now()
        for n in g["bills"]:
            frappe.db.set_value("Settlement Expense", n, {"additional_salary": ads.name, "closed_by": me, "closed_on": now})
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Additional Salary", "reference_name": ads.name,
                        "content": "Settlement closing, 2026-11 salary (bills dated 2026-10, put back after the 14:28 bookings): " + ", ".join(g["bills"])}).insert(ignore_permissions=True)
        made = made + 1
        paid = flt(paid + g["amount"], 2)
    if not DRY:
        print("done: " + str(made) + " Additional Salaries, Rs " + str(paid) + ". (saved only if Commit was ticked)")
print("dry run -- nothing changed." if DRY else "")
