# Server Script "Settlement Closing API" -- type API, method settlement_closing
# (30 Nov 2026, the user). Settlement bills are paid WITH THE SALARY, like the
# field TA/DA: the CEO's approval only marks a bill Verified (Settlement Settings
# "Book a Journal Entry on the CEO's approval" OFF), and the "Settlement Closing"
# dashboard (Web Page /settlement-closing) turns the month's approved bills into
# ONE Additional Salary per employee ("Settlement Reimbursement").
#
#   GET  action=month   month (YYYY-MM)     every settlement bill of the month, by employee:
#                                           waiting (in approval, with whom), rejected,
#                                           approved (to close), closed (its Additional
#                                           Salary), booked (paid from the bank, switch ON)
#   POST action=close   month [, employees=a,b]
#                                           the month's approved, not yet closed bills ->
#                                           one submitted Additional Salary per employee,
#                                           payroll date = the last day of next month (as
#                                           the TA/DA); each bill keeps its Additional Salary
#
# A bill's month: the month the CEO approved it; one still in approval or rejected:
# the month it was sent. Cash advances are not here (paid from the bank, as before).
# Who: sathish.admin@, the CEO, System Manager / Accounts Manager, Administrator.
# safe_exec: no import, no .format(), no tuple unpacking, no underscore names;
# comprehensions and defs never read top-level names.

CLOSERS = ["sathish.admin@elbrit.org", "ceo@elbrit.org", "Administrator"]
CLOSER_ROLES = ["System Manager", "Accounts Manager"]
COMPONENT = "Settlement Reimbursement"

fd = frappe.form_dict
action = str(fd.get("action") or "month")
me = frappe.session.user
if not me or me == "Guest":
    frappe.throw("Please log in", frappe.PermissionError)
ok = me in CLOSERS or bool(frappe.db.get_value("Has Role", {"parent": me, "parenttype": "User", "role": ["in", CLOSER_ROLES]}, "role"))
if not ok:
    frappe.throw("Settlement closing is for Accounts, the CEO and System Managers.", frappe.PermissionError)
month = str(fd.get("month") or "")[:7]
if len(month) != 7 or month[4] != "-":
    frappe.throw("month is required, e.g. 2026-11")
first = month + "-01"
last = str(frappe.utils.get_last_day(first))
upto = last + " 23:59:59.999999"


def bills_of(first, upto):
    # every settlement bill of the month with its request -> list of dicts
    out = []
    reqs = frappe.get_all("Settlement Request", filters=[["kind", "=", "Bills"], ["status", "=", "Approved"],
                                                         ["decided_on", ">=", first], ["decided_on", "<=", upto]],
                          fields=["name", "status", "decided_on", "creation", "next_label", "next_approver", "settlement_type"], limit_page_length=0)
    for r in frappe.get_all("Settlement Request", filters=[["kind", "=", "Bills"], ["status", "in", ["Waiting", "Rejected"]],
                                                           ["creation", ">=", first], ["creation", "<=", upto]],
                            fields=["name", "status", "decided_on", "creation", "next_label", "next_approver", "settlement_type"], limit_page_length=0):
        reqs.append(r)
    names = {}
    for r in reqs:
        names[r.name] = r
    if not names:
        return out
    rows = frappe.get_all("Settlement Bill", filters={"parenttype": "Settlement Request", "parent": ["in", list(names.keys())]},
                          fields=["parent", "row"], limit_page_length=0)
    # each request's approval trail (30 Nov 2026, the user: the approval in detail)
    trail = {}
    for s in frappe.get_all("Settlement Step", filters={"parenttype": "Settlement Request", "parent": ["in", list(names.keys())]},
                            fields=["parent", "idx", "approver_name", "level", "decision", "decided_on", "note"], order_by="parent asc, idx asc", limit_page_length=0):
        t = trail.get(s.parent) or []
        t.append({"name": s.approver_name or "", "level": s.level or "", "decision": s.decision or "", "on": str(s.decided_on or "")[:16], "note": s.note or ""})
        trail[s.parent] = t
    who = {}
    for b in rows:
        r = names[b.parent]
        se = frappe.db.get_value("Settlement Expense", b.row, ["name", "employee", "employee_name", "bill_date", "title", "amount", "bill", "status",
                                                               "settlement_type", "expense_kind", "doctor_name", "doctor_service", "service_date",
                                                               "journal_entry", "additional_salary", "closed_on", "ai_score", "ai_risk", "ai_reason",
                                                               "hand_note", "proof", "read_amount", "read_date", "read_vendor", "bill_meta", "review_note"], as_dict=True)
        if not se:
            continue
        # a repeat of an earlier bill: the bill check keeps it in bill_meta.fingerprint.dup
        dup = None
        try:
            dp = ((json.loads(se.bill_meta or "{}") or {}).get("fingerprint") or {}).get("dup")
            if dp and dp.get("name"):
                dup = {"who": dp.get("employee_name") or "", "where": dp.get("where") or "", "date": dp.get("bill_date") or "",
                       "amount": frappe.utils.flt(dp.get("amount")), "why": dp.get("why") or "", "same": dp.get("employee") == se.employee}
        except Exception:
            dup = None
        if r.status == "Waiting":
            stage = "waiting"
        elif r.status == "Rejected" or se.status == "Rejected":
            stage = "rejected"
        elif se.additional_salary:
            stage = "closed"
        elif se.journal_entry:
            stage = "booked"
        else:
            stage = "approved"
        approver = ""
        if r.next_approver:
            if not who.get(r.next_approver):
                who[r.next_approver] = frappe.db.get_value("User", r.next_approver, "full_name") or r.next_approver
            approver = who[r.next_approver]
        out.append({"bill": se.name, "request": r.name, "employee": se.employee, "employee_name": se.employee_name,
                    "date": str(se.bill_date or ""), "title": se.title or "", "amount": frappe.utils.flt(se.amount, 2), "photo": se.bill or "",
                    "type": se.settlement_type or "Own", "kind": se.expense_kind or "", "doctor": se.doctor_name or "",
                    "stage": stage, "with": approver, "with_level": r.next_label or "",
                    "approved_on": str(r.decided_on or "")[:10], "sent_on": str(r.creation)[:10],
                    "additional_salary": se.additional_salary or "", "closed_on": str(se.closed_on or "")[:10],
                    "journal_entry": se.journal_entry or "", "steps": trail.get(r.name) or [],
                    "score": frappe.utils.flt(se.ai_score), "risk": se.ai_risk or "", "reason": se.ai_reason or "",
                    "hand_note": se.hand_note or "", "proof": se.proof or "", "review": se.review_note or "",
                    "read_amount": frappe.utils.flt(se.read_amount), "read_date": str(se.read_date or ""), "read_vendor": se.read_vendor or "",
                    "service": se.doctor_service or "", "service_date": str(se.service_date or ""), "dup": dup})
    return out


if action == "month":
    bills = bills_of(first, upto)
    emps = {}
    for b in bills:
        if not emps.get(b["employee"]):
            e = frappe.db.get_value("Employee", b["employee"], ["department", "designation", "custom_role_profile"], as_dict=True) or {}
            hq = ""
            if e.get("custom_role_profile"):
                hq = str(frappe.db.get_value("Role Profile", e.get("custom_role_profile"), "custom_territory") or "")
            if hq[:3].upper() == "HQ-":
                hq = hq[3:]
            emps[b["employee"]] = {"employee": b["employee"], "employee_name": b["employee_name"], "hq": hq,
                                   "department": e.get("department") or "", "designation": e.get("designation") or ""}
    payroll = str(frappe.utils.get_last_day(frappe.utils.add_months(frappe.utils.today(), 1)))
    frappe.response["message"] = {"month": month, "bills": bills, "employees": list(emps.values()), "payroll_date": payroll,
                                  "component": COMPONENT, "component_ready": bool(frappe.db.exists("Salary Component", COMPONENT)),
                                  "today": frappe.utils.today(), "user": frappe.get_fullname(me)}

elif action == "close":
    if not frappe.db.exists("Salary Component", COMPONENT):
        frappe.throw("The salary component " + COMPONENT + " is missing -- tell IT.")
    want = []
    for x in str(fd.get("employees") or "").split(","):
        if x.strip() and x.strip() not in want:
            want.append(x.strip())
    payroll = frappe.utils.get_last_day(frappe.utils.add_months(frappe.utils.today(), 1))
    todo = {}
    for b in bills_of(first, upto):
        if b["stage"] != "approved":
            continue
        if want and b["employee"] not in want:
            continue
        t = todo.get(b["employee"]) or {"employee": b["employee"], "employee_name": b["employee_name"], "bills": [], "amount": 0, "request": b["request"]}
        t["bills"].append(b["bill"])
        t["amount"] = frappe.utils.flt(t["amount"] + b["amount"], 2)
        todo[b["employee"]] = t
    if not todo:
        frappe.throw("Nothing to close: no approved bill of " + month + " is waiting" + (" for the employees ticked." if want else "."))
    done = []
    failed = []
    total = 0
    for e in todo:
        t = todo[e]
        try:
            # a bill closed meanwhile (another tab) is never paid twice
            fresh = []
            amt = 0
            for n in t["bills"]:
                cur = frappe.db.get_value("Settlement Expense", n, ["status", "amount", "additional_salary", "journal_entry"], as_dict=True, for_update=True)
                if cur and cur.status == "Verified" and not cur.additional_salary and not cur.journal_entry:
                    fresh.append(n)
                    amt = frappe.utils.flt(amt + frappe.utils.flt(cur.amount), 2)
            if not fresh or amt <= 0:
                continue
            company = frappe.db.get_value("Employee", e, "company") or "Elbrit Lifesciences Private Limited"
            ads = frappe.get_doc({"doctype": "Additional Salary", "employee": e, "company": company, "salary_component": COMPONENT,
                                  "amount": amt, "payroll_date": payroll, "overwrite_salary_structure_amount": 0,
                                  "ref_doctype": "Settlement Request", "ref_docname": t["request"]})
            ads.flags.ignore_permissions = True
            ads.insert()
            ads.submit()
            now = frappe.utils.now()
            for n in fresh:
                frappe.db.set_value("Settlement Expense", n, {"additional_salary": ads.name, "closed_by": me, "closed_on": now})
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Additional Salary", "reference_name": ads.name,
                            "content": "Settlement closing " + month + ": bills " + ", ".join(fresh)}).insert(ignore_permissions=True)
            done.append({"employee": e, "employee_name": t["employee_name"], "amount": amt, "bills": len(fresh), "additional_salary": ads.name})
            total = frappe.utils.flt(total + amt, 2)
        except Exception as err:
            frappe.log_error(title="Settlement closing: " + str(e))
            failed.append({"employee": e, "employee_name": t["employee_name"], "error": str(err)[:200]})
    frappe.response["message"] = {"month": month, "closed": done, "failed": failed, "total": total, "payroll_date": str(payroll)}

else:
    frappe.throw("Unknown action.")
