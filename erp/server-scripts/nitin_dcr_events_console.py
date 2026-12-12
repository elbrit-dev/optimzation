# SYSTEM CONSOLE -- "DOC-20261021-WA0025.xlsx" non-reporting sheet (12 Dec 2026, the user). Prod. Desk > System
# Console, type Python, as Administrator.
#   1) DRY = True, "Commit" unticked: only prints what it would do.  2) DRY = False, tick "Commit", Execute.
# Safe to re-run: every step skips what is already there.
#
# E01372 Nitin Kumar M, ABM2-ELBR-DE-DEL (HQ-East Delhi), joined 09-Dec, RBM Harshvardhan E01054. Sheet reason:
# "couldn't report due to emp code wasn't open". The sheet says month 11, but he joined 09-Dec and every call
# matches a visit his BEs logged in DECEMBER on the same day -> read as 09..11-Dec-2026.
# Every row is a joint work day, so nothing new is made: Nitin is added as an Employee participant (attending
# Yes, visit time on the day) on the event already there, and the event is shared with him.
#   09-Dec Induction  -> Harshvardhan's "NEW ABM JOINING INDUCTION MEETING" EV1156673
#   10-Dec 8 doctors  -> Prince E01300 (BE12-ELBR-DE-CEN, Central Delhi)
#   11-Dec 8 doctors  -> Aakash E01307 (BE4-ELBR-DE-GUR, Gurgaon)

DRY = True
W = "WOULD " if DRY else ""
EMPL = "E01372"

# [day, doctor, existing event]
JOINS = [
    ["2026-12-10", "DR-59198", "EV1160827"],   # Deepak Pandey
    ["2026-12-10", "DR-81396", "EV1161010"],   # Eshan Chopra
    ["2026-12-10", "DR-81391", "EV1160830"],   # Ashok Damir
    ["2026-12-10", "DR-81416", "EV1160832"],   # Abhishek Bhatia
    ["2026-12-10", "DR-81399", "EV1160831"],   # N M Agarwal
    ["2026-12-10", "DR-81389", "EV1160829"],   # Ambuj Garg
    ["2026-12-10", "DR-59201", "EV1160355"],   # Jeewan Jyot
    ["2026-12-10", "DR-59191", "EV1159639"],   # Ashwani Mehta
    ["2026-12-11", "DR-44485", "EV1162479"],   # RP Gupta
    ["2026-12-11", "DR-44489", "EV1162966"],   # Shikha Jain
    ["2026-12-11", "DR-44458", "EV1162873"],   # Manish Jain
    ["2026-12-11", "DR-44448", "EV1162782"],   # Aayush Bansal
    ["2026-12-11", "DR-44443", "EV1163254"],   # Harpreet Singh Pasricha
    ["2026-12-11", "DR-56469", "EV1163405"],   # Prabhat Goel
    ["2026-12-11", "DR-44495", "EV1163256"],   # Madanjeet Pasricha
    ["2026-12-11", "DR-44442", "EV1163252"],   # Charanjeet Singh Pasricha
]
# [day, existing meeting]
MEETING_JOIN = ["2026-12-09", "EV1156673"]

# safe_exec: no import, no tuple unpacking, no underscore names, no def -- everything inline.
bad = []
x = frappe.db.get_value("Employee", EMPL, ["employee_name", "custom_role_profile", "user_id", "company_email"], as_dict=True)
x.user = x.user_id or x.company_email
if not x.user or not frappe.db.get_value("User", x.user, "enabled"):
    bad.append("no enabled user for " + EMPL + " (" + str(x.user) + ")")
x.seat = x.custom_role_profile
print(EMPL + " " + str(x.employee_name) + " (" + str(x.seat) + ", " + str(x.user) + ")")
print("")

made = {"join": 0, "meeting": 0, "share": 0}
skip = []
touched = []

for j in JOINS:
    if not x.user:
        break
    if not frappe.db.exists("Event", j[2]):
        bad.append("join " + j[0] + " " + j[1] + ": event " + j[2] + " not found")
        continue
    ev = frappe.get_doc("Event", j[2])
    if ev.custom_doctor != j[1] or str(ev.starts_on)[:10] != j[0] or ev.event_category != "Doctor Visit plan":
        bad.append("join " + j[2] + ": is " + str(ev.custom_doctor) + " on " + str(ev.starts_on)[:10] + ", sheet says " + j[1] + " on " + j[0])
        continue
    shares = [x.user] if x.user.lower() != (ev.owner or "").lower() else []
    if [p for p in ev.event_participants if p.reference_doctype == "Employee" and p.reference_docname == EMPL]:
        skip.append("join " + j[0] + " " + j[1] + " (already in " + j[2] + ")")
        touched.append([ev.name, ev.owner, shares])
        continue
    host = [p for p in ev.event_participants if p.reference_doctype == "Employee" and p.reference_docname == ev.custom_employee_id]
    hv = str(host[0].custom_visit_time or "") if host else ""
    vt = hv[:19] if hv[:10] == j[0] else j[0] + " 12:00:00"
    others = [str(p.reference_docname) for p in ev.event_participants if p.reference_doctype == "Employee"]
    print("   " + W + "join   " + j[0] + "  " + j[1] + "  -> " + j[2] + " (with " + ", ".join(others) + ")")
    made["join"] = made["join"] + 1
    if not DRY:
        ev.append("event_participants", {"reference_doctype": "Employee", "reference_docname": EMPL, "email": x.user,
                                         "custom_role_profile": x.seat, "attending": "Yes", "custom_visit_time": vt})
        ev.save(ignore_permissions=True)
        for p in ev.event_participants:
            if p.reference_docname == EMPL:
                frappe.db.set_value("Event Participants", p.name, "owner", ev.owner, update_modified=False)
    touched.append([ev.name, ev.owner, shares])

# ---- the 09-Dec induction meeting ----
if x.user and frappe.db.exists("Event", MEETING_JOIN[1]):
    mv = frappe.get_doc("Event", MEETING_JOIN[1])
    if str(mv.starts_on)[:10] != MEETING_JOIN[0] or mv.event_category != "Other":
        bad.append("meeting " + mv.name + " is " + str(mv.event_category) + " on " + str(mv.starts_on)[:10])
    else:
        shares = [x.user] if x.user.lower() != (mv.owner or "").lower() else []
        if [p for p in mv.event_participants if p.reference_doctype == "Employee" and p.reference_docname == EMPL]:
            skip.append("meeting " + MEETING_JOIN[0] + " (already in " + mv.name + ")")
        else:
            print("   " + W + "meet   " + MEETING_JOIN[0] + "  -> " + mv.name + " " + str(mv.subject) + " (" + str(mv.owner) + ")")
            made["meeting"] = made["meeting"] + 1
            if not DRY:
                mv.append("event_participants", {"reference_doctype": "Employee", "reference_docname": EMPL, "email": x.user,
                                                 "custom_role_profile": x.seat, "attending": "Yes"})
                mv.save(ignore_permissions=True)
                for p in mv.event_participants:
                    if p.reference_docname == EMPL:
                        frappe.db.set_value("Event Participants", p.name, "owner", mv.owner, update_modified=False)
        touched.append([mv.name, mv.owner, shares])
else:
    bad.append("meeting " + MEETING_JOIN[1] + " not found")

print("")
print("shares:")
for t in touched:
    have = {}
    for u in frappe.get_all("DocShare", filters={"share_doctype": "Event", "share_name": t[0]}, pluck="user"):
        have[(u or "").lower()] = 1
    add = [u for u in t[2] if u and not have.get(u.lower()) and u.lower() != (t[1] or "").lower()]
    if not add:
        continue
    print("   " + W + "share  " + t[0] + " -> " + ", ".join(add))
    for u in add:
        made["share"] = made["share"] + 1
        if not DRY:
            sh = frappe.get_doc({"doctype": "DocShare", "user": u, "share_doctype": "Event", "share_name": t[0],
                                 "read": 1, "write": 1, "share": 0, "everyone": 0, "notify_by_email": 0})
            sh.flags.ignore_share_permission = True
            sh.insert(ignore_permissions=True)
            frappe.db.set_value("DocShare", sh.name, "owner", t[1], update_modified=False)

print("")
print(W + "make: " + str(made["join"]) + " visit joins, " + str(made["meeting"]) + " meeting join, " + str(made["share"]) + " shares")
if skip:
    print("skipped (already in ERP): " + str(len(skip)))
    for s in skip:
        print("   " + s)
if bad:
    print("PROBLEMS: " + str(len(bad)))
    for b in bad:
        print("   " + b)
print("dry run -- nothing changed." if DRY else "done.")
