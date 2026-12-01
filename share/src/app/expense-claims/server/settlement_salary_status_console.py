# SYSTEM CONSOLE -- PROD and UAT, 1 Dec 2026: SETTLEMENT BILLS PAID WITH THE SALARY, IN THE APP.
# Patches Server Script "Settlement API" in place (7 spots, each must match exactly once, else nothing is saved):
#   - a bill verified without a Journal Entry tells the app it is paid with the salary: "Next salary" until
#     Accounts close the month (Settlement Closing), then "Dec salary", Paid once that Salary Slip is submitted
#   - approving (approve_many / decide_batch) tells the app whether the bills go with the salary
# The old script is kept as a private File. Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
PATCHES = [['            se = frappe.db.get_value("Settlement Expense", b.row, ["journal_entry", "payable", "from_advance", "status"], as_dict=True)\n            if se and se.journal_entry and not live_je(se.journal_entry):\n', '            se = frappe.db.get_value("Settlement Expense", b.row, ["journal_entry", "payable", "from_advance", "status", "additional_salary"], as_dict=True)\n            if se and not (se.journal_entry and live_je(se.journal_entry)) and se.status in ["Verified", "Paid"]:\n                # 1 Dec 2026: verified, not booked -- paid with the salary after the\n                # Settlement Closing (Additional Salary)\n                sal = salary_state(se.additional_salary, d.employee)\n                booked = {"entry": "", "status": "Paid" if sal["paid"] else ("In salary" if sal["salary"] else "To close"),\n                          "due": 0, "advance": 0, "paid": frappe.utils.flt(d.amount) if sal["paid"] else 0, "with_salary": 1,\n                          "salary": sal["salary"], "payroll_date": sal["payroll_date"]}\n            elif se and se.journal_entry and not live_je(se.journal_entry):\n'], ['               "settlement_type", "expense_kind", "doctor", "doctor_name", "doctor_service", "service_date"]\n', '               "settlement_type", "expense_kind", "doctor", "doctor_name", "doctor_service", "service_date", "additional_salary"]\n\n\ndef salary_state(ads, employee):\n    # 1 Dec 2026 (the user): a bill verified with the switch off is paid WITH THE\n    # SALARY -- Settlement Closing makes its Additional Salary; paid once a\n    # submitted Salary Slip covers that payroll date.\n    #   -> {"salary": <Additional Salary or "">, "payroll_date": "", "paid": bool}\n    out = {"salary": "", "payroll_date": "", "paid": False}\n    if not ads:\n        return out\n    a = frappe.db.get_value("Additional Salary", ads, ["payroll_date", "docstatus"], as_dict=True)\n    if not a or a.docstatus != 1:\n        return out          # cancelled: back to waiting for the closing\n    out["salary"] = ads\n    out["payroll_date"] = str(a.payroll_date or "")\n    out["paid"] = bool(frappe.db.exists("Salary Slip", {"employee": employee, "docstatus": 1,\n                                                        "start_date": ["<=", a.payroll_date], "end_date": [">=", a.payroll_date]}))\n    return out\n'], ['    status = b.status or "Checking"\n    if b.journal_entry and live_je(b.journal_entry):\n', '    status = b.status or "Checking"\n    sal = None\n    if b.journal_entry and live_je(b.journal_entry):\n'], ['    elif b.journal_entry and status in ["Verified", "Paid"]:\n        # its booking was cancelled by Accounts: approved, but not booked any more\n        status = "Verified"\n', '    elif status in ["Verified", "Paid"]:\n        # verified and not booked (never, or its entry cancelled): paid WITH THE\n        # SALARY after the Settlement Closing (1 Dec 2026) -- Paid once the slip is;\n        # what the cash advance covered at the closing (from_advance) is not paid again\n        adv = frappe.utils.flt(b.from_advance)\n        sal = salary_state(b.get("additional_salary"), b.employee)\n        if adv >= frappe.utils.flt(b.amount) - 0.005:\n            status = "Paid"        # all of it out of the advance\n            paid = 0\n        else:\n            status = "Paid" if sal["paid"] else "Verified"\n            paid = frappe.utils.flt(frappe.utils.flt(b.amount) - adv, 2) if sal["paid"] else 0\n'], ['            "service_date": str(b.get("service_date") or ""),\n', '            "service_date": str(b.get("service_date") or ""), "with_salary": 1 if sal is not None else 0,\n            "salary": sal["salary"] if sal else "", "payroll_date": sal["payroll_date"] if sal else "",\n'], ['    frappe.response["message"] = {"approved": done, "batch": sb, "to_ceo": len(to_ceo), "skipped": skipped}\n', '    frappe.response["message"] = {"approved": done, "batch": sb, "to_ceo": len(to_ceo), "skipped": skipped,\n                                  "salary": not BOOKING.get("book_on_approval")}\n'], ['    frappe.response["message"] = {"approved": n, "amount": total, "batch": name}\n', '    frappe.response["message"] = {"approved": n, "amount": total, "batch": name, "salary": not BOOKING.get("book_on_approval")}\n']]

sc = frappe.get_doc("Server Script", "Settlement API")
src = (sc.script or "").replace("\r\n", "\n")
out = src
state = []
for p in PATCHES:
    if out.count(p[1]) == 1 and out.count(p[0]) == 0:
        state.append("done")
    elif out.count(p[0]) == 1:
        out = out.replace(p[0], p[1])
        state.append("patch")
    else:
        state.append("MISSING")
print("spots: " + str(state.count("patch")) + " to patch, " + str(state.count("done")) + " already done, " + str(state.count("MISSING")) + " not found")
if "MISSING" in state:
    print("STOPPED -- this ERP's Settlement API is not the expected version; nothing changed.")
elif out == src:
    print("Settlement API already up to date -- nothing to do.")
else:
    print(W + "patch Server Script Settlement API (" + str(len(src)) + " -> " + str(len(out)) + " characters)")
    if not DRY:
        frappe.get_doc({"doctype": "File", "file_name": "settlement-api-before-salary-status-" + STAMP + ".py", "content": sc.script,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
        sc.script = out
        sc.save(ignore_permissions=True)
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
