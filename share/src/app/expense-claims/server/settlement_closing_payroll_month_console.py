# SYSTEM CONSOLE -- PROD and UAT, 1 Dec 2026: SETTLEMENT CLOSING PAYS IN THAT MONTH'S SALARY.
# Server Script "Settlement Closing API": Final closing for a month makes the Additional Salary
# ("Settlement Reimbursement") with payroll date = the LAST DAY OF THAT MONTH -- November's bills go in
# the November salary, whenever they are closed; was "the last day of next month from today" (31 Dec).
# The dashboard shows the new date by itself (it reads it from this API).
# Patches in place (3 spots, each must match exactly once, else nothing is saved); the old script is
# kept as a private File. Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
PATCHES = [['#                                           payroll date = the last day of next month (as\n#                                           the TA/DA); each bill keeps its Additional Salary\n', "#                                           payroll date = the last day of THAT month (1 Dec\n#                                           2026, the user: November's bills go in the November\n#                                           salary, whenever closed); each bill keeps its Additional Salary\n"], ['    payroll = str(frappe.utils.get_last_day(frappe.utils.add_months(frappe.utils.today(), 1)))\n', "    # the month's bills go in that month's salary (1 Dec 2026, the user) -- was next month from today\n    payroll = str(frappe.utils.get_last_day(first))\n"], ['    payroll = frappe.utils.get_last_day(frappe.utils.add_months(frappe.utils.today(), 1))\n', '    payroll = frappe.utils.get_last_day(first)\n']]

sc = frappe.get_doc("Server Script", "Settlement Closing API")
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
    print("STOPPED -- this ERP's Settlement Closing API is not the expected version; nothing changed.")
elif out == src:
    print("Settlement Closing API already up to date -- nothing to do.")
else:
    print(W + "patch Server Script Settlement Closing API (" + str(len(src)) + " -> " + str(len(out)) + " characters)")
    if not DRY:
        frappe.get_doc({"doctype": "File", "file_name": "settlement-closing-api-before-payroll-month-" + STAMP + ".py", "content": sc.script,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
        sc.script = out
        sc.save(ignore_permissions=True)
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
