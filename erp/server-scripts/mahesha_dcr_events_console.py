# SYSTEM CONSOLE -- "DCR of Mahesha L (1).xlsx" (9 Dec 2026, the user). Prod. Desk > System Console,
# type Python, as Administrator.
#   1) DRY = True, "Commit" unticked: only prints what it would do.  2) DRY = False, tick "Commit", Execute.
# Safe to re-run: every step skips what is already there.
#
# E01357 Mahesha L, BE21-AURA-KA-KOL (HQ-Kolar), joined 03-Dec, ABM Mahaboob E01335. Sheet reason for every
# row: "EMP ID NOT CREAT" -- no login/seat/doctor list yet, so 03..09-Dec was never reported in the app.
# Same shape as davidvigil_pending_events_console.py: Doctor Visit plan, Private, Completed, all day, green,
# owned by Mahesha, Mahesha an Employee participant attending Yes with a visit time ON the day, DocShares to
# every seat holder up his chain (ABM .. GM), tag "Sheet upload Dec 2026".
#
# Doctors: Mahesha's own list on his seat (DR-82989..DR-83087, made 09-Dec). The sheet's codes 82413..82423
# are the older Kolar doctors on the Bangalore seat BE1-AURA-KA-BAN (no GPS); each is mapped to the same-name
# doctor on his own list.  Keerthireddy carried Manjula's code 82990 -> DR-83006 Keerthireddy.
# Ramesh = DR-83038 (Srinivaspur, with the rest of those days' Srinivaspur doctors), not DR-83085 (Malur).
# JOINS: 09-Dec Shivu + Shariff were already logged by Mahaboob (EV1157672 / EV1157676) -> Mahesha added there.
# NOT made: Sandeep (04, 07, 09-Dec) and Rajesh (09-Dec) -- no such doctor in Kolar in ERP.

DRY = True
W = "WOULD " if DRY else ""
DESC = "Sheet upload Dec 2026"
EMPL = "E01357"

# [day, doctor]
NEW_VISITS = [
    ["2026-12-03", "DR-83017"],   # Ashween   (sheet 82415)
    ["2026-12-03", "DR-82991"],   # Shalini   (sheet 82416)
    ["2026-12-03", "DR-83022"],   # Shantha   (sheet 82420)
    ["2026-12-03", "DR-83032"],   # Suma
    ["2026-12-03", "DR-83005"],   # Umadevi
    ["2026-12-03", "DR-83016"],   # Sagar
    ["2026-12-04", "DR-83038"],   # Ramesh
    ["2026-12-04", "DR-83046"],   # Shivu
    ["2026-12-04", "DR-83041"],   # Venkatachala
    ["2026-12-04", "DR-83039"],   # Chaithrashree
    ["2026-12-04", "DR-83044"],   # Kiran
    ["2026-12-04", "DR-83043"],   # Manjunath TL
    ["2026-12-05", "DR-82989"],   # Prabhakar Reddy (sheet 82418)
    ["2026-12-05", "DR-82990"],   # Manjula
    ["2026-12-05", "DR-82991"],   # Shalini   (sheet 82416)
    ["2026-12-05", "DR-83017"],   # Ashween   (sheet 82415)
    ["2026-12-05", "DR-83003"],   # Ranjith   (sheet 82413)
    ["2026-12-05", "DR-83006"],   # Keerthireddy (sheet 82990 = Manjula's code)
    ["2026-12-05", "DR-83022"],   # Shantha   (sheet 82420)
    ["2026-12-05", "DR-83002"],   # Amruth
    ["2026-12-05", "DR-83000"],   # Badrinath
    ["2026-12-05", "DR-83011"],   # Guna Prakash (sheet 82414)
    ["2026-12-07", "DR-83038"],   # Ramesh
    ["2026-12-07", "DR-83039"],   # Chaithrashree
    ["2026-12-08", "DR-83027"],   # Anand
    ["2026-12-08", "DR-82989"],   # Prabhakar Reddy (sheet 82418)
    ["2026-12-08", "DR-83013"],   # Manjula   (sheet 82419) -> Manjula M V, the other Manjula on his list
    ["2026-12-08", "DR-83005"],   # Umadevi
    ["2026-12-08", "DR-83032"],   # Suma
    ["2026-12-08", "DR-82991"],   # Shalini   (sheet 82416)
    ["2026-12-08", "DR-83017"],   # Ashween   (sheet 82415)
    ["2026-12-08", "DR-83001"],   # Manohar   (sheet 82423)
    ["2026-12-08", "DR-83002"],   # Amruth
    ["2026-12-09", "DR-83038"],   # Ramesh
    ["2026-12-09", "DR-83039"],   # Chaithrashree
    ["2026-12-09", "DR-83041"],   # Venkatachala
    ["2026-12-09", "DR-83044"],   # Kiran
]

# [day, doctor, existing event] -- a call Mahaboob already logged that day
JOINS = [
    ["2026-12-09", "DR-83046", "EV1157672"],   # Shivu
    ["2026-12-09", "DR-83045", "EV1157676"],   # Shariff
]

# a doctor's x/y goes on the event only when it is really in Kolar district (some new doctors carry a
# placeholder point in Chhattisgarh)
LAT = [12.6, 13.8]
LNG = [77.7, 78.7]

# safe_exec: no import, no tuple unpacking, no underscore names, no def -- everything inline.
bad = []
x = frappe.db.get_value("Employee", EMPL, ["employee_name", "custom_role_profile", "reports_to", "user_id", "company_email", "status"], as_dict=True)
x.user = x.user_id or x.company_email
if not x.user or not frappe.db.get_value("User", x.user, "enabled"):
    bad.append("no enabled user for " + EMPL + " (" + str(x.user) + ")")
rp = frappe.db.get_value("Role Profile", x.custom_role_profile, ["custom_department", "custom_territory", "parent_role_profile"], as_dict=True)
x.seat = x.custom_role_profile
x.dept = rp.custom_department
x.hq = rp.custom_territory
x.pseat = rp.parent_role_profile
chain = []
at = x.pseat
for step in range(20):
    if not at or at in chain or at == x.seat:
        break
    chain.append(at)
    at = frappe.db.get_value("Role Profile", at, "parent_role_profile")
up = []
if chain:
    for p in frappe.get_all("Employee", filters={"status": "Active", "custom_role_profile": ["in", chain]}, fields=["user_id", "company_email"]):
        u = p.user_id or p.company_email
        if u and u.lower() != (x.user or "").lower() and u not in up and frappe.db.get_value("User", u, "enabled"):
            up.append(u)
print(EMPL + " " + str(x.employee_name) + " (" + str(x.seat) + ", " + str(x.hq) + ", " + str(x.user) + ")")
print("   chain " + " > ".join(chain))
print("   share " + ", ".join(up))
print("")

made = {"visit": 0, "join": 0, "share": 0}
skip = []
touched = []

VQ = ("select ev.name from `tabEvent` ev join `tabEvent Participants` p on p.parent = ev.name "
      "where p.reference_doctype = 'Employee' and p.reference_docname = %s and date(ev.starts_on) = %s "
      "and ev.event_category = 'Doctor Visit plan' and ev.custom_doctor = %s")
# someone else's call on that doctor that day -> a join, not a second event
OQ = ("select name, custom_employee_id from `tabEvent` where date(starts_on) = %s and event_category = 'Doctor Visit plan' "
      "and custom_doctor = %s and status != 'Cancelled'")

seen = {}
for v in NEW_VISITS:
    k = v[0] + v[1]
    if seen.get(k):
        bad.append("visit " + v[0] + " " + v[1] + " twice in the list")
        continue
    seen[k] = 1
    if not x.seat or not x.user:
        break
    l = frappe.db.get_value("Lead", v[1], ["lead_name", "custom_latitude", "custom_longitude"], as_dict=True)
    if not l:
        bad.append("visit " + v[0] + ": doctor " + v[1] + " not found")
        continue
    have = frappe.db.sql(VQ, [EMPL, v[0], v[1]])
    if have:
        skip.append("visit " + v[0] + " " + v[1] + " (already " + have[0][0] + ")")
        continue
    other = frappe.db.sql(OQ, [v[0], v[1]])
    if other:
        bad.append("visit " + v[0] + " " + v[1] + " " + str(l.lead_name) + ": already logged by " + str(other[0][1]) + " in " + other[0][0] + " -- make it a join")
        continue
    vt = v[0] + " 12:00:00"
    la = l.custom_latitude or 0
    lo = l.custom_longitude or 0
    inbox = la >= LAT[0] and la <= LAT[1] and lo >= LNG[0] and lo <= LNG[1]
    nm = (l.lead_name or "").strip()
    if nm[:3].lower() == "dr ":
        nm = nm[3:]
    doc = {"doctype": "Event", "subject": "Dr" + nm.replace(" ", "") + "-Visit-" + (x.dept or "").replace(" - ELPL", "").replace(" ", ""),
           "event_category": "Doctor Visit plan", "event_type": "Private", "color": "#16A34A",
           "starts_on": v[0] + " 00:00:00", "ends_on": vt, "status": "Completed", "all_day": 1,
           "custom_role_profile": x.seat, "custom_reporting_to": x.pseat, "custom_department": x.dept,
           "custom_reporting_emp": x.reports_to, "custom_hq": x.hq, "custom_employee_id": EMPL, "custom_doctor": v[1],
           "custom_latitude": str(la) if inbox else None, "custom_longitude": str(lo) if inbox else None,
           "description": DESC, "sync_with_google_calendar": 0,
           "event_participants": [{"reference_doctype": "Employee", "reference_docname": EMPL, "email": x.user,
                                   "custom_role_profile": x.seat, "attending": "Yes", "custom_visit_time": vt}]}
    print("   " + W + "visit  " + v[0] + "  " + v[1] + " " + str(l.lead_name) + ("" if inbox else "  (no x/y)"))
    made["visit"] = made["visit"] + 1
    if not DRY:
        ev = frappe.get_doc(doc)
        ev.insert(ignore_permissions=True)
        frappe.db.set_value("Event", ev.name, "owner", x.user, update_modified=False)
        for p in ev.event_participants:
            frappe.db.set_value("Event Participants", p.name, "owner", x.user, update_modified=False)
        touched.append([ev.name, x.user, list(up)])
    else:
        touched.append(["(new " + v[1] + " " + v[0] + ")", x.user, list(up)])

for j in JOINS:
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

print("")
print("shares:")
for t in touched:
    have = {}
    if not t[0].startswith("("):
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
print(W + "make: " + str(made["visit"]) + " new visits, " + str(made["join"]) + " joins, " + str(made["share"]) + " shares")
print("not made: Sandeep 04/07/09-Dec, Rajesh 09-Dec -- not in ERP")
if skip:
    print("skipped (already in ERP): " + str(len(skip)))
    for s in skip:
        print("   " + s)
if bad:
    print("PROBLEMS: " + str(len(bad)))
    for b in bad:
        print("   " + b)
print("dry run -- nothing changed." if DRY else "done.")
