# SYSTEM CONSOLE -- UAT ONLY (erp-uat.elbrit.org), 30 Nov 2026: REMOVE THE SETTLEMENT TEST DATA.
# Paste into UAT > System Console (type Python), logged in as Administrator.
#   1) DRY = True, "Commit" unticked: only lists what it would remove.
#   2) DRY = False, TICK "Commit", Execute.          Safe to re-run.
# KEEPS the two bills for the closing test: SE-00008 / SR-00011 (Sathish C, 600) and SE-00009 / SR-00012
# (Sivaramkumar A, 1,800). Removes every other settlement test record and what it made in the books:
#   Settlement Expense SE-00001..00007, Settlement Request SR-00001..00010, Settlement Batch SB-00001..00007,
#   their Journal Entries (the bills' bookings and the Bank Entries that paid them), the advances' Payment
#   Entries, the Employee Advances HR-EAD-2026-00044..00046, their Tasks, and the bills' DocShares.
# Submitted entries are cancelled first, then deleted. Photo Files are left (two kept bills use them).

DRY = True
W = "WOULD " if DRY else ""
KEEP_SE = ["SE-00008", "SE-00009"]
KEEP_SR = ["SR-00011", "SR-00012"]
SE = ["SE-00001", "SE-00002", "SE-00003", "SE-00004", "SE-00005", "SE-00006", "SE-00007"]
SR = ["SR-00001", "SR-00002", "SR-00003", "SR-00004", "SR-00005", "SR-00006", "SR-00007", "SR-00008", "SR-00009", "SR-00010"]
SB = ["SB-00001", "SB-00002", "SB-00003", "SB-00004", "SB-00005", "SB-00006", "SB-00007"]
EA = ["HR-EAD-2026-00044", "HR-EAD-2026-00045", "HR-EAD-2026-00046"]
TASKS = ["TASK-2026-00584", "TASK-2026-00662", "TASK-2026-00663"]

# the bills' Journal Entries, and the Bank Entries that paid them
bill_jes = []
for n in SE:
    j = frappe.db.get_value("Settlement Expense", n, "journal_entry")
    if j and j not in bill_jes:
        bill_jes.append(j)
for j in frappe.get_all("Journal Entry", filters=[["user_remark", "like", "Settlement SR-%"]], pluck="name", limit_page_length=0):
    if j not in bill_jes:
        bill_jes.append(j)
pay_jes = []
if bill_jes:
    for r in frappe.get_all("Journal Entry Account", filters={"reference_type": "Journal Entry", "reference_name": ["in", bill_jes]}, pluck="parent", limit_page_length=0):
        if r not in pay_jes and r not in bill_jes:
            pay_jes.append(r)
# the advances' Payment Entries
pes = []
for r in frappe.get_all("Payment Entry Reference", filters={"reference_doctype": "Employee Advance", "reference_name": ["in", EA]}, pluck="parent", limit_page_length=0):
    if r not in pes:
        pes.append(r)
# never touch what the two kept bills use
for n in KEEP_SE:
    j = frappe.db.get_value("Settlement Expense", n, "journal_entry")
    if j in bill_jes:
        bill_jes.remove(j)

print("Bank Entries (payments): " + (", ".join(pay_jes) or "none"))
print("Payment Entries (advances): " + (", ".join(pes) or "none"))
print("Journal Entries (bills): " + (", ".join(bill_jes) or "none"))

bad = []
# 1. payments first, then the bookings, then the advances (each cancelled if submitted, then deleted)
for dt_names in [["Journal Entry", pay_jes], ["Payment Entry", pes], ["Journal Entry", bill_jes], ["Employee Advance", EA]]:
    dt = dt_names[0]
    for n in dt_names[1]:
        if not frappe.db.exists(dt, n):
            continue
        ds = frappe.db.get_value(dt, n, "docstatus")
        print(W + ("cancel + " if ds == 1 else "") + "delete " + dt + " " + n)
        if DRY:
            continue
        try:
            d = frappe.get_doc(dt, n)
            if d.docstatus == 1:
                d.flags.ignore_links = True
                d.flags.ignore_permissions = True
                d.cancel()
            frappe.delete_doc(dt, n, ignore_permissions=True, force=True)
        except Exception as err:
            bad.append(dt + " " + n + ": " + str(err)[:200])

# 2. the Tasks the advances made
for t in TASKS:
    if frappe.db.exists("Task", t):
        print(W + "delete Task " + t)
        if not DRY:
            try:
                frappe.delete_doc("Task", t, ignore_permissions=True, force=True)
            except Exception as err:
                bad.append("Task " + t + ": " + str(err)[:200])

# 3. the settlement records (batches, requests, bills + their shares)
for dt_names in [["Settlement Batch", SB], ["Settlement Request", SR], ["Settlement Expense", SE]]:
    dt = dt_names[0]
    for n in dt_names[1]:
        if n in KEEP_SE or n in KEEP_SR or not frappe.db.exists(dt, n):
            continue
        print(W + "delete " + dt + " " + n)
        if DRY:
            continue
        try:
            if dt == "Settlement Expense":
                for s in frappe.get_all("DocShare", filters={"share_doctype": dt, "share_name": n}, pluck="name", limit_page_length=0):
                    sh = frappe.get_doc("DocShare", s)
                    sh.flags.ignore_share_permission = True
                    sh.delete(ignore_permissions=True)
            frappe.delete_doc(dt, n, ignore_permissions=True, force=True)
        except Exception as err:
            bad.append(dt + " " + n + ": " + str(err)[:200])

print("")
if bad:
    print("PROBLEMS:")
    for x in bad:
        print("   " + x)
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
