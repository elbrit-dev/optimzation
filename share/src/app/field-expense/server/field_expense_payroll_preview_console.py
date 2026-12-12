# SYSTEM CONSOLE -- PROD, 1 Dec 2026: TA/DA PAYROLL PREVIEW (READ ONLY -- changes nothing, leave Commit unticked).
# For one month, per employee: what Finalise will put in their ONE Additional Salary
# ("Field Expenses Reimbursement") -- the approved field claims with every adjustment (officer + final
# check), Advance lines left out, exactly as the Finalise code adds them up. Also what is still with the
# approver / sent back, and what was finalised already.
# Paste into ERP > System Console (type Python), as Administrator, Execute. Copy the whole output.

MONTH = "2026-10"
PREFIX = "Field TA/DA · "

claims = frappe.get_all("Expense Claim", filters={"remark": PREFIX + MONTH, "docstatus": 0},
                        fields=["name", "employee", "employee_name", "workflow_state", "custom_additional_salary"],
                        order_by="employee_name asc", limit_page_length=0)
names = []
for c in claims:
    names.append(c.name)
pay = {}
claimed = {}
if names:
    for l in frappe.get_all("Expense Claim Detail", filters={"parent": ["in", names], "parenttype": "Expense Claim"},
                            fields=["parent", "expense_type", "amount", "custom_adjusted", "custom_adjusted_amount"], limit_page_length=0):
        if l.expense_type == "Advance":
            continue
        amt = frappe.utils.flt(l.custom_adjusted_amount) if l.custom_adjusted else frappe.utils.flt(l.amount)
        pay[l.parent] = frappe.utils.flt(pay.get(l.parent, 0) + amt, 2)
        claimed[l.parent] = frappe.utils.flt(claimed.get(l.parent, 0) + frappe.utils.flt(l.amount), 2)

emps = {}
order = []
for c in claims:
    e = emps.get(c.employee)
    if not e:
        e = {"name": c.employee_name or c.employee, "n": 0, "claimed": 0, "pay": 0, "claims": [], "wait_n": 0, "wait": 0, "done": 0, "ads": []}
        emps[c.employee] = e
        order.append(c.employee)
    p = pay.get(c.name, 0)
    if c.workflow_state == "Approved" and not c.custom_additional_salary:
        e["n"] = e["n"] + 1
        e["claimed"] = frappe.utils.flt(e["claimed"] + claimed.get(c.name, 0), 2)
        e["pay"] = frappe.utils.flt(e["pay"] + p, 2)
        e["claims"].append(c.name)
    elif c.workflow_state == "Verified" or c.custom_additional_salary:
        e["done"] = frappe.utils.flt(e["done"] + p, 2)
        if c.custom_additional_salary and c.custom_additional_salary not in e["ads"]:
            e["ads"].append(c.custom_additional_salary)
    else:
        e["wait_n"] = e["wait_n"] + 1
        e["wait"] = frappe.utils.flt(e["wait"] + p, 2)

print("CSV-START")
print("Employee,Employee name,Designation,HQ,Department,Approved claims,Claimed (approved),Adjustments,TO PAY at Finalise,Not yet approved (claims),Not yet approved (amount),Already finalised,Already in Additional Salary,Claim numbers")
total = 0
people = 0
for k in order:
    e = emps[k]
    info = frappe.db.get_value("Employee", k, ["designation", "department", "custom_role_profile"], as_dict=True) or {}
    hq = ""
    if info.get("custom_role_profile"):
        hq = str(frappe.db.get_value("Role Profile", info.get("custom_role_profile"), "custom_territory") or "")
    if hq[:3].upper() == "HQ-":
        hq = hq[3:]
    cells = [k, e["name"], info.get("designation") or "", hq, str(info.get("department") or "").replace(" - ELPL", ""),
             str(e["n"]), str(e["claimed"]), str(frappe.utils.flt(e["pay"] - e["claimed"], 2)), str(e["pay"]),
             str(e["wait_n"]), str(e["wait"]), str(e["done"]), " ".join(e["ads"]), " ".join(e["claims"])]
    out = []
    for x in cells:
        out.append('"' + str(x).replace('"', '""') + '"')
    print(",".join(out))
    total = frappe.utils.flt(total + e["pay"], 2)
    if e["pay"] > 0:
        people = people + 1
print("CSV-END")
print("Finalise " + MONTH + ": " + str(people) + " Additional Salaries, Rs " + str(total))
