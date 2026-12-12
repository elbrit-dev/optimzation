# SYSTEM CONSOLE -- PROD, 1 Dec 2026: THE 33 OCTOBER BILLS BOOKED AT 14:28 GO IN THE NOVEMBER SALARY TOO.
# At 14:28 the one-off script "Settlement - add bill for a rep (one-off)" (vigneshkumar.s) approved 33 requests on
# behalf of the SM / GM / CEO and booked each bill the old way: a Journal Entry Dr expense / Cr 2120 Employee
# Expense Payable (ACC-JV-2026-23463 .. 23495, Rs 6,857, 19 employees). The Final closing skips booked bills, so
# they went in no salary. The user: cancel them and add them to the November salary.
#   - each such bill (dated October, Verified, its Journal Entry submitted and NOT paid -- still owed in full on
#     2120): the bill lets go of its entry, the entry is cancelled; the approvals stay as they are
#   - then on /settlement-closing (Nov 2026 salary) press Final closing once more: one more "Settlement
#     Reimbursement" for each of those employees, payroll date 30 Nov
# Stops (changes nothing) if any of them was paid. Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
FIRST = "2026-10-01"
LAST = "2026-10-31"
PAYABLE = frappe.db.get_single_value("Settlement Settings", "payable_account") or "2120 - Employee Expense Payable - ELPL"
flt = frappe.utils.flt

bills = frappe.get_all("Settlement Expense", filters=[["bill_date", ">=", FIRST], ["bill_date", "<=", LAST], ["status", "=", "Verified"],
                                                     ["journal_entry", "is", "set"], ["additional_salary", "is", "not set"]],
                       fields=["name", "employee", "employee_name", "amount", "journal_entry", "from_advance", "settlement"],
                       order_by="employee_name asc, name asc", limit_page_length=0)
todo = []
bad = []
total = 0
emps = []
for b in bills:
    je = frappe.db.get_value("Journal Entry", b.journal_entry, ["docstatus", "user_remark"], as_dict=True)
    if not je or je.docstatus != 1:
        continue
    if not str(je.user_remark or "").startswith("Settlement SR-"):
        bad.append(b.name + ": " + b.journal_entry + " is not a settlement booking")
        continue
    if flt(b.from_advance) > 0:
        bad.append(b.name + ": part of it came from a cash advance")
        continue
    owed = frappe.db.sql("""select sum(amount_in_account_currency) from `tabPayment Ledger Entry`
        where against_voucher_type = 'Journal Entry' and against_voucher_no = %s and party_type = 'Employee'
          and party = %s and account = %s and delinked = 0""", (b.journal_entry, b.employee, PAYABLE))
    left = flt(owed[0][0] if owed and owed[0] else 0, 2)
    if abs(left - flt(b.amount, 2)) > 0.01:
        bad.append(b.name + " (" + str(b.employee_name) + "): already paid in part or full (owed " + str(left) + " of " + str(b.amount) + ")")
        continue
    todo.append(b)
    total = flt(total + b.amount, 2)
    if b.employee not in emps:
        emps.append(b.employee)

print("bills to put back for the salary: " + str(len(todo)) + " · Rs " + str(total) + " · " + str(len(emps)) + " employees")
if bad:
    print("STOPPED -- nothing changed. Look at these first:")
    for x in bad:
        print("   " + x)
    frappe.throw("Some bills cannot be put back -- see above.")

done = 0
for b in todo:
    print("  " + W + "cancel " + b.journal_entry + "  (" + b.name + ", " + str(b.employee_name) + ", Rs " + str(b.amount) + ")")
    if DRY:
        continue
    frappe.db.set_value("Settlement Expense", b.name, {"journal_entry": None, "from_advance": 0, "payable": 0})
    je = frappe.get_doc("Journal Entry", b.journal_entry)
    je.flags.ignore_permissions = True
    je.flags.ignore_links = True
    je.cancel()
    if b.settlement:
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Settlement Request", "reference_name": b.settlement,
                        "content": "1 Dec 2026: Journal Entry " + b.journal_entry + " cancelled -- the bill is paid with the November salary (Settlement Closing)."}).insert(ignore_permissions=True)
    done = done + 1

print("")
if DRY:
    print("dry run -- nothing changed.")
else:
    print("done: " + str(done) + " entries cancelled. Now press Final closing on /settlement-closing (Nov 2026 salary). (saved only if Commit was ticked)")
