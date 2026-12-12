# SYSTEM CONSOLE -- UNDO of the Sheet1 (October, CND Chennai) part of davidvigil_pending_events_console.py,
# run 8 Dec 2026 17:33. The user wanted only David Vigil's rows (Sheet2); Sheet1 was not asked for.
#   1) DRY = True, Commit unticked: prints what it would undo.  2) DRY = False, tick Commit, Execute.
# Sheet2 (David Vigil, E01355) is NOT touched.
#
#   A. delete the 14 October visits made at 17:33 (+ their participants, shares, auto Communications)
#   B. put Prabhakaran's 4 01-Oct plans back exactly as the Version log shows them before 17:33:
#      status Open, reporting to ABM4-CND-CH-CHE / E00499, his row attending "" and no visit time;
#      and remove the 3 shares added to each (balaji@, pattumuthu.abm@, rajkumar@)

DRY = True
W = "WOULD " if DRY else ""
SINCE = "2026-12-08 17:00:00"

# [employee, day, doctor] -- exactly the 14 made from Sheet1
MADE = [
    ["E00717", "2026-10-06", "DR-45621"], ["E00717", "2026-10-06", "DR-63403"],
    ["E00826", "2026-10-06", "DR-4444"], ["E00826", "2026-10-06", "DR-31174"],
    ["E01238", "2026-10-01", "DR-30092"],
    ["E01238", "2026-10-16", "DR-56718"], ["E01238", "2026-10-16", "DR-56714"], ["E01238", "2026-10-16", "DR-56717"],
    ["E01238", "2026-10-16", "DR-56719"], ["E01238", "2026-10-16", "DR-56713"],
    ["E00212", "2026-10-06", "DR-63448"],
    ["E00212", "2026-10-11", "DR-54706"], ["E00212", "2026-10-11", "DR-63434"], ["E00212", "2026-10-11", "DR-74753"],
]
# [event, participant row, ...] from the Version log of 17:33
RESTORE = [["EV291890", "0n7s618roj"], ["EV291893", "6n88fha7qm"], ["EV291894", "5n9m1c7m82"], ["EV292260", "6raf8qnj1m"]]
ADDED_SHARES = ["balaji@elbrit.org", "pattumuthu.abm@elbrit.org", "rajkumar@elbrit.org"]

bad = []
n = {"event": 0, "share": 0, "comm": 0, "restore": 0}

# A. the 14 events
for m in MADE:
    rows = frappe.db.sql("select name, creation, description, owner from `tabEvent` where custom_employee_id = %s and date(starts_on) = %s "
                         "and custom_doctor = %s and event_category = 'Doctor Visit plan' and creation >= %s",
                         [m[0], m[1], m[2], SINCE], as_dict=True)
    if len(rows) != 1:
        bad.append(m[0] + " " + m[1] + " " + m[2] + ": found " + str(len(rows)) + " events made today (expected 1)")
        continue
    ev = rows[0]
    if ev.description != "Sheet upload Oct 2026":
        bad.append(ev.name + ": description is " + str(ev.description) + " -- not touched")
        continue
    shares = frappe.get_all("DocShare", filters={"share_doctype": "Event", "share_name": ev.name}, pluck="name")
    comms = frappe.get_all("Communication", filters={"reference_doctype": "Event", "reference_name": ev.name}, pluck="name")
    print("   " + W + "delete " + ev.name + "  " + m[0] + " " + m[1] + " " + m[2] + "  (" + str(len(shares)) + " shares, " + str(len(comms)) + " communications)")
    n["event"] = n["event"] + 1
    n["share"] = n["share"] + len(shares)
    n["comm"] = n["comm"] + len(comms)
    if not DRY:
        for s in shares:
            frappe.delete_doc("DocShare", s, ignore_permissions=True)
        for c in comms:
            frappe.delete_doc("Communication", c, ignore_permissions=True, force=1)
        frappe.delete_doc("Event", ev.name, ignore_permissions=True, force=1)

# B. Prabhakaran's 4 plans
for r in RESTORE:
    ev = frappe.db.get_value("Event", r[0], ["status", "custom_reporting_to", "custom_reporting_emp", "custom_employee_id"], as_dict=True)
    row = frappe.db.get_value("Event Participants", r[1], ["parent", "reference_docname", "attending", "custom_visit_time"], as_dict=True)
    if not ev or not row or row.parent != r[0] or ev.custom_employee_id != "E01238":
        bad.append(r[0] + ": event / participant row not as expected -- not touched")
        continue
    added = frappe.get_all("DocShare", filters={"share_doctype": "Event", "share_name": r[0], "user": ["in", ADDED_SHARES],
                                                "creation": [">=", SINCE]}, pluck="name")
    print("   " + W + "restore " + r[0] + "  " + str(ev.status) + " -> Open, reporting " + str(ev.custom_reporting_to) + "/" + str(ev.custom_reporting_emp)
          + " -> ABM4-CND-CH-CHE/E00499, attending " + str(row.attending) + " -> '', visit time " + str(row.custom_visit_time) + " -> none, "
          + str(len(added)) + " shares removed")
    n["restore"] = n["restore"] + 1
    n["share"] = n["share"] + len(added)
    if not DRY:
        frappe.db.set_value("Event", r[0], {"status": "Open", "custom_reporting_to": "ABM4-CND-CH-CHE", "custom_reporting_emp": "E00499"})
        frappe.db.set_value("Event Participants", r[1], {"attending": "", "custom_visit_time": None})
        for s in added:
            frappe.delete_doc("DocShare", s, ignore_permissions=True)

print("")
print(W + "undo: " + str(n["event"]) + " events deleted, " + str(n["restore"]) + " restored, " + str(n["share"]) + " shares and "
      + str(n["comm"]) + " communications removed")
if bad:
    print("PROBLEMS: " + str(len(bad)))
    for b in bad:
        print("   " + b)
print("dry run -- nothing changed." if DRY else "done.")
