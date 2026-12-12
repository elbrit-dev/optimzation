# SYSTEM CONSOLE -- "DavidVigil_Pending report.xlsx" (8 Dec 2026, the user). Prod. Desk > System Console,
# type Python, as Administrator.
#   1) DRY = True, "Commit" unticked: only prints what it would do.  2) DRY = False, tick "Commit", Execute.
# Safe to re-run: every step skips what is already there.
#
# Made to look like the app made it -- same fields, participants and shares as a visit saved from the calendar:
#   - a NEW visit: Doctor Visit plan, Private, Completed, all day, green, the doctor's x/y, owned by the person,
#     the person an Employee participant attending Yes with a visit time ON the visit day (so "Event Backdate
#     Stamp" leaves it a normal visit, no force tick). A joint visit carries the other person as participant 2.
#   - a JOINT visit someone already logged (David's first week: his BEs Sathya / Damodaram logged the calls he
#     joined) gets David added as a participant on THAT event -- one event, one row per person, exactly like a
#     joint visit made in the app. Never a second event for the same call.
#   - SHARES: the app + "Elbrit Event Upline Share" share a new event with every seat holder above the host
#     (ABM .. RBM .. SM .. GM) and with every participant. Inserting from here, Frappe makes Administrator the
#     owner during the insert, so the server script finds no seat and shares nothing -- this script writes the
#     shares itself, by the same rule, read + write, no mail, and only the ones still missing.
#
# Sheet2 (E01355 David Vigil, ABM3-ELBR-CH-CHE, joined 02-Dec, RBM Kamal D E00499):
#   JOINS   39 visits his BEs already logged that day for the same doctor -> David added to those events.
#           03-Dec "RSM JOINT WORK": Sathya's events already carry Kamal, so they already are the 3-person call.
#   NEW      2 visits nobody logged: 03-Dec DR-3815 (RSM joint -> Kamal participant too), 04-Dec DR-60667.
#   MEETING 02-Dec "MEETING": MEETING_MODE "join" adds David to Kamal's own 02-Dec meeting EV1143158
#           ("DR.LIST CORRECTION AND AREA MAPPING, SALES REVIEW", Chennai); "own" makes David his own Other Work
#           Meeting in Chennai instead.
#   DR-46405 on 03-Dec is twice on the sheet -- once here.
# Sheet1 (October, CND Chennai):
#   NEW     14 visits missing in ERP (06 / 11 / 16-Oct, and Prabhakaran DR-30092 on 01-Oct).
#           E00212 11-Oct is a Sunday (sheet: "APP UNDER MAINTENANCE") -- made as the sheet says.
#   DONE     4 Prabhakaran 01-Oct visits saved as plans ("Open") and never marked -> Completed, attending Yes.
#   Already in ERP, nothing to do: the other 16 rows of 01-Oct.
#   NOT made: Praveen M (E00826) "Leave" 15-Oct -- his October salary slip is submitted (31 payment days), the
#           ERP refuses a leave in a paid month. HR decides (LWP recovery or nothing).

DRY = True
W = "WOULD " if DRY else ""
DESC_OCT = "Sheet upload Oct 2026"
DESC_DEC = "Sheet upload Dec 2026"
MEETING_MODE = "join"     # "join" = David in Kamal's EV1143158, "own" = David's own Other Work Meeting

# [host employee, day, doctor, [joint employees], description]
NEW_VISITS = [
    ["E01355", "2026-12-03", "DR-3815", ["E00499"], DESC_DEC],
    ["E01355", "2026-12-04", "DR-60667", [], DESC_DEC],
    ["E00717", "2026-10-06", "DR-45621", [], DESC_OCT],
    ["E00717", "2026-10-06", "DR-63403", [], DESC_OCT],
    ["E00826", "2026-10-06", "DR-4444", [], DESC_OCT],
    ["E00826", "2026-10-06", "DR-31174", [], DESC_OCT],
    ["E01238", "2026-10-01", "DR-30092", [], DESC_OCT],
    ["E01238", "2026-10-16", "DR-56718", [], DESC_OCT],
    ["E01238", "2026-10-16", "DR-56714", [], DESC_OCT],
    ["E01238", "2026-10-16", "DR-56717", [], DESC_OCT],
    ["E01238", "2026-10-16", "DR-56719", [], DESC_OCT],
    ["E01238", "2026-10-16", "DR-56713", [], DESC_OCT],
    ["E00212", "2026-10-06", "DR-63448", [], DESC_OCT],
    ["E00212", "2026-10-11", "DR-54706", [], DESC_OCT],
    ["E00212", "2026-10-11", "DR-63434", [], DESC_OCT],
    ["E00212", "2026-10-11", "DR-74753", [], DESC_OCT],
]

# [employee to add, day, doctor, existing event]  -- the event must be that doctor on that day
JOINS = [
    ["E01355", "2026-12-03", "DR-2915", "EV1144994"],     # Sathya + Kamal
    ["E01355", "2026-12-03", "DR-47401", "EV1144996"],
    ["E01355", "2026-12-03", "DR-47448", "EV1144999"],
    ["E01355", "2026-12-03", "DR-31734", "EV1145319"],
    ["E01355", "2026-12-03", "DR-11914", "EV1145737"],
    ["E01355", "2026-12-03", "DR-53734", "EV1145804"],    # Sathya alone (sheet: no RSM remark either)
    ["E01355", "2026-12-03", "DR-46406", "EV1146592"],
    ["E01355", "2026-12-03", "DR-46405", "EV1146588"],
    ["E01355", "2026-12-04", "DR-2907", "EV1147642"],     # Sathya
    ["E01355", "2026-12-04", "DR-3857", "EV1147651"],
    ["E01355", "2026-12-04", "DR-48090", "EV1147653"],
    ["E01355", "2026-12-04", "DR-47410", "EV1147652"],
    ["E01355", "2026-12-04", "DR-4462", "EV1148551"],
    ["E01355", "2026-12-04", "DR-47422", "EV1148759"],
    ["E01355", "2026-12-04", "DR-62137", "EV1149234"],
    ["E01355", "2026-12-04", "DR-79333", "EV1149268"],
    ["E01355", "2026-12-04", "DR-42753", "EV1149348"],
    ["E01355", "2026-12-05", "DR-2890", "EV1150052"],     # Sathya
    ["E01355", "2026-12-05", "DR-2885", "EV1150054"],
    ["E01355", "2026-12-05", "DR-2902", "EV1150070"],
    ["E01355", "2026-12-05", "DR-47840", "EV1150053"],
    ["E01355", "2026-12-05", "DR-47414", "EV1150069"],
    ["E01355", "2026-12-05", "DR-47851", "EV1150884"],
    ["E01355", "2026-12-05", "DR-47417", "EV1151418"],
    ["E01355", "2026-12-05", "DR-2859", "EV1151455"],
    ["E01355", "2026-12-05", "DR-2867", "EV1151322"],
    ["E01355", "2026-12-07", "DR-4933", "EV1152224"],     # Damodaram
    ["E01355", "2026-12-07", "DR-57739", "EV1152520"],
    ["E01355", "2026-12-07", "DR-58357", "EV1152688"],
    ["E01355", "2026-12-07", "DR-20854", "EV1152744"],
    ["E01355", "2026-12-07", "DR-79326", "EV1152840"],
    ["E01355", "2026-12-07", "DR-58339", "EV1152997"],
    ["E01355", "2026-12-07", "DR-60642", "EV1153719"],
    ["E01355", "2026-12-07", "DR-2769", "EV1153904"],
    ["E01355", "2026-12-08", "DR-36989", "EV1154799"],    # Damodaram
    ["E01355", "2026-12-08", "DR-5904", "EV1155018"],
    ["E01355", "2026-12-08", "DR-44408", "EV1155425"],
    ["E01355", "2026-12-08", "DR-43463", "EV1155541"],
    ["E01355", "2026-12-08", "DR-20616", "EV1155629"],
]

# [employee, day, doctor, event] -- own visit saved as a plan, to mark visited
COMPLETE = [
    ["E01238", "2026-10-01", "DR-63358", "EV291890"],
    ["E01238", "2026-10-01", "DR-58422", "EV291893"],
    ["E01238", "2026-10-01", "DR-3828", "EV291894"],
    ["E01238", "2026-10-01", "DR-2811", "EV292260"],
]

MEETING_JOIN = ["E01355", "2026-12-02", "EV1143158"]
# [employee, day, Other type, subject, Meeting Location, HQ Territory]
MEETING_OWN = ["E01355", "2026-12-02", "Meeting", "MEETING", "Chennai", "HQ-Chennai"]

# safe_exec: no import, no tuple unpacking, no underscore names, no def -- everything inline.

# ---- people: seat, manager seat, dept, HQ, user, and everyone above them (the share list) ----
emps = []
for r in NEW_VISITS + JOINS + COMPLETE:
    if r[0] not in emps:
        emps.append(r[0])
for r in NEW_VISITS:
    for j in r[3]:
        if j not in emps:
            emps.append(j)
if MEETING_JOIN[0] not in emps:
    emps.append(MEETING_JOIN[0])

EMP = {}
bad = []
for e in emps:
    x = frappe.db.get_value("Employee", e, ["employee_name", "custom_role_profile", "reports_to", "user_id", "company_email", "status"], as_dict=True)
    if not x:
        bad.append("employee " + e + " not found")
        continue
    x.user = x.user_id or x.company_email
    if not x.user or not frappe.db.get_value("User", x.user, "enabled"):
        bad.append("employee " + e + " " + str(x.employee_name) + ": no enabled user (" + str(x.user) + ")")
    rp = frappe.db.get_value("Role Profile", x.custom_role_profile, ["custom_department", "custom_territory", "parent_role_profile"], as_dict=True) if x.custom_role_profile else None
    x.seat = x.custom_role_profile
    x.dept = rp.custom_department if rp else None
    x.hq = rp.custom_territory if rp else None
    x.pseat = rp.parent_role_profile if rp else None
    # the whole chain above the seat: ERP shares up to the SM, the app above it (GM) -- together, all of it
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
    x.up = up
    EMP[e] = x

print("share chains:")
for e in emps:
    if EMP.get(e):
        print("   " + e + " " + str(EMP[e].employee_name) + " (" + str(EMP[e].seat) + ") -> " + ", ".join(EMP[e].up))
print("")

made = {"visit": 0, "join": 0, "complete": 0, "meeting": 0, "share": 0}
skip = []
touched = []      # [event name, owner user, [share users]]

VQ = ("select ev.name from `tabEvent` ev join `tabEvent Participants` p on p.parent = ev.name "
      "where p.reference_doctype = 'Employee' and p.reference_docname = %s and date(ev.starts_on) = %s "
      "and ev.event_category = 'Doctor Visit plan' and ev.custom_doctor = %s")

# ---- 1. new visits ----
for v in NEW_VISITS:
    x = EMP.get(v[0])
    l = frappe.db.get_value("Lead", v[2], ["lead_name", "custom_latitude", "custom_longitude"], as_dict=True)
    if not x or not x.seat or not x.user:
        bad.append("visit " + v[0] + " " + v[1] + ": employee / seat / user missing")
        continue
    if not l:
        bad.append("visit " + v[0] + " " + v[1] + ": doctor " + v[2] + " not found")
        continue
    have = frappe.db.sql(VQ, [v[0], v[1], v[2]])
    if have:
        skip.append("visit " + v[0] + " " + v[1] + " " + v[2] + " (already " + have[0][0] + ")")
        continue
    vt = v[1] + " 12:00:00"
    parts = [{"reference_doctype": "Employee", "reference_docname": v[0], "email": x.user, "custom_role_profile": x.seat,
              "attending": "Yes", "custom_visit_time": vt}]
    shares = list(x.up)
    jn = []
    for j in v[3]:
        y = EMP.get(j)
        if not y:
            continue
        parts.append({"reference_doctype": "Employee", "reference_docname": j, "email": y.user, "custom_role_profile": y.seat,
                      "attending": "Yes", "custom_visit_time": vt})
        jn.append(str(y.employee_name))
        if y.user and y.user != x.user and y.user not in shares:
            shares.append(y.user)
    nm = (l.lead_name or "").strip()
    if nm[:3].lower() == "dr ":
        nm = nm[3:]
    doc = {"doctype": "Event", "subject": "Dr" + nm.replace(" ", "") + "-Visit-" + (x.dept or "").replace(" - ELPL", "").replace(" ", ""),
           "event_category": "Doctor Visit plan", "event_type": "Private", "color": "#16A34A",
           "starts_on": v[1] + " 00:00:00", "ends_on": vt, "status": "Completed", "all_day": 1,
           "custom_role_profile": x.seat, "custom_reporting_to": x.pseat, "custom_department": x.dept,
           "custom_reporting_emp": x.reports_to, "custom_hq": x.hq, "custom_employee_id": v[0], "custom_doctor": v[2],
           "custom_latitude": str(l.custom_latitude) if l.custom_latitude else None,
           "custom_longitude": str(l.custom_longitude) if l.custom_longitude else None,
           "description": v[4], "sync_with_google_calendar": 0, "event_participants": parts}
    print("   " + W + "visit  " + v[0] + " " + str(x.employee_name) + "  " + v[1] + "  " + v[2] + " " + str(l.lead_name)
          + ("  + joint " + ", ".join(jn) if jn else ""))
    made["visit"] = made["visit"] + 1
    if not DRY:
        ev = frappe.get_doc(doc)
        ev.insert(ignore_permissions=True)
        frappe.db.set_value("Event", ev.name, "owner", x.user, update_modified=False)
        for p in ev.event_participants:
            frappe.db.set_value("Event Participants", p.name, "owner", x.user, update_modified=False)
        touched.append([ev.name, x.user, shares])
    else:
        touched.append(["(new " + v[2] + " " + v[1] + ")", x.user, shares])

# ---- 2. joint visits already logged: add the person to that event ----
for j in JOINS:
    x = EMP.get(j[0])
    if not x or not x.user:
        bad.append("join " + j[0] + " " + j[3] + ": employee / user missing")
        continue
    if not frappe.db.exists("Event", j[3]):
        bad.append("join " + j[0] + " " + j[1] + " " + j[2] + ": event " + j[3] + " not found")
        continue
    ev = frappe.get_doc("Event", j[3])
    if ev.custom_doctor != j[2] or str(ev.starts_on)[:10] != j[1] or ev.event_category != "Doctor Visit plan":
        bad.append("join " + j[3] + ": is " + str(ev.custom_doctor) + " on " + str(ev.starts_on)[:10] + ", sheet says " + j[2] + " on " + j[1])
        continue
    # only the person added: the app shared the event with the others when it was saved, and an old address
    # left on a participant row may be a login ERP has since handed to someone else
    shares = [x.user] if x.user.lower() != (ev.owner or "").lower() else []
    if [p for p in ev.event_participants if p.reference_doctype == "Employee" and p.reference_docname == j[0]]:
        skip.append("join " + j[0] + " " + j[1] + " " + j[2] + " (already in " + j[3] + ")")
        touched.append([ev.name, ev.owner, shares])
        continue
    host = [p for p in ev.event_participants if p.reference_doctype == "Employee" and p.reference_docname == ev.custom_employee_id]
    hv = str(host[0].custom_visit_time or "") if host else ""
    vt = hv[:19] if hv[:10] == j[1] else j[1] + " 12:00:00"
    others = [str(p.reference_docname) for p in ev.event_participants if p.reference_doctype == "Employee"]
    print("   " + W + "join   " + j[0] + " " + str(x.employee_name) + "  " + j[1] + "  " + j[2] + "  -> " + j[3]
          + " (with " + ", ".join(others) + ")")
    made["join"] = made["join"] + 1
    if not DRY:
        ev.append("event_participants", {"reference_doctype": "Employee", "reference_docname": j[0], "email": x.user,
                                         "custom_role_profile": x.seat, "attending": "Yes", "custom_visit_time": vt})
        ev.save(ignore_permissions=True)
        for p in ev.event_participants:
            if p.reference_docname == j[0]:
                frappe.db.set_value("Event Participants", p.name, "owner", ev.owner, update_modified=False)
    touched.append([ev.name, ev.owner, shares])

# ---- 3. own visits saved as plans: mark visited ----
for c in COMPLETE:
    x = EMP.get(c[0])
    if not x or not frappe.db.exists("Event", c[3]):
        bad.append("complete " + c[0] + " " + c[3] + ": employee / event missing")
        continue
    ev = frappe.get_doc("Event", c[3])
    if ev.custom_doctor != c[2] or str(ev.starts_on)[:10] != c[1] or ev.custom_employee_id != c[0]:
        bad.append("complete " + c[3] + ": is " + str(ev.custom_employee_id) + " " + str(ev.custom_doctor) + " on " + str(ev.starts_on)[:10])
        continue
    shares = list(x.up)
    for p in ev.event_participants:
        if p.reference_doctype == "Employee" and p.email and p.email.lower() != (ev.owner or "").lower() and p.email not in shares:
            shares.append(p.email)
    me = [p for p in ev.event_participants if p.reference_doctype == "Employee" and p.reference_docname == c[0]]
    if ev.status == "Completed" and me and str(me[0].attending or "") == "Yes":
        skip.append("complete " + c[3] + " (already Completed)")
        touched.append([ev.name, ev.owner, shares])
        continue
    print("   " + W + "done   " + c[0] + " " + str(x.employee_name) + "  " + c[1] + "  " + c[2] + "  " + c[3] + " " + str(ev.status) + " -> Completed")
    made["complete"] = made["complete"] + 1
    if not DRY:
        ev.status = "Completed"
        for p in me:
            p.attending = "Yes"
            if not p.custom_visit_time or str(p.custom_visit_time)[:10] != c[1]:
                p.custom_visit_time = c[1] + " 12:00:00"
        ev.save(ignore_permissions=True)
    touched.append([ev.name, ev.owner, shares])

# ---- 4. the 02-Dec meeting ----
x = EMP.get(MEETING_JOIN[0])
if MEETING_MODE == "join" and x:
    mv = frappe.get_doc("Event", MEETING_JOIN[2]) if frappe.db.exists("Event", MEETING_JOIN[2]) else None
    if not mv or str(mv.starts_on)[:10] != MEETING_JOIN[1]:
        bad.append("meeting " + MEETING_JOIN[2] + " missing or not on " + MEETING_JOIN[1])
    else:
        shares = [x.user]          # only David (see the joins)
        if [p for p in mv.event_participants if p.reference_doctype == "Employee" and p.reference_docname == MEETING_JOIN[0]]:
            skip.append("meeting " + MEETING_JOIN[0] + " already in " + MEETING_JOIN[2])
        else:
            print("   " + W + "meet   " + MEETING_JOIN[0] + " " + str(x.employee_name) + "  " + MEETING_JOIN[1] + "  -> " + mv.name + " " + str(mv.subject) + " (" + str(mv.owner) + ")")
            made["meeting"] = made["meeting"] + 1
            if not DRY:
                mv.append("event_participants", {"reference_doctype": "Employee", "reference_docname": MEETING_JOIN[0], "email": x.user,
                                                 "custom_role_profile": x.seat, "attending": "Yes"})
                mv.save(ignore_permissions=True)
                for p in mv.event_participants:
                    if p.reference_docname == MEETING_JOIN[0]:
                        frappe.db.set_value("Event Participants", p.name, "owner", mv.owner, update_modified=False)
        touched.append([mv.name, mv.owner, shares])
elif MEETING_MODE == "own" and x:
    o = MEETING_OWN
    have = frappe.db.sql("select ev.name from `tabEvent` ev join `tabEvent Participants` p on p.parent = ev.name "
                         "where p.reference_doctype = 'Employee' and p.reference_docname = %s and date(ev.starts_on) = %s "
                         "and ev.event_category = 'Other' and ev.custom_other_type = %s", [o[0], o[1], o[2]])
    if have:
        skip.append("meeting " + o[0] + " " + o[1] + " (already " + have[0][0] + ")")
    else:
        print("   " + W + "other  " + o[0] + " " + str(x.employee_name) + "  " + o[1] + "  " + o[2] + ": " + o[3] + " @ " + o[4])
        made["meeting"] = made["meeting"] + 1
        doc = {"doctype": "Event", "subject": o[3], "event_category": "Other", "custom_other_type": o[2],
               "event_type": "Public", "color": "#2563EB", "starts_on": o[1] + " 00:00:00", "status": "Completed", "all_day": 1,
               "custom_meeting_location": o[4], "custom_role_profile": x.seat, "custom_reporting_to": x.pseat,
               "custom_department": x.dept, "custom_reporting_emp": x.reports_to, "custom_employee_id": o[0],
               "custom_hq_territory": o[5], "description": DESC_DEC, "sync_with_google_calendar": 0,
               "event_participants": [{"reference_doctype": "Employee", "reference_docname": o[0], "email": x.user,
                                       "custom_role_profile": x.seat, "attending": "Yes"}]}
        if not DRY:
            ev = frappe.get_doc(doc)
            ev.insert(ignore_permissions=True)
            frappe.db.set_value("Event", ev.name, "owner", x.user, update_modified=False)
            for p in ev.event_participants:
                frappe.db.set_value("Event Participants", p.name, "owner", x.user, update_modified=False)
            touched.append([ev.name, x.user, list(x.up)])
        else:
            touched.append(["(new meeting " + o[1] + ")", x.user, list(x.up)])

# ---- 5. shares: the ones still missing, owned by the event's owner, as the app writes them ----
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
print(W + "make: " + str(made["visit"]) + " new visits, " + str(made["join"]) + " joins, " + str(made["complete"])
      + " marked visited, " + str(made["meeting"]) + " meeting, " + str(made["share"]) + " shares")
print("not made: Praveen M E00826 leave 15-Oct -- October salary already submitted (HR decides)")
if skip:
    print("skipped (already in ERP): " + str(len(skip)))
    for s in skip:
        print("   " + s)
if bad:
    print("PROBLEMS: " + str(len(bad)))
    for b in bad:
        print("   " + b)
print("dry run -- nothing changed." if DRY else "done.")
