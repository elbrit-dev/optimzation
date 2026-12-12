# Server Script "Field Expense Claims API" -- type API, method field_expense_claims
# (12 Nov 2026). The final check of the planner's monthly field TA/DA claims,
# on the field-expenses dashboard, after the reporting officer approved them.
#
#   GET  action=month    month             verifier: every field claim of the month
#                                          (with the officer / approved / finalised),
#                                          its lines and their adjustments
#   POST action=adjust   claim, lines      verifier: change line amounts on an
#                        (JSON [{row, amount}]), reason (needed for a change)
#   POST action=finalize month             verifier: EVERY approved field claim of
#                                          the month at once -> ONE Additional Salary
#                                          PER EMPLOYEE (1 Dec 2026; was one per claim),
#                                          "Field Expenses Reimbursement", the total of
#                                          their claims with the adjusted amounts;
#                                          each claim -> Verified, holding that line
#   GET  action=mine     month             anyone: their own claim's lines, with who
#                                          adjusted what and why, and its state
#
# Verifiers: sathish.admin@elbrit.org, the CEO (ceo@elbrit.org), System Manager,
# Administrator. Writes go through db.set_value (the claim's own scripts do not
# run): the officer already approved, and payroll is made here, once.
# safe_exec: plain loops only, no defs, no comprehensions over top-level names.

VERIFIER_USERS = ["sathish.admin@elbrit.org", "ceo@elbrit.org", "Administrator"]
VERIFIER_ROLES = ["System Manager"]
COMPONENT = "Field Expenses Reimbursement"
NO_PAYROLL = ["Advance"]
PREFIX = "Field TA/DA · "
LINE_COLS = ["name", "parent", "idx", "expense_date", "expense_type", "description", "amount", "sanctioned_amount",
             "custom_bill", "custom_ai_score", "custom_ai_reason", "custom_adjusted", "custom_adjusted_amount",
             "custom_adjust_reason", "custom_adjusted_by", "custom_adjusted_on",
             "custom_trip", "custom_trip_decision", "custom_trip_note",
             "custom_officer_amount", "custom_officer_reason", "custom_officer_by", "custom_officer_on"]
CLAIM_COLS = ["name", "employee", "employee_name", "remark", "workflow_state", "expense_approver", "total_claimed_amount",
              "custom_additional_salary", "custom_finalised_by", "custom_finalised_on", "modified",
              "custom_ai_score", "custom_ai_risk", "custom_ai_summary"]

fd = frappe.form_dict
action = str(fd.get("action") or "month")
me = frappe.session.user
if not me or me == "Guest":
    frappe.throw("Please log in", frappe.PermissionError)
verifier = me in VERIFIER_USERS
if not verifier and frappe.db.exists("Has Role", {"parent": me, "parenttype": "User", "role": ["in", VERIFIER_ROLES]}):
    verifier = True
month = str(fd.get("month") or "")[:7]

if action in ["month", "finalize", "mine"] and (len(month) != 7 or month[4] != "-"):
    frappe.throw("month is required, e.g. 2026-10")

if action == "month" or action == "mine":
    filters = {"remark": PREFIX + month, "docstatus": ["<", 2]}
    if action == "mine":
        emp = frappe.db.get_value("Employee", {"user_id": me, "status": "Active"}, "name")
        filters["employee"] = emp or "-"
    elif not verifier:
        frappe.throw("The final check is for Accounts, the CEO and System Managers.", frappe.PermissionError)
    claims = frappe.get_all("Expense Claim", filters=filters, fields=CLAIM_COLS, order_by="employee_name asc", limit_page_length=0)
    names = []
    for c in claims:
        names.append(c.name)
    lines = []
    if names:
        lines = frappe.get_all("Expense Claim Detail", filters={"parent": ["in", names], "parenttype": "Expense Claim"}, fields=LINE_COLS, order_by="parent asc, idx asc", limit_page_length=0)
    who = {}
    for l in lines:
        if l.custom_adjusted_by and not who.get(l.custom_adjusted_by):
            who[l.custom_adjusted_by] = frappe.db.get_value("User", l.custom_adjusted_by, "full_name") or l.custom_adjusted_by
        if l.custom_officer_by and not who.get(l.custom_officer_by):
            who[l.custom_officer_by] = frappe.db.get_value("User", l.custom_officer_by, "full_name") or l.custom_officer_by
    for c in claims:
        if c.expense_approver and not who.get(c.expense_approver):
            who[c.expense_approver] = frappe.db.get_value("User", c.expense_approver, "full_name") or c.expense_approver
    for c in claims:
        if c.custom_finalised_by and not who.get(c.custom_finalised_by):
            who[c.custom_finalised_by] = frappe.db.get_value("User", c.custom_finalised_by, "full_name") or c.custom_finalised_by
    # 13 Nov 2026: each payable day's road km (its Field Expense Day legs: a
    # both-ways run twice, a flown leg not at all) for the employees with
    # own-car lines -- the dashboard spreads a trip's fuel over its days by
    # it, exactly as the planner shows the rep
    km = {}
    car_emps = []
    for l in lines:
        if l.expense_type in ["Fuel", "Toll"]:
            for c in claims:
                if c.name == l.parent and c.employee not in car_emps:
                    car_emps.append(c.employee)
    if car_emps:
        first = month + "-01"
        last = str(frappe.utils.get_last_day(first))
        for d in frappe.get_all("Field Expense Day", filters={"employee": ["in", car_emps], "date": ["between", [first, last]]}, fields=["employee", "date", "detail_json"], limit_page_length=0):
            det = {}
            if d.detail_json:
                det = json.loads(d.detail_json) or {}
            if not det.get("payable"):
                continue
            w = 0
            for g in det.get("legs") or []:
                if g.get("flown"):
                    continue
                k = g.get("rounded_km")
                if k is None:
                    k = g.get("km")
                w = w + frappe.utils.flt(k) * (2 if g.get("both_ways") else 1)
            km[d.employee + "|" + str(d.date)[:10]] = w
    # 13 Nov 2026, for the final check's tracker: everyone with paid field days
    # this month (Field Expense Day, as last saved by Pull & save) -- so the
    # ones with no claim yet show too -- and the approved own-car requests
    people = []
    cars = []
    if action == "month":
        first = month + "-01"
        last = str(frappe.utils.get_last_day(first))
        people = frappe.get_all("Field Expense Day", filters={"date": ["between", [first, last]], "total": [">", 0]},
                                fields=["employee", "employee_name", "count(name) as days", "sum(total) as total"],
                                group_by="employee, employee_name", limit_page_length=0)
        if frappe.db.exists("DocType", "Car Request"):
            cars = frappe.get_all("Car Request", filters={"status": "Approved", "from_date": ["<=", last], "to_date": [">=", first]},
                                  fields=["name", "employee", "employee_name", "from_date", "to_date", "approved_amount", "places",
                                          "km", "fuel", "suggested", "ask"], limit_page_length=0)
    # 20 Nov 2026: a manager's (SM / ZSM) cab bills of the month -- their own
    # claim, remark "Field Cab · YYYY-MM", approved by the reporting officer and
    # kept as a record (Accounts pays it; not TA/DA, no payroll). The dashboard
    # shows them per employee, not per day.
    cabs = []
    cab_lines = []
    if action == "month":
        cabs = frappe.get_all("Expense Claim", filters={"remark": "Field Cab · " + month, "docstatus": ["<", 2]}, fields=CLAIM_COLS, order_by="employee_name asc", limit_page_length=0)
        cab_names = []
        for c in cabs:
            cab_names.append(c.name)
            if c.expense_approver and not who.get(c.expense_approver):
                who[c.expense_approver] = frappe.db.get_value("User", c.expense_approver, "full_name") or c.expense_approver
        if cab_names:
            cab_lines = frappe.get_all("Expense Claim Detail", filters={"parent": ["in", cab_names], "parenttype": "Expense Claim"},
                                       fields=["name", "parent", "idx", "expense_date", "expense_type", "custom_sub_type", "description", "amount",
                                               "custom_bill", "custom_bill_vendor", "custom_ai_score", "custom_ai_reason"],
                                       order_by="parent asc, expense_date asc", limit_page_length=0)
    frappe.response["message"] = {"month": month, "verifier": verifier, "claims": claims, "lines": lines, "names": who, "km": km,
                                  "people": people, "cars": cars, "cabs": cabs, "cab_lines": cab_lines}

elif action == "adjust":
    if not verifier:
        frappe.throw("Only Accounts, the CEO and System Managers adjust field claims.", frappe.PermissionError)
    claim = str(fd.get("claim") or "")
    c = frappe.db.get_value("Expense Claim", claim, ["name", "remark", "workflow_state", "docstatus"], as_dict=True) if claim else None
    if not c or not str(c.remark or "").startswith(PREFIX):
        frappe.throw("Not a field TA/DA claim.")
    if c.workflow_state != "Approved" or c.docstatus != 0:
        frappe.throw(claim + " is " + str(c.workflow_state) + " -- only an approved claim, before it is finalised, can be adjusted.")
    reason = " ".join(str(fd.get("reason") or "").split())[:1000]
    wanted = json.loads(fd.get("lines") or "[]")
    rows = {}
    for l in frappe.get_all("Expense Claim Detail", filters={"parent": claim, "parenttype": "Expense Claim"}, fields=LINE_COLS, limit_page_length=0):
        rows[l.name] = l
    changes = []
    for w in wanted:
        r = rows.get(str(w.get("row") or ""))
        if not r:
            frappe.throw("A line of " + claim + " was not found -- refresh and try again.")
        amt = frappe.utils.flt(w.get("amount"))
        if amt < 0:
            frappe.throw("An amount cannot be below 0.")
        was = frappe.utils.flt(r.custom_adjusted_amount) if r.custom_adjusted else frappe.utils.flt(r.amount)
        if abs(amt - was) < 0.5:
            continue
        changes.append({"r": r, "amt": amt, "was": was})
    if changes and not reason:
        frappe.throw("Say why the amount is changed -- the employee sees this.")
    now = frappe.utils.now()
    text = []
    for ch in changes:
        r = ch["r"]
        # back to the claimed amount clears the change -- unless the officer had
        # changed it: then it is the final check's own change, kept with its reason
        back = abs(ch["amt"] - frappe.utils.flt(r.amount)) < 0.5 and not r.custom_officer_by
        if back:
            frappe.db.set_value("Expense Claim Detail", r.name, {"custom_adjusted": 0, "custom_adjusted_amount": 0, "custom_adjust_reason": "", "custom_adjusted_by": None, "custom_adjusted_on": None, "sanctioned_amount": r.amount}, update_modified=False)
        else:
            frappe.db.set_value("Expense Claim Detail", r.name, {"custom_adjusted": 1, "custom_adjusted_amount": ch["amt"], "custom_adjust_reason": reason, "custom_adjusted_by": me, "custom_adjusted_on": now, "sanctioned_amount": ch["amt"]}, update_modified=False)
        text.append(str(r.expense_type) + " " + str(r.expense_date) + ": Rs " + str(frappe.utils.flt(ch["was"])) + " -> Rs " + str(ch["amt"]))
    if text:
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Expense Claim", "reference_name": claim,
                        "content": "Adjusted on the final check: " + "; ".join(text) + ". Reason: " + reason}).insert(ignore_permissions=True)
    frappe.response["message"] = {"claim": claim, "changed": len(text)}

elif action == "finalize":
    if not verifier:
        frappe.throw("Only Accounts, the CEO and System Managers finalise field claims.", frappe.PermissionError)
    claims = frappe.get_all("Expense Claim", filters={"remark": PREFIX + month, "docstatus": 0, "workflow_state": "Approved"}, fields=["name", "employee", "employee_name", "company", "custom_additional_salary"], order_by="employee asc, name asc", limit_page_length=0)
    done = []
    failed = []
    total = 0
    # the claim month's expenses go on the NEXT month's payroll, whenever Finalise is pressed (1 Dec 2026,
    # the owner: October claims go in the November payroll) -- was "next month from today"
    payroll_date = frappe.utils.get_last_day(frappe.utils.add_months(month + "-01", 1))
    # 1 Dec 2026 (the user): ONE Additional Salary per EMPLOYEE for the month --
    # the total of all their approved claims of the month (a later trip makes a
    # second claim in the same month; it is paid in the same line, not its own)
    # 1 Dec 2026: 80 employees per press -- all 324 at once ran past the request time
    # limit and nothing was saved; press Finalise again until none is left
    limit = frappe.utils.cint(fd.get("limit")) or 80
    started = 0
    left_over = 0
    groups = {}
    order = []
    for c in claims:
        if c.employee not in groups:
            groups[c.employee] = []
            order.append(c.employee)
        groups[c.employee].append(c)
    for e in order:
        cs = groups[e]
        first = cs[0]
        # left before the payroll date: the ERP refuses an Additional Salary after the
        # relieving date -- named here, paid in their Full & Final (1 Dec 2026)
        rd = frappe.db.get_value("Employee", e, "relieving_date")
        if rd and str(rd) < str(payroll_date):
            for c in cs:
                failed.append({"claim": c.name, "employee": (c.employee_name or c.employee) + " (left " + str(rd) + " -- pay in the Full & Final)"})
            continue
        if started >= limit:
            left_over = left_over + 1
            continue
        started = started + 1
        try:
            # every claim's payable amount, with the final check's adjustments
            pays = {}
            pay = 0
            for c in cs:
                p = 0
                for l in frappe.get_all("Expense Claim Detail", filters={"parent": c.name, "parenttype": "Expense Claim"}, fields=["name", "expense_type", "amount", "custom_adjusted", "custom_adjusted_amount"], limit_page_length=0):
                    amt = frappe.utils.flt(l.custom_adjusted_amount) if l.custom_adjusted else frappe.utils.flt(l.amount)
                    frappe.db.set_value("Expense Claim Detail", l.name, "sanctioned_amount", amt, update_modified=False)
                    if l.expense_type not in NO_PAYROLL:
                        p = p + amt
                pays[c.name] = p
                # a claim that already has its payroll line is never paid again
                if not c.custom_additional_salary:
                    pay = pay + p
            pay = frappe.utils.flt(pay, 2)
            ads_name = None
            if pay > 0:
                ads = frappe.get_doc({
                    "doctype": "Additional Salary",
                    "employee": e,
                    "company": first.company,
                    "salary_component": COMPONENT,
                    "amount": pay,
                    "payroll_date": payroll_date,
                    "overwrite_salary_structure_amount": 0,
                    "ref_doctype": "Expense Claim",
                    "ref_docname": first.name,
                })
                ads.flags.ignore_permissions = True
                ads.insert()
                ads.submit()
                ads_name = ads.name
            names = []
            for c in cs:
                names.append(c.name)
            for c in cs:
                mine = c.custom_additional_salary or ads_name
                frappe.db.set_value("Expense Claim", c.name, {"workflow_state": "Verified", "custom_additional_salary": mine, "custom_finalised_by": me, "custom_finalised_on": frappe.utils.now()})
                frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Expense Claim", "reference_name": c.name,
                                "content": "Finalised for payroll: Rs " + str(pays[c.name]) + (" (" + str(mine) + ", " + str(payroll_date)
                                + (", one line with " + ", ".join(names) if len(names) > 1 else "") + ")" if mine else "")}).insert(ignore_permissions=True)
                done.append({"claim": c.name, "employee": c.employee_name or c.employee, "amount": pays[c.name], "additional_salary": mine})
            total = total + pay
        except Exception:
            frappe.log_error(title="Field claim finalise: " + str(e))
            for c in cs:
                failed.append({"claim": c.name, "employee": c.employee_name or c.employee})
    paid_emps = []
    for d in done:
        if d["additional_salary"] and d["additional_salary"] not in paid_emps:
            paid_emps.append(d["additional_salary"])
    frappe.response["message"] = {"month": month, "finalised": done, "failed": failed, "total": total, "payroll_date": str(payroll_date),
                                  "additional_salaries": len(paid_emps), "employees_left": left_over}

else:
    frappe.throw("Unknown action.")
