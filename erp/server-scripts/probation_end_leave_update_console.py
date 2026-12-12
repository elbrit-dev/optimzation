# SYSTEM CONSOLE -- PROBATION END LEAVE UPDATE: keyed on employment type, Full-time check as step 2 (prod, 26 Nov 2026).
# Paste into ERP > System Console (type Python), logged in as Administrator.
# No exec() (the console refuses it): the dry run below is a read-only copy of NEW, generated from it
# (scratchpad gen_probation_console.py); the real run calls the saved Server Script itself.
#   1) DRY = True, "Commit" unticked: changes nothing, prints who the new script WOULD touch today.
#   2) DRY = False, TICK "Commit", Execute: replaces the Server Script "Probation End Leave Update"
#      (backup of the old one kept as a private File on it) and runs it once now, so nobody waits
#      for midnight.                                                          Safe to re-run.
#
# Why: the old script switched people on final_confirmation_date, and only people who still had a
# Probationary Leave allocation. So E01209 (no probation allocation) and ~25 other Full-time staff
# sat at CL 0 / SL 0 for good, and people HR made Full-time before their confirmation date waited.
#
# The new daily script:
#   STEP 1  employee no longer "Probation" (HR changed employment_type) and probation leave still
#           left -> the allocation is cut to the days already taken (approved + still-open
#           applications), so used days stay booked, an open request can still be approved, and the
#           balance is 0. Probation days used are NOT taken off CL / SL. A failure is logged and
#           never stops step 2.
#   STEP 2  every Active "Full-time" employee: Casual Leave and Sick Leave for the year -- an
#           allocation at 0 is raised to DAYS, a missing one is created. Does not care whether they
#           ever had a probation allocation.
#   Blank employment type: left alone, listed in the log.
# FY_FROM / FY_TO are fixed (2026-27, as before) -- change them in April.

DRY = True

NEW = '''# PROBATION END LEAVE UPDATE (daily). Rewritten 26 Nov 2026 (the user):
# keyed on Employee.employment_type (HR's change), NOT final_confirmation_date -- same rule as the app.
# STEP 1: no longer "Probation" + probation leave left -> cut to the days already taken (approved +
#         open), balance 0, used days stay booked. Errors are logged, step 2 still runs.
# STEP 2: every Active "Full-time" employee gets Casual + Sick Leave for the year (0 -> DAYS, missing
#         -> created), with or without a probation allocation.
# Probation days used are NOT deducted from CL / SL. Change FY_FROM / FY_TO every April.
APPLY = True
PROBATION_TYPE = "Probationary Leave Policy"
FULL_TIME = "Full-time"
FY_FROM = "2026-04-01"
FY_TO = "2027-03-31"
DAYS = 6
TYPES = ["Casual Leave", "Sick Leave"]
SKIP = ["E00001"]  # never given CL / SL by this script (E00001 = CEO, no leave allocations by design)

closed = []
given = []
errors = []

# ---- STEP 1: close what is left of the probation leave ----
probs = frappe.get_all(
    "Leave Allocation",
    filters={"leave_type": PROBATION_TYPE, "docstatus": 1, "new_leaves_allocated": [">", 0]},
    fields=["name", "employee", "from_date", "to_date", "new_leaves_allocated"],
)
for pa in probs:
    emp = frappe.db.get_value("Employee", pa.employee, ["status", "employment_type"], as_dict=True)
    if not emp or emp.status != "Active" or not emp.employment_type or emp.employment_type == "Probation":
        continue
    used = 0
    apps = frappe.get_all(
        "Leave Application",
        filters={"employee": pa.employee, "leave_type": PROBATION_TYPE, "docstatus": ["<", 2],
                 "status": ["in", ["Approved", "Open"]], "from_date": ["<=", pa.to_date], "to_date": [">=", pa.from_date]},
        fields=["total_leave_days"],
    )
    for a in apps:
        used = used + frappe.utils.flt(a.total_leave_days)
    if used >= frappe.utils.flt(pa.new_leaves_allocated):
        continue
    if APPLY:
        try:
            doc = frappe.get_doc("Leave Allocation", pa.name)
            doc.new_leaves_allocated = used
            doc.flags.ignore_validate = True
            doc.save(ignore_permissions=True)
            frappe.db.set_value("Leave Allocation", pa.name, "total_leaves_allocated", used)
        except Exception as ex:
            errors.append("Step 1 " + pa.employee + " " + pa.name + ": " + str(ex))
            continue
    closed.append(pa.employee + " " + emp.employment_type + " / " + str(used) + " used")

# ---- STEP 2: every Full-time employee has CL + SL ----
# Only when NEITHER CL nor SL is above 0 this year: an employee with either one set was set up by
# HR by hand (e.g. E00805 CL 12 / SL 0) and is left alone.
emps = frappe.get_all("Employee", filters={"status": "Active", "employment_type": FULL_TIME}, fields=["name"])
for e in emps:
    if e.name in SKIP:
        continue
    found = {}
    any_set = False
    for lt in TYPES:
        rows = frappe.get_all(
            "Leave Allocation",
            filters={"employee": e.name, "leave_type": lt, "docstatus": 1, "from_date": ["<=", FY_TO], "to_date": [">=", FY_FROM]},
            fields=["name", "new_leaves_allocated"],
            order_by="from_date asc",
        )
        found[lt] = rows
        for r in rows:
            if frappe.utils.flt(r.new_leaves_allocated) > 0:
                any_set = True
    if any_set:
        continue
    for lt in TYPES:
        rows = found[lt]
        what = (lt + " 0 -> " + str(DAYS)) if rows else (lt + " new " + str(DAYS))
        if APPLY:
            try:
                if rows:
                    doc = frappe.get_doc("Leave Allocation", rows[0].name)
                    doc.new_leaves_allocated = DAYS
                    doc.save(ignore_permissions=True)
                else:
                    doc = frappe.get_doc({"doctype": "Leave Allocation", "employee": e.name, "leave_type": lt,
                                          "from_date": FY_FROM, "to_date": FY_TO, "new_leaves_allocated": DAYS})
                    doc.insert(ignore_permissions=True)
                    doc.submit()
            except Exception as ex:
                errors.append("Step 2 " + e.name + " " + lt + ": " + str(ex))
                continue
        given.append(e.name + " " + what)

blank = frappe.get_all("Employee", filters={"status": "Active", "employment_type": ["is", "not set"]}, pluck="name")

if errors:
    frappe.log_error("\\n".join(errors), "Probation end leave update")
log("Step 1 probation closed (" + str(len(closed)) + "): " + ", ".join(closed))
log("Step 2 CL/SL given (" + str(len(given)) + "): " + ", ".join(given))
log("No employment type, skipped (" + str(len(blank)) + "): " + ", ".join(blank))
if errors:
    log("ERRORS (" + str(len(errors)) + "): " + " | ".join(errors))
'''

NAME = "Probation End Leave Update"
MARK = "STEP 2: every Active"


def show(msg):
    # one log line "Heading (n): a, b, c" -> heading, then one name per line
    s = str(msg)
    if ": " not in s:
        print(s)
        return
    parts = s.split(": ", 1)
    print(parts[0])
    for x in parts[1].split(", "):
        if x:
            print("     " + x)


cur = frappe.db.get_value("Server Script", NAME, "script")
if cur is None:
    print("PROBLEM: no Server Script " + NAME)
elif DRY:
    print("DRY RUN -- nothing changed." + (" (new script already in)" if MARK in cur else "") + " Today the new script WOULD do:")
    # ---- read-only copy of NEW (generated from it: APPLY = False, log -> show) ----
    # PROBATION END LEAVE UPDATE (daily). Rewritten 26 Nov 2026 (the user):
    # keyed on Employee.employment_type (HR's change), NOT final_confirmation_date -- same rule as the app.
    # STEP 1: no longer "Probation" + probation leave left -> cut to the days already taken (approved +
    #         open), balance 0, used days stay booked. Errors are logged, step 2 still runs.
    # STEP 2: every Active "Full-time" employee gets Casual + Sick Leave for the year (0 -> DAYS, missing
    #         -> created), with or without a probation allocation.
    # Probation days used are NOT deducted from CL / SL. Change FY_FROM / FY_TO every April.
    APPLY = False
    PROBATION_TYPE = "Probationary Leave Policy"
    FULL_TIME = "Full-time"
    FY_FROM = "2026-04-01"
    FY_TO = "2027-03-31"
    DAYS = 6
    TYPES = ["Casual Leave", "Sick Leave"]
    SKIP = ["E00001"]  # never given CL / SL by this script (E00001 = CEO, no leave allocations by design)

    closed = []
    given = []
    errors = []

    # ---- STEP 1: close what is left of the probation leave ----
    probs = frappe.get_all(
        "Leave Allocation",
        filters={"leave_type": PROBATION_TYPE, "docstatus": 1, "new_leaves_allocated": [">", 0]},
        fields=["name", "employee", "from_date", "to_date", "new_leaves_allocated"],
    )
    for pa in probs:
        emp = frappe.db.get_value("Employee", pa.employee, ["status", "employment_type"], as_dict=True)
        if not emp or emp.status != "Active" or not emp.employment_type or emp.employment_type == "Probation":
            continue
        used = 0
        apps = frappe.get_all(
            "Leave Application",
            filters={"employee": pa.employee, "leave_type": PROBATION_TYPE, "docstatus": ["<", 2],
                     "status": ["in", ["Approved", "Open"]], "from_date": ["<=", pa.to_date], "to_date": [">=", pa.from_date]},
            fields=["total_leave_days"],
        )
        for a in apps:
            used = used + frappe.utils.flt(a.total_leave_days)
        if used >= frappe.utils.flt(pa.new_leaves_allocated):
            continue
        if APPLY:
            try:
                doc = frappe.get_doc("Leave Allocation", pa.name)
                doc.new_leaves_allocated = used
                doc.flags.ignore_validate = True
                doc.save(ignore_permissions=True)
                frappe.db.set_value("Leave Allocation", pa.name, "total_leaves_allocated", used)
            except Exception as ex:
                errors.append("Step 1 " + pa.employee + " " + pa.name + ": " + str(ex))
                continue
        closed.append(pa.employee + " " + emp.employment_type + " / " + str(used) + " used")

    # ---- STEP 2: every Full-time employee has CL + SL ----
    # Only when NEITHER CL nor SL is above 0 this year: an employee with either one set was set up by
    # HR by hand (e.g. E00805 CL 12 / SL 0) and is left alone.
    emps = frappe.get_all("Employee", filters={"status": "Active", "employment_type": FULL_TIME}, fields=["name"])
    for e in emps:
        if e.name in SKIP:
            continue
        found = {}
        any_set = False
        for lt in TYPES:
            rows = frappe.get_all(
                "Leave Allocation",
                filters={"employee": e.name, "leave_type": lt, "docstatus": 1, "from_date": ["<=", FY_TO], "to_date": [">=", FY_FROM]},
                fields=["name", "new_leaves_allocated"],
                order_by="from_date asc",
            )
            found[lt] = rows
            for r in rows:
                if frappe.utils.flt(r.new_leaves_allocated) > 0:
                    any_set = True
        if any_set:
            continue
        for lt in TYPES:
            rows = found[lt]
            what = (lt + " 0 -> " + str(DAYS)) if rows else (lt + " new " + str(DAYS))
            if APPLY:
                try:
                    if rows:
                        doc = frappe.get_doc("Leave Allocation", rows[0].name)
                        doc.new_leaves_allocated = DAYS
                        doc.save(ignore_permissions=True)
                    else:
                        doc = frappe.get_doc({"doctype": "Leave Allocation", "employee": e.name, "leave_type": lt,
                                              "from_date": FY_FROM, "to_date": FY_TO, "new_leaves_allocated": DAYS})
                        doc.insert(ignore_permissions=True)
                        doc.submit()
                except Exception as ex:
                    errors.append("Step 2 " + e.name + " " + lt + ": " + str(ex))
                    continue
            given.append(e.name + " " + what)

    blank = frappe.get_all("Employee", filters={"status": "Active", "employment_type": ["is", "not set"]}, pluck="name")

    if errors:
        frappe.log_error("\n".join(errors), "Probation end leave update")
    show("Step 1 probation closed (" + str(len(closed)) + "): " + ", ".join(closed))
    show("Step 2 CL/SL given (" + str(len(given)) + "): " + ", ".join(given))
    show("No employment type, skipped (" + str(len(blank)) + "): " + ", ".join(blank))
    if errors:
        show("ERRORS (" + str(len(errors)) + "): " + " | ".join(errors))
else:
    sc = frappe.get_doc("Server Script", NAME)
    if MARK in cur:
        print("already in: " + NAME)
    else:
        stamp = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
        frappe.get_doc({"doctype": "File", "file_name": "probation-end-leave-update-before-" + stamp + ".py", "content": cur,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": NAME}).insert(ignore_permissions=True)
        sc.script = NEW
        sc.disabled = 0
        sc.save(ignore_permissions=True)
        print("replaced Server Script " + NAME + " (" + str(len(cur)) + " -> " + str(len(NEW)) + " characters), backup File kept")
    print("running it once now (its log lines follow):")
    sc.execute_scheduled_method()
    print("done. (saved only if Commit was ticked)")
