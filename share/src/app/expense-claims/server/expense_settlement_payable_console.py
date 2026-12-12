# SYSTEM CONSOLE -- PROD (erp.elbrit.org), 1 Dec 2026. Same as run on UAT 30 Nov.
# "2120 - Employee Expense Payable" -> "2121 - Expense Settlement Payable", under a NEW group
# "2120 - Employee Payable" (a TA/DA payable will sit beside it later).
# Paste into ERP > System Console (type Python), logged in as Administrator.
#   1) DRY = True, "Commit" unticked: only prints what it would do (and what sits on the account now).
#   2) DRY = False, TICK "Commit", Execute.          Safe to re-run.
# Avoid xx:30-xx:35 (an hourly job touches the ledger then) and a time Accounts are posting.
#
# 1. Removes leftover Custom Fields that link to Account on DocTypes that no longer exist
#    (the removed Lending app's "Loan Repayment-payroll_payable_account"): the rename updates every
#    Account link and fails on that missing table ("tabLoan Repayment doesn't exist").
# 2. Renames the account (number 2121, name Expense Settlement Payable). Every ledger entry, the
#    company's default expense-claim payable account (the field TA/DA claims use it too) and every
#    other link follow it.
# 3. Creates the group "2120 - Employee Payable" under 2100 Sundry Creditors and moves 2121 under it.
# 4. Server Scripts "Settlement API" / "Settlement Accounts API" and the Web Page
#    "settlement-payments": the old account name in their text -> the new one.
DRY = True
W = "WOULD " if DRY else ""
CO = "Elbrit Lifesciences Private Limited"
OLD = "2120 - Employee Expense Payable - ELPL"
NEW = "2121 - Expense Settlement Payable - ELPL"
GROUP = "2120 - Employee Payable - ELPL"
PARENT = "2100 - Sundry Creditors - ELPL"

bad = []

if frappe.db.exists("Account", OLD):
    live = frappe.get_all("GL Entry", filters={"account": OLD, "is_cancelled": 0}, fields=["voucher_no", "debit", "credit", "party"], limit_page_length=0)
    print("on " + OLD + " now: " + str(len(live)) + " live ledger rows; "
          + str(frappe.db.count("Expense Claim", {"payable_account": OLD})) + " Expense Claims use it")
    for g in live[:20]:
        print("   " + g.voucher_no + "  Dr " + str(g.debit) + "  Cr " + str(g.credit) + "  " + str(g.party or ""))

# 1. leftover Account links on DocTypes that are gone
for cf in frappe.get_all("Custom Field", filters={"fieldtype": ["in", ["Link", "Dynamic Link"]], "options": "Account"}, fields=["name", "dt"], limit_page_length=0):
    if not frappe.db.exists("DocType", cf.dt):
        print(W + "delete leftover Custom Field " + cf.name + " (DocType " + cf.dt + " does not exist)")
        if not DRY:
            frappe.delete_doc("Custom Field", cf.name, ignore_permissions=True, force=True)

# 2. the rename
if frappe.db.exists("Account", NEW):
    print("already renamed: " + NEW)
elif not frappe.db.exists("Account", OLD):
    bad.append("no account " + OLD)
else:
    print(W + "rename " + OLD + " -> " + NEW)
    if not DRY:
        frappe.db.set_value("Account", OLD, {"account_number": "2121", "account_name": "Expense Settlement Payable"})
        frappe.rename_doc("Account", OLD, NEW, force=1)

# 3. the group, and 2121 under it
if not bad:
    if frappe.db.exists("Account", GROUP):
        print("group already there: " + GROUP)
    else:
        print(W + "create group " + GROUP + " under " + PARENT)
        if not DRY:
            frappe.get_doc({"doctype": "Account", "company": CO, "account_name": "Employee Payable", "account_number": "2120",
                            "parent_account": PARENT, "is_group": 1, "root_type": "Liability", "report_type": "Balance Sheet",
                            "account_type": "Payable"}).insert(ignore_permissions=True)
    acct = NEW if (not DRY or frappe.db.exists("Account", NEW)) else OLD
    if frappe.db.get_value("Account", acct, "parent_account") == GROUP:
        print("already under the group: " + acct)
    else:
        print(W + "move " + NEW + " under " + GROUP)
        if not DRY:
            a = frappe.get_doc("Account", NEW)
            a.parent_account = GROUP
            a.save(ignore_permissions=True)

# 4. the old name in the settlement scripts and the payments page
if not bad:
    for s in ["Settlement API", "Settlement Accounts API"]:
        cur = frappe.db.get_value("Server Script", s, "script") or ""
        n = cur.count(OLD)
        if n:
            print(W + "Server Script " + s + ": " + str(n) + " x old account name -> new")
            if not DRY:
                d = frappe.get_doc("Server Script", s)
                d.script = cur.replace(OLD, NEW)
                d.save(ignore_permissions=True)
        else:
            print("Server Script " + s + ": no old account name")
    js = frappe.db.get_value("Web Page", "settlement-payments", "javascript") or ""
    if "2120 Employee Expense Payable" in js:
        print(W + "Web Page settlement-payments: '2120 Employee Expense Payable' -> '2121 Expense Settlement Payable'")
        if not DRY:
            p = frappe.get_doc("Web Page", "settlement-payments")
            p.javascript = js.replace("2120 Employee Expense Payable", "2121 Expense Settlement Payable")
            p.save(ignore_permissions=True)

print("")
if bad:
    print("PROBLEMS -- nothing changed:")
    for x in bad:
        print("   " + x)
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
