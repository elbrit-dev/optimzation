# SYSTEM CONSOLE -- PROD (erp.elbrit.org), 1 Dec 2026: UNDO THE JOURNAL ENTRIES OF THE SETTLEMENT BILLS
# approved before the switch went off (30 Nov 17:38). The user: cancel them, and the bills the CEO approved go
# back to "waiting for the CEO" -- as they were after the GM sent the batch -- so the CEO approves them again
# and, with "Book a Journal Entry on the CEO's approval" OFF, they are paid with the salary (Settlement Closing).
#
#   A. bills the CEO approved (batches SB-00001, SB-00009, SB-00010; 278 requests on 1 Dec):
#      Journal Entry cancelled; bill back to "In Approval"; request back to Waiting on the CEO (his step undone);
#      its batch back to Waiting -> the CEO sees the batch again in the app.
#   B. doctor-activity bills with ONE approval (ABM/RBM/GM is the last step, never the CEO; 43 on 1 Dec):
#      Journal Entry cancelled; the bill stays approved (Verified) -> it goes to Settlement Closing.
#
# Stops (changes nothing) if any bill was paid, used a cash advance, or is not Verified.
# Paste into ERP > System Console (type Python), logged in as Administrator.
#   1) DRY = True, "Commit" unticked: only lists what it would do.
#   2) DRY = False, TICK "Commit", Execute. LIMIT requests per run (cancelling is slow; a run that times out
#      saves nothing) -- run again until it says "nothing left".  Safe to re-run.

DRY = True
LIMIT = 60                 # requests per run
DO_SINGLE = True           # B. the one-approval doctor-activity bills too
CUTOFF = "2026-11-30 17:38:00"   # approved before the switch went off
W = "WOULD " if DRY else ""
CEO = frappe.db.get_single_value("Settlement Settings", "ceo_user") or "ceo@elbrit.org"
PAYABLE = frappe.db.get_single_value("Settlement Settings", "payable_account") or "2120 - Employee Expense Payable - ELPL"
flt = frappe.utils.flt

reqs = frappe.get_all("Settlement Request", filters=[["kind", "=", "Bills"], ["status", "=", "Approved"], ["decided_on", "<", CUTOFF]],
                      fields=["name", "employee", "employee_name", "amount", "decided_by", "batch"], order_by="name asc", limit_page_length=0)
todo = []
blocked = []
counts = {"A": 0, "B": 0, "A_amt": 0, "B_amt": 0}
batches = {}
for r in reqs:
    group = "A" if r.decided_by == CEO else "B"
    if group == "B" and not DO_SINGLE:
        continue
    rows = frappe.get_all("Settlement Bill", filters={"parenttype": "Settlement Request", "parent": r.name}, fields=["row"], limit_page_length=0)
    bills = []
    bad = ""
    for b in rows:
        se = frappe.db.get_value("Settlement Expense", b.row, ["name", "status", "amount", "journal_entry", "from_advance", "payable"], as_dict=True)
        if not se or not se.journal_entry:
            continue
        if frappe.db.get_value("Journal Entry", se.journal_entry, "docstatus") != 1:
            continue
        if se.status != "Verified":
            bad = se.name + " is " + str(se.status)
        elif flt(se.from_advance) > 0:
            bad = se.name + " used a cash advance (" + str(se.from_advance) + ")"
        else:
            # still owed in full on the payable: nothing paid against its entry
            owed = frappe.db.sql("""select sum(amount_in_account_currency) from `tabPayment Ledger Entry`
                where against_voucher_type = 'Journal Entry' and against_voucher_no = %s and party_type = 'Employee'
                  and account = %s and delinked = 0""", (se.journal_entry, PAYABLE))
            left = flt(owed[0][0] if owed and owed[0] else 0, 2)
            if abs(left - flt(se.amount, 2)) > 0.01:
                bad = se.name + " is partly paid (owed " + str(left) + " of " + str(se.amount) + ")"
        bills.append({"se": se.name, "je": se.journal_entry, "amount": flt(se.amount, 2)})
    if bad:
        blocked.append(r.name + ": " + bad)
        continue
    if not bills:
        continue        # no live entry (already undone, or approved with the switch off)
    counts[group] = counts[group] + 1
    counts[group + "_amt"] = flt(counts[group + "_amt"] + r.amount, 2)
    if group == "A" and r.batch:
        batches[r.batch] = (batches.get(r.batch) or 0) + 1
    todo.append({"name": r.name, "group": group, "bills": bills, "who": r.employee_name})

print("A. CEO-approved -> back to the CEO: " + str(counts["A"]) + " requests, Rs " + str(counts["A_amt"]) + "  batches " + str(batches))
print("B. one-approval doctor activity -> stays approved, entry cancelled: " + str(counts["B"]) + " requests, Rs " + str(counts["B_amt"]))
if blocked:
    print("")
    print("STOPPED -- nothing changed. These need a look first:")
    for x in blocked:
        print("   " + x)
    frappe.throw("Blocked bills -- see the list above.")

now = frappe.utils.now()
done = 0
cancelled = 0
touched = []
for t in todo[:LIMIT]:
    d = frappe.get_doc("Settlement Request", t["name"])
    for b in t["bills"]:
        print("  " + W + "cancel " + b["je"] + "  (" + t["name"] + " / " + b["se"] + ", " + t["who"] + ", Rs " + str(b["amount"]) + ")")
        if DRY:
            continue
        # the bill first lets go of its entry, then the entry is cancelled
        vals = {"journal_entry": None, "from_advance": 0, "payable": 0}
        if t["group"] == "A":
            vals["status"] = "In Approval"
        frappe.db.set_value("Settlement Expense", b["se"], vals)
        je = frappe.get_doc("Journal Entry", b["je"])
        je.flags.ignore_permissions = True
        je.flags.ignore_links = True
        je.cancel()
        cancelled = cancelled + 1
    if t["group"] == "A":
        # the CEO's step undone: the request waits on him again, in its batch
        k = -1
        for i in range(len(d.steps)):
            if d.steps[i].user == CEO and d.steps[i].decision == "Approved":
                k = i
        if k < 0:
            frappe.throw(t["name"] + ": no approved CEO step found -- stopped, nothing saved.")
        print("  " + W + t["name"] + " -> Waiting on the CEO (step " + str(k) + ")" + (", batch " + d.batch if d.get("batch") else ""))
        if not DRY:
            frappe.db.set_value("Settlement Step", d.steps[k].name, {"decision": "", "decided_on": None})
            frappe.db.set_value("Settlement Request", d.name, {"status": "Waiting", "step": k, "next_approver": CEO, "next_label": d.steps[k].level or "CEO",
                                                                "decided_by": None, "decided_on": None})
            if d.get("batch") and d.batch not in touched:
                touched.append(d.batch)
    if not DRY:
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Settlement Request", "reference_name": d.name,
                        "content": "1 Dec 2026: Journal Entry cancelled (" + ", ".join([x["je"] for x in t["bills"]]) + ")"
                        + (" and sent back to the CEO -- approved before the switch to salary payment." if t["group"] == "A"
                           else "; stays approved, paid with the salary (Settlement Closing).")}).insert(ignore_permissions=True)
    done = done + 1

for sb in touched:
    frappe.db.set_value("Settlement Batch", sb, {"status": "Waiting", "decided_by": None, "decided_on": None})
    print("  batch " + sb + " -> Waiting")

print("")
left = len(todo) - done
if DRY:
    print("dry run -- nothing changed. This run would do " + str(min(len(todo), LIMIT)) + " of " + str(len(todo)) + " requests.")
else:
    print("done: " + str(done) + " requests, " + str(cancelled) + " entries cancelled. " + (str(left) + " left -- run again." if left else "nothing left.")
          + " (saved only if Commit was ticked)")
