# Server Script "Field Non-Reported Day API" -- type API, method field_nonreport_day
# (19 Nov 2026; manager approval 21 Nov 2026).
#
# The planner's "Non-reported days" card: a working day the Field Expense build
# found nothing paid on -- NON-Reported (no visit, no other work), or only work
# with no HQ (a meeting nobody gave an HQ, 21 Nov 2026) -- the rep says what they
# did, and it goes to their MANAGER to approve (was: a Task for the admin team to
# key in by hand).
#
#   Who approves   SALES seats (11 Dec 2026, as leave approval): the IMMEDIATE higher-up --
#                  the rep's parent seat (BE -> ABM, ABM/KAM -> RBM, RBM -> SM, SM/ZSM -> GM,
#                  GM -> CEO), never above the GM (it skipped one level from 8 Dec).
#                  Other seats: the rep's direct parent seat (Role Profile.parent_role_profile);
#                  a seat with no real holder (none, "Vacant...", Left, a disabled
#                  login) passes it up to the next seat that has one. No seat ->
#                  the first real person up Employee.reports_to. Worked out LIVE on
#                  every call, nothing stored, so a seat changing hands is seen at once.
#   Escalation     the next real person above the approver, once the request has
#                  waited ESCALATE_AFTER_DAYS days. A System Manager may decide any (IT unblocking).
#   On Approve     the events are made in the rep's name (owner = the rep, shared up
#                  his line like the planner's own): one Doctor Visit per doctor,
#                  the Meeting / Other Work; an HQ-less meeting of his gets the HQ
#                  written on it. The Task is Completed, and the engine service
#                  (API Settings fx_engine_url) re-runs the month and saves the days
#                  that changed. On Reject (a note needed) the Task is Cancelled.
#
# Called with the caller's OWN token (reps and managers have no Task rights --
# this script reads with get_all and writes with ignore_permissions):
#
#   action=raise    date, entries (JSON, 1..10), each one of
#       { type: "doctor_visit", hq, doctors: [lead, ...] (1..80), note }
#       { type: "meeting", hq, title, note }
#       { type: "other", other_type: Admin Day | Chemist Day | Conference, hq, title, note }
#       { type: "meeting_hq", event, hq }      an HQ-less meeting of his: the HQ to give it
#     -> { ok, task }
#   action=list     from, to                    the caller's own requests
#     -> { tasks: [task] }
#   action=hqless   date                        the caller's HQ-less meetings that day
#     -> { events: [{ name, type, subject }] }
#   action=route    [employee: System Manager only]   who approves -> { approver_names, approver_seat, escalation_names, escalation_seat }
#   action=queue                                 requests the caller may decide + the last 30 days decided
#     -> { pending: [task], recent: [task], approver: bool }
#   action=decide   name, decision (Approve | Reject), note
#     -> { ok, task, events: [names], recalc }
#
# PLANNER BLOCK + APP LOCK (3 Dec 2026, the owner):
#   A REJECTED day is LOP -- final: it can't be sent again, it doesn't block the
#   Planner and it doesn't count toward the lock.
#   The running month's days are worked out LIVE here (the month's Field Expense
#   Days are not saved until it is pulled): a past working day -- not on the
#   rep's holiday list, no Attendance On Leave / Absent, no Open or Approved
#   leave application, on or after joining -- with no Completed doctor visit
#   and no other-work event is NOT REPORTED. Only the field roster (branch
#   ROSTER_BRANCH, designation not in ROSTER_EXCLUDE), as the Field Expense build,
#   AND sales below the GM: department LOCK_DEPT ("Sales") or one of its descendants,
#   or LOCK_DEPTS_ALSO ("Sales - ELPL", the SMs / ZSMs); never LOCK_EXCLUDE (the GM).
#   Any not-sent day blocks the rep's Planner (the app). LOCK_AT not-sent working
#   days IN A ROW (holidays, offs and leave skipped; a reported, sent, approved
#   or LOP day breaks the run) lock the whole app until the HR team unlocks it on
#   the rep's reason (a Task "App lock · ..." in the same project).
#
#   action=status  [employee: System Manager only]   the caller's running month
#     -> { field, month, today, lock_at, run, locked, unlocked_until, days: [{ date, state }], lock, dayoff }
#        dayoff: the DAYS OFF TO ANSWER (11 Dec 2026, the user) -- a weekly off / holiday / leave from
#        DAYOFF_FROM up to yesterday whose last working day before it was OUTSTATION (Field Expense Day
#        OS / OS-HQ / OS-EQ), not answered yet, with no "Back to HQ" mark on that day and no
#        answer earlier in the same run of days off -- ONE question per break, on its first day
#        (17 Dec 2026: leave isn't paid, only where they went at the start matters). The Planner asks "Where were you on your day off?"
#        and stays blocked until each is answered (after the non-reported days are sent).
#        [{ date, kind, before: { date, town }, after: { date, town } | null, home }]
#   action=dayoff_answer  date, choice (stayed | home | hq), hq (a Territory, for hq)
#       counts at once, no approval (the user, 11 Dec 2026): a "Day Off" Event on that day records it
#       (17 Dec 2026, was a Task): event_category "Day Off" -- never "Other", so the day engine never
#       reads it as other work on an off day -- all day, NO participant rows (the visit-day queries
#       join Employee participants), custom_employee_id = the rep, owner Administrator (the rep can't
#       re-save it from the Planner as Other Work), the answer as JSON in <pre> in the description. "home" also puts the "Back to HQ" mark (the Event HR's
#       Back to HQ page makes) on the outstation day before, and re-prices the rep's month (engine run,
#       mode Save) -- the trip ends that evening and the journey home is paid. -> { ok, status }
#        state: none (not sent) | open (with the manager) | lop (rejected); reported days are left out
#        lock:  { name, status: waiting | unlocked | kept, reason, sent_at, until, note, by_name } | null
#   action=lock_reason  reason          the locked rep: send (or edit) the reason to HR -> status
#   action=lock_queue                   HR: open unlock requests (each with its days not reported NOW) + the last
#                                       30 days decided -> { pending, recent, hr, leave_types }
#   action=lock_decide  name, marks (JSON { date: "LOP" | "rep" | <Leave Type> }), days (1 | 3 | 7), note   HR
#       HR marks each day themselves (3 Dec 2026, the owner): LOP or a leave type -- recorded on a Completed
#       "Non-reported day" Task for the day, so it no longer blocks the Planner or counts toward the lock.
#       "rep" leaves the day for the rep to send: the app is unlocked for `days` days to do it.
#       -> { ok, request, marked: [{ date, mark, task }] }
#
#   task = { name, status, date, subject, creation, modified, completed_on, employee,
#            employee_name, entries, approver_names, escalation_names, can, decided_by,
#            decided_by_name, decision, note, events, description, replies }
#
# safe_exec: no import, no .format(), no set literals, no tuple unpacking. Names made at the
# script's top level are not seen inside a def, so the whole script is one function, main().

def main():
    PROJECT = "PROJ-2026-2027-0016"               # "Expense claim"
    PREFIX = "Non-reported day · "
    MAX_OPEN = 3
    MAX_ENTRIES = 10
    MAX_DOCTORS = 80
    OTHER_TYPES = ["Meeting", "Admin Day", "Chemist Day", "Conference"]   # Meeting joined "other work" (21 Nov 2026)
    OPEN = ["Open", "Working", "Pending Review", "Overdue"]
    MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    ESCALATE_AFTER_DAYS = 2
    VISIT_TIME = "10:00:00"
    SM_CODES = ["SM", "ZSM"]                      # the planner shares events up to the SM
    # the Planner block and the app lock (3 Dec 2026)
    ROSTER_BRANCH = "Field Sales"                 # Field Expense Input "config" roster.branch
    ROSTER_EXCLUDE = ["Associate"]                # roster.excludeDesignations
    LOCK_DEPT = "Sales"                           # the block and the lock: this department and its descendants (3 Dec 2026),
    LOCK_DEPTS_ALSO = ["Sales - ELPL"]            # + the SMs' / ZSMs' own department (not under "Sales" in the tree)
    LOCK_EXCLUDE = ["General Manager"]            # everyone below the GM -- never the GM
    LOCK_AT = 3                                   # not-sent working days in a row -> the app locks
    LOCK_PREFIX = "App lock · "
    # days off after an outstation day (11 Dec 2026, the user): asked from this date on
    DAYOFF_FROM = "2026-12-01"
    DAYOFF_PREFIX = "Day off · "
    DAYOFF_CATEGORY = "Day Off"
    DAYOFF_KINDS = ["off", "holiday", "leave"]
    DAYOFF_AWAY = ["OS", "OS-HQ", "OS-EQ"]
    HR_DEPTS = ["HR - ELPL"]                      # who unlocks: these designations in these departments
    HR_DESIGNATIONS = ["Senior HR Manager", "HR Manager", "HR Executive"]
    UNLOCK_DAYS = [1, 3, 7]
    # the leave rule's sales seats and CEO seats (8 Dec 2026: skip-level approval for sales)
    SALES_CODES = ["BE", "TL", "KAM", "ABM", "RBM", "SRBM", "DEPUTY RBM", "DRBM", "SM", "ZSM", "GM"]
    CEO_SEATS = ["Admin", "CEO"]


    def nr_engine():
        S = {"parent": None, "holders": None, "emp": None, "enabled": None}

        def load():
            if S["parent"] is not None:
                return
            par = {}
            for r in frappe.get_all("Role Profile", fields=["name", "parent_role_profile"], limit_page_length=0):
                par[r.get("name")] = r.get("parent_role_profile")
            S["parent"] = par
            en = {}
            for u in frappe.get_all("User", filters={"enabled": 1}, fields=["name"], limit_page_length=0):
                en[u.get("name")] = 1
            S["enabled"] = en
            emp = {}
            hold = {}
            for e in frappe.get_all("Employee", filters={"status": "Active"},
                                    fields=["name", "employee_name", "user_id", "custom_role_profile", "reports_to", "department"],
                                    limit_page_length=0):
                emp[e.get("name")] = e
                if real(e) and e.get("custom_role_profile"):
                    hold.setdefault(e.get("custom_role_profile"), []).append(e.get("user_id"))
            S["emp"] = emp
            S["holders"] = hold

        def real(e):
            if not e:
                return False
            if (e.get("employee_name") or "")[:6].lower() == "vacant":
                return False
            return bool(e.get("user_id")) and bool(S["enabled"].get(e.get("user_id")))

        def up_held(seat):
            n = 0
            while seat and n < 25:
                if S["holders"].get(seat):
                    return seat
                seat = S["parent"].get(seat)
                n = n + 1
            return None

        def via_reports(emp_id):
            e = S["emp"].get(emp_id) or frappe.db.get_value("Employee", emp_id, ["name", "reports_to"], as_dict=True)
            cur = e.get("reports_to") if e else None
            n = 0
            while cur and n < 20:
                m = S["emp"].get(cur) or frappe.db.get_value("Employee", cur, ["name", "employee_name", "user_id", "reports_to"], as_dict=True)
                if m and real(m):
                    return m
                cur = m.get("reports_to") if m else None
                n = n + 1
            return None

        def code_of(seat):
            head = (seat or "").split("-")[0]
            out = ""
            for ch in head:
                if not ch.isdigit():
                    out = out + ch
            return out.strip().upper()

        def is_gm(seat):
            # the GM seat is "GM"; before that clean-up the GM sat on "Sales" itself
            if not seat:
                return False
            if code_of(seat) == "GM":
                return True
            return seat == "Sales" and bool(S["holders"].get("Sales"))

        def gm_seat():
            if S["holders"].get("GM"):
                return "GM"
            if S["holders"].get("Sales"):
                return "Sales"
            return "GM"

        def ceo():
            for s in CEO_SEATS:
                if S["holders"].get(s):
                    return S["holders"].get(s)
            return []

        def up_held_gm(seat):
            # the first held seat at or above `seat`, never past the GM seat
            n = 0
            while seat and n < 25:
                if S["holders"].get(seat):
                    return seat
                if is_gm(seat):
                    return seat
                seat = S["parent"].get(seat)
                n = n + 1
            return None

        def mine_out(users, me_user):
            out = []
            for u in users or []:
                if u != me_user:
                    out.append(u)
            return out

        def route(employee):
            # -> {"approvers": [users], "escalation": [users], "seat", "esc_seat"}
            # SALES (11 Dec 2026, the user: "immediate higher-up", as leave approval; it
            # skipped one level from 8 Dec): the rep's parent seat, never above the GM
            # (SM / ZSM -> GM); the GM's own days -> the CEO. Same rule as the leave
            # route ("Elbrit Leave Route Guard"). Other seats: the direct parent seat.
            load()
            e = S["emp"].get(employee) or frappe.db.get_value("Employee", employee, ["name", "custom_role_profile", "reports_to", "user_id"], as_dict=True) or {}
            me_user = e.get("user_id")
            seat = e.get("custom_role_profile")
            if seat and (code_of(seat) in SALES_CODES or is_gm(seat)) and not seat.startswith("BO-"):
                if is_gm(seat):
                    return {"approvers": mine_out(ceo(), me_user), "escalation": [], "seat": None, "esc_seat": None}
                gm = gm_seat()
                p1 = S["parent"].get(seat)
                a = (up_held_gm(p1) if p1 else None) or gm
                if is_gm(a):
                    return {"approvers": mine_out(S["holders"].get(a), me_user), "escalation": mine_out(ceo(), me_user), "seat": a, "esc_seat": None}
                esc = up_held_gm(S["parent"].get(a))
                return {"approvers": mine_out(S["holders"].get(a), me_user), "escalation": (S["holders"].get(esc) or []) if esc else [], "seat": a, "esc_seat": esc}
            if seat and S["parent"].get(seat):
                a = up_held(S["parent"].get(seat))
                if a:
                    appr = []
                    for u in S["holders"].get(a) or []:
                        if u != me_user:
                            appr.append(u)
                    esc = up_held(S["parent"].get(a))
                    return {"approvers": appr, "escalation": (S["holders"].get(esc) or []) if esc else [], "seat": a, "esc_seat": esc}
            m = via_reports(employee)
            if not m:
                return {"approvers": [], "escalation": [], "seat": None, "esc_seat": None}
            m2 = via_reports(m.get("name"))
            return {"approvers": [m.get("user_id")], "escalation": [m2.get("user_id")] if m2 else [], "seat": None, "esc_seat": None}

        def can(user, applicant_user, rt, raised_on, today):
            if user == "Administrator":
                return "override"
            if not user or user == applicant_user:
                return None
            if user in rt.get("approvers"):
                return "approver"
            if user in rt.get("escalation"):
                if frappe.utils.date_diff(today, str(raised_on)[:10]) >= ESCALATE_AFTER_DAYS:
                    return "escalation"
            # IT can unblock a stuck request (a System Manager), never their own
            if frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": "System Manager"}):
                return "override"
            return None

        def names(users):
            load()
            out = []
            for x in S["emp"].values():
                if x.get("user_id") in users and x.get("employee_name") not in out:
                    out.append(x.get("employee_name"))
            return ", ".join(out) if out else ", ".join(users)

        def upline(employee):
            # the users above the rep up to and including the SM seat (as "Elbrit Event Upline Share")
            load()
            e = S["emp"].get(employee) or {}
            seat = S["parent"].get(e.get("custom_role_profile") or "")
            out = []
            n = 0
            while seat and n < 25:
                for u in S["holders"].get(seat) or []:
                    if u not in out:
                        out.append(u)
                head = (seat or "").split("-")[0]
                code = ""
                for ch in head:
                    if not ch.isdigit():
                        code = code + ch
                if code.strip().upper() in SM_CODES:
                    break
                seat = S["parent"].get(seat)
                n = n + 1
            return out

        return {"route": route, "can": can, "names": names, "upline": upline, "emp": lambda x: (load() or S["emp"].get(x))}


    NR = nr_engine()


    def esc(s):
        return str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


    def iso(s):
        s = str(s or "")[:10]
        if len(s) == 10 and s[4] == "-" and s[7] == "-" and s[:4].isdigit() and s[5:7].isdigit() and s[8:].isdigit():
            return s
        return None


    def clean(s, n):
        return str(s or "").strip()[:n]


    def ids(v, n):
        out = []
        for x in (v or []):
            x = str(x or "").strip()[:140]
            if x and x not in out:
                out.append(x)
        return out[:n]


    def task_data(desc):
        # the JSON in the description's last <pre>
        s = str(desc or "")
        i = s.rfind("<pre>")
        j = s.rfind("</pre>")
        if i < 0 or j < i:
            return {}
        raw = s[i + 5:j].replace("&quot;", '"').replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
        try:
            return json.loads(raw)
        except Exception:
            return {}


    fd = frappe.form_dict
    action = str(fd.get("action") or "list")
    user = frappe.session.user
    if not user or user == "Guest":
        frappe.throw("Please log in", frappe.PermissionError)
    today = frappe.utils.today()
    emp = frappe.db.get_value("Employee", {"user_id": user, "status": "Active"}, ["name", "employee_name", "custom_role_profile", "reports_to", "department"], as_dict=True)

    TASK_FIELDS = ["name", "status", "subject", "exp_start_date", "creation", "modified", "completed_on", "completed_by", "description", "owner"]


    def shape(r, replies, me):
        d = task_data(r.description)
        rt = NR["route"](d.get("employee"))
        ae = NR["emp"](d.get("employee")) or frappe.db.get_value("Employee", d.get("employee") or "-", ["user_id"], as_dict=True)
        applicant = ae.get("user_id") if ae else r.owner
        who = NR["can"](me, applicant, rt, r.creation, today) if r.status in OPEN else None
        dec = d.get("decision") or {}
        return {"name": r.name, "status": r.status, "date": str(r.exp_start_date), "subject": r.subject,
                "creation": str(r.creation), "modified": str(r.modified),
                "completed_on": str(r.completed_on) if r.completed_on else None,
                "employee": d.get("employee"), "employee_name": d.get("employee_name"),
                "entries": d.get("entries") or [],
                "approver_names": NR["names"](rt.get("approvers")), "escalation_names": NR["names"](rt.get("escalation")) if rt.get("escalation") else "",
                "can": who, "lop": 1 if r.status == "Cancelled" else 0, "decision": dec.get("decision"), "decided_by": dec.get("by"), "decided_by_name": dec.get("by_name"),
                "note": dec.get("note"), "events": dec.get("events") or [],
                "description": r.description, "replies": replies.get(r.name, [])}


    def replies_of(names):
        out = {}
        if not names:
            return out
        for c in frappe.get_all("Comment", filters={"reference_doctype": "Task", "reference_name": ["in", names], "comment_type": "Comment"},
                                fields=["reference_name", "content", "comment_by", "comment_email", "owner", "creation"],
                                order_by="creation asc", limit_page_length=1000):
            out.setdefault(c.reference_name, []).append({"by": c.comment_by or c.comment_email or c.owner,
                                                         "mine": (c.comment_email or c.owner) == user,
                                                         "at": str(c.creation), "content": c.content})
        return out


    def hqless_events(emp_id, day):
        return frappe.get_all("Event", filters={"event_category": "Other", "custom_employee_id": emp_id,
                                                "starts_on": ["between", [day + " 00:00:00", day + " 23:59:59"]],
                                                "custom_hq_territory": ["in", ["", None]], "status": ["!=", "Cancelled"]},
                              fields=["name", "custom_other_type", "subject"], limit_page_length=20)


    def field_emp(code):
        # the field roster only: office staff are never blocked or locked
        e = frappe.db.get_value("Employee", code or "-", ["name", "employee_name", "user_id", "branch", "designation", "holiday_list",
                                                         "date_of_joining", "status", "custom_role_profile", "reports_to", "department"], as_dict=True)
        if not e or e.status != "Active":
            return None
        if (e.branch or "") != ROSTER_BRANCH or (e.designation or "") in ROSTER_EXCLUDE:
            return None
        # sales only, below the GM (the owner, 3 Dec 2026): Sales and its descendants, and "Sales - ELPL"
        if (e.designation or "") in LOCK_EXCLUDE:
            return None
        if (e.department or "") in LOCK_DEPTS_ALSO:
            return e
        top = frappe.db.get_value("Department", LOCK_DEPT, ["lft", "rgt"], as_dict=True)
        dep = frappe.db.get_value("Department", e.department, ["lft", "rgt"], as_dict=True) if e.department else None
        if not top or not dep or dep.lft < top.lft or dep.rgt > top.rgt:
            return None
        return e


    def live_days(e, month):
        # the month's past working days that are NOT reported -> [{date, state}], oldest first
        first = month + "-01"
        last = str(frappe.utils.get_last_day(first))
        yday = str(frappe.utils.add_days(today, -1))
        if yday < last:
            last = yday
        start = first
        doj = str(e.date_of_joining or "")[:10]
        if doj and doj > start:
            start = doj
        if last < start or not e.holiday_list:
            return []
        off = {}
        for h in frappe.get_all("Holiday", filters={"parent": e.holiday_list, "parenttype": "Holiday List",
                                                    "holiday_date": ["between", [start, last]]}, fields=["holiday_date"], limit_page_length=0):
            off[str(h.holiday_date)] = 1
        for a in frappe.get_all("Attendance", filters={"employee": e.name, "docstatus": ["!=", 2], "attendance_date": ["between", [start, last]],
                                                       "status": ["in", ["On Leave", "Absent"]]}, fields=["attendance_date"], limit_page_length=0):
            off[str(a.attendance_date)] = 1
        for l in frappe.get_all("Leave Application", filters={"employee": e.name, "docstatus": ["!=", 2], "status": ["in", ["Open", "Approved"]],
                                                              "from_date": ["<=", last], "to_date": [">=", start]},
                                fields=["from_date", "to_date"], limit_page_length=0):
            d = str(l.from_date)
            n = 0
            while d <= str(l.to_date) and n < 400:
                off[d] = 1
                d = str(frappe.utils.add_days(d, 1))
                n = n + 1
        worked = {}
        t0 = start + " 00:00:00"
        t1 = last + " 23:59:59"
        for r in frappe.db.sql("""select distinct date(e.starts_on) from `tabEvent` e
                join `tabEvent Participants` p on p.parent = e.name and p.parenttype = 'Event'
                where p.reference_docname = %s and e.status = 'Completed' and ifnull(e.event_category, '') != 'Other'
                  and e.starts_on between %s and %s""", (e.name, t0, t1)):
            worked[str(r[0])] = 1
        for r in frappe.db.sql("""select distinct date(e.starts_on) from `tabEvent` e
                left join `tabEvent Participants` p on p.parent = e.name and p.parenttype = 'Event'
                where e.event_category = 'Other' and e.status != 'Cancelled'
                  and (e.custom_employee_id = %s or p.reference_docname = %s)
                  and e.starts_on between %s and %s""", (e.name, e.name, t0, t1)):
            worked[str(r[0])] = 1
        tst = {}
        for t in frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", PREFIX + "%"], "exp_start_date": ["between", [start, last]],
                                                 "description": ["like", "%&quot;employee&quot;: &quot;" + e.name + "&quot;%"]},
                                fields=["exp_start_date", "status"], limit_page_length=0):
            k = str(t.exp_start_date)
            st = "open" if t.status in OPEN else ("done" if t.status == "Completed" else "lop")
            was = tst.get(k)
            if was == "open" or (was == "done" and st == "lop"):
                continue
            tst[k] = st
        out = []
        d = start
        n = 0
        while d <= last and n < 40:
            if not off.get(d) and not worked.get(d):
                st = tst.get(d) or "none"
                # approved, or marked by HR: settled -- it breaks a run like a reported day
                out.append({"date": d, "state": "reported" if st == "done" else st})
            elif not off.get(d):
                out.append({"date": d, "state": "reported"})
            d = str(frappe.utils.add_days(d, 1))
            n = n + 1
        return out


    def run_of(days):
        # the longest run of not-sent working days (reported / sent / LOP days break it)
        best = 0
        cur = 0
        for x in days:
            cur = cur + 1 if x["state"] == "none" else 0
            if cur > best:
                best = cur
        return best


    def hr_users():
        out = []
        for x in frappe.get_all("Employee", filters={"status": "Active", "department": ["in", HR_DEPTS], "designation": ["in", HR_DESIGNATIONS]},
                                fields=["user_id"], limit_page_length=0):
            if x.user_id and x.user_id not in out:
                out.append(x.user_id)
        return out


    def is_hr(u):
        if u == "Administrator" or u in hr_users():
            return True
        return bool(frappe.db.exists("Has Role", {"parent": u, "parenttype": "User", "role": "System Manager"}))


    def lock_tasks(code, month):
        return frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", LOCK_PREFIX + "%"],
                                               "exp_start_date": ["between", [month + "-01", str(frappe.utils.get_last_day(month + "-01"))]],
                                               "description": ["like", "%&quot;employee&quot;: &quot;" + code + "&quot;%"]},
                              fields=TASK_FIELDS, order_by="creation desc", limit_page_length=20)


    def lock_shape(r):
        d = task_data(r.description)
        dec = d.get("decision") or {}
        return {"name": r.name, "status": "waiting" if r.status in OPEN else ("unlocked" if r.status == "Completed" else "kept"),
                "employee": d.get("employee"), "employee_name": d.get("employee_name"), "designation": d.get("designation"),
                "manager_name": d.get("manager_name"), "month": d.get("month"), "days": d.get("days") or [], "reason": d.get("reason"),
                "sent_at": str(r.creation), "edited_at": d.get("edited_at"), "until": dec.get("until"), "unlock_days": dec.get("days"), "marks": dec.get("marks") or [],
                "note": dec.get("note"), "by_name": dec.get("by_name"), "decided_on": dec.get("on"), "history": d.get("history") or 0}


    def lop_leave(emp_row, day, leave_type, why):
        # LOP / a leave type as a real leave: an APPROVED, submitted Leave Application for the day, owned by
        # the rep -- it shows in the Planner and goes to payroll / the balance (the owner, 3 Dec 2026).
        # A month whose salary is already processed takes none (HRMS refuses it): recorded only -> None.
        if frappe.db.exists("Salary Slip", {"employee": emp_row.name, "docstatus": 1, "start_date": ["<=", day], "end_date": [">=", day]}):
            return None
        la = frappe.get_doc({"doctype": "Leave Application", "employee": emp_row.name, "leave_type": leave_type,
                             "from_date": day, "to_date": day, "half_day": 0, "posting_date": today, "status": "Open",
                             "description": why})
        la.flags.ignore_permissions = True
        la.insert(ignore_permissions=True)
        # the "Leave Approval" workflow (state field = status): Open -> Approved is its Approve step,
        # allowed to All -- a new one can't start Approved
        la.status = "Approved"
        la.flags.ignore_permissions = True
        la.submit()
        if emp_row.user_id:
            frappe.db.set_value("Leave Application", la.name, "owner", emp_row.user_id, update_modified=False)
        return la.name


    def town_of(x):
        # "HQ-Coimbatore" / "HQ Coimbatore" -> "Coimbatore"
        t = str(x or "").strip()
        if t[:3].upper() in ["HQ-", "HQ "]:
            t = t[3:].strip()
        return t


    def fed_detail(r):
        try:
            return json.loads(r.detail_json or "{}") or {}
        except Exception:
            return {}


    def dayoff_days(e):
        # the days off to answer -> [{ date, kind, before, after, home }], oldest first
        last = str(frappe.utils.add_days(today, -1))
        start = DAYOFF_FROM
        fx_lock = str(frappe.db.get_single_value("Field Expense Settings", "finalised_upto") or "")[:7]
        if fx_lock and fx_lock + "-31" >= start:
            start = str(frappe.utils.add_months(fx_lock + "-01", 1))[:10]
        if last < start:
            return []
        lo = str(frappe.utils.add_days(start, -12))
        hi = str(frappe.utils.add_days(last, 12))
        by = {}
        for r in frappe.get_all("Field Expense Day", filters={"employee": e.name, "date": ["between", [lo, hi]]},
                                fields=["date", "day_type", "kind", "detail_json"], order_by="date asc", limit_page_length=0):
            by[str(r.date)] = r
        answered = {}
        for t in frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", DAYOFF_PREFIX + "%"], "exp_start_date": ["between", [lo, hi]],
                                                 "status": ["!=", "Cancelled"],
                                                 "description": ["like", "%&quot;employee&quot;: &quot;" + e.name + "&quot;%"]},
                                fields=["exp_start_date", "description"], limit_page_length=0):
            answered[str(t.exp_start_date)] = task_data(t.description).get("choice") or "stayed"
        for ev in frappe.get_all("Event", filters={"custom_employee_id": e.name, "event_category": DAYOFF_CATEGORY, "status": ["!=", "Cancelled"],
                                                   "starts_on": ["between", [lo + " 00:00:00", hi + " 23:59:59"]]},
                                 fields=["starts_on", "description"], limit_page_length=0):
            answered[str(ev.starts_on)[:10]] = task_data(ev.description).get("choice") or "stayed"
        back = {}
        for ev in frappe.get_all("Event", filters={"custom_employee_id": e.name, "event_category": "Other", "custom_other_type": "Back to HQ",
                                                   "starts_on": ["between", [lo + " 00:00:00", hi + " 23:59:59"]]}, fields=["starts_on"], limit_page_length=0):
            back[str(ev.starts_on)[:10]] = 1
        home = town_of(frappe.db.get_value("Role Profile", e.custom_role_profile, "custom_territory")) if e.custom_role_profile else ""
        out = []
        d = start
        n = 0
        while d <= last and n < 62:
            n = n + 1
            r = by.get(d)
            if r and r.kind in DAYOFF_KINDS and not answered.get(d):
                # back over the days off before it to the last working day; any answer earlier in the run settles it: only
                # where they went at the START of a break matters (leave days are not paid, 17 Dec 2026)
                p = str(frappe.utils.add_days(d, -1))
                gone = False
                k = 0
                while k < 12:
                    pr = by.get(p)
                    if not pr or pr.kind not in DAYOFF_KINDS:
                        break
                    if answered.get(p):
                        gone = True
                    p = str(frappe.utils.add_days(p, -1))
                    k = k + 1
                pr = by.get(p)
                # asked once per break, on its first day (or the first day from `start`)
                first = k == 0 or d == start
                if pr and first and not gone and not back.get(p) and pr.day_type in DAYOFF_AWAY:
                    pd = fed_detail(pr)
                    route = str(pd.get("route") or "")
                    town = town_of(pd.get("osHq")) or town_of(route.split("→")[-1]) if route or pd.get("osHq") else ""
                    after = None
                    q = str(frappe.utils.add_days(d, 1))
                    k = 0
                    while k < 12:
                        nx = by.get(q)
                        if nx and nx.kind not in DAYOFF_KINDS:
                            nd = fed_detail(nx)
                            nroute = str(nd.get("route") or "")
                            after = {"date": q, "town": town_of(nroute.split("→")[0]) if nroute else (town_of(nd.get("osHq")) or None),
                                     "type": nx.day_type}
                            break
                        q = str(frappe.utils.add_days(q, 1))
                        k = k + 1
                    out.append({"date": d, "kind": r.day_type or r.kind, "before": {"date": p, "town": town or None, "type": pr.day_type},
                                "after": after, "home": home or None})
            d = str(frappe.utils.add_days(d, 1))
        return out


    def my_status(e):
        month = today[:7]
        days = live_days(e, month)
        run = run_of(days)
        lock_at = LOCK_AT
        lt = lock_tasks(e.name, month)
        lock = lock_shape(lt[0]) if lt else None
        until = None
        if lock and lock["status"] == "unlocked" and lock.get("until") and str(lock["until"]) >= today:
            until = str(lock["until"])
        shown = []
        for x in days:
            if x["state"] != "reported":
                shown.append(x)
        try:
            dayoff = dayoff_days(e)
        except Exception as ex:
            # a failed read never blocks anyone
            frappe.log_error("Field Non-Reported Day: day-off check for " + e.name + ": " + str(ex)[:300], "Field Non-Reported Day API")
            dayoff = []
        return {"field": 1, "month": month, "today": today, "lock_at": lock_at, "run": run,
                "locked": 1 if (run >= lock_at and not until) else 0, "unlocked_until": until, "days": shown, "lock": lock,
                "dayoff": dayoff}


    if action == "raise":
        if not emp:
            frappe.throw("No active employee is linked to this login.")
        day = iso(fd.get("date"))
        if not day:
            frappe.throw("Which day is this about?")
        # MONTH LOCK (4 Dec 2026): a month that went to payroll is read only (Field Expense Settings.finalised_upto)
        fx_lock = str(frappe.db.get_single_value("Field Expense Settings", "finalised_upto") or "")[:7]
        fx_when = [str(x or "")[:7] for x in [day] if len(str(x or "")) >= 7]
        if fx_lock and [x for x in fx_when if x <= fx_lock]:
            frappe.throw(frappe.utils.format_date(min(fx_when) + "-01", "MMMM yyyy") + " is finalised: it went to payroll and can no longer change. A correction goes on a later claim as a plus or minus line -- ask HR.", title="Month finalised")
        fed = frappe.db.get_value("Field Expense Day", {"employee": emp.name, "date": day}, ["name", "day_type", "kind", "other_work", "detail_json"], as_dict=True)
        paid = False
        if fed and fed.detail_json:
            try:
                paid = bool(json.loads(fed.detail_json).get("payable"))
            except Exception:
                paid = False
        # NON-Reported, or a working day with work logged but nothing paid (a meeting with no HQ)
        ok_day = bool(fed) and (fed.day_type == "NON-Reported" or (fed.kind == "working" and not paid and fed.other_work))
        if not fed:
            # a month not saved yet (the running month): worked out live (3 Dec 2026)
            fe = field_emp(emp.name)
            if fe:
                for x in live_days(fe, day[:7]):
                    if x["date"] == day and x["state"] in ["none", "open"]:
                        ok_day = True
        if not ok_day:
            frappe.throw("This day is not a non-reported day for you.")
        # a rejected day is LOP -- final (3 Dec 2026)
        if frappe.get_all("Task", filters={"project": PROJECT, "exp_start_date": day, "subject": ["like", PREFIX + "%"], "status": "Cancelled",
                                           "description": ["like", "%&quot;employee&quot;: &quot;" + emp.name + "&quot;%"]}, limit_page_length=1):
            frappe.throw("Your manager rejected this day — it is LOP and can't be sent again.")
        rt = NR["route"](emp.name)
        if not rt.get("approvers"):
            frappe.throw("No manager found above your seat to approve this. Ask HR to check your reporting.")
        open_now = frappe.get_all("Task", filters={"project": PROJECT, "exp_start_date": day, "subject": ["like", PREFIX + "%"],
                                                   "status": ["in", OPEN], "description": ["like", "%" + emp.name + "%"]}, pluck="name")
        if len(open_now) >= MAX_OPEN:
            frappe.throw("You already have " + str(len(open_now)) + " requests waiting for this day.")

        raw = fd.get("entries") or "[]"
        entries = json.loads(raw) if isinstance(raw, str) else raw
        if not isinstance(entries, list) or not entries:
            frappe.throw("Add what you did that day — doctor visits, a meeting or other work.")
        if len(entries) > MAX_ENTRIES:
            frappe.throw("Too many entries for one day (" + str(MAX_ENTRIES) + " at most).")

        mine_hqless = {}
        for x in hqless_events(emp.name, day):
            mine_hqless[x.name] = x
        lines = []
        sections = []
        clean_entries = []
        n_doctors = 0
        n_meet = 0
        n_other = 0
        n_leave = 0
        # leave is the whole day: nothing else goes with it (21 Nov 2026)
        kinds_sent = [str((x or {}).get("type") or "") for x in entries]
        if "leave" in kinds_sent and len(entries) > 1:
            frappe.throw("Leave is the whole day — send it on its own, without visits or other work.")
        for i in range(len(entries)):
            e = entries[i] or {}
            kind = str(e.get("type") or "")
            hq = clean(e.get("hq"), 140)
            note = clean(e.get("note"), 600)
            if kind == "leave":
                lt = clean(e.get("leave_type"), 140)
                if not lt or not frappe.db.exists("Leave Type", lt):
                    frappe.throw("Pick the type of leave.")
                n_leave = n_leave + 1
                lines.append(lt + (" — " + note if note else ""))
                sections.append("<p><b>" + esc(lt) + "</b>" + ("<br>Note: " + esc(note) if note else "") + "</p>")
                clean_entries.append({"type": kind, "leave_type": lt, "note": note})
                continue
            if not hq:
                frappe.throw("Pick the HQ for every entry.")
            if not frappe.db.exists("Territory", hq):
                frappe.throw("Unknown HQ: " + hq)
            if kind == "doctor_visit":
                docs = ids(e.get("doctors"), MAX_DOCTORS)
                if not docs:
                    frappe.throw("Pick the doctors you visited.")
                rows = frappe.get_all("Lead", filters={"name": ["in", docs]}, fields=["name", "lead_name", "custom_doctor_code", "city"], limit_page_length=0)
                by = {}
                for r in rows:
                    by[r.name] = r
                for d in docs:
                    if d not in by:
                        frappe.throw("Doctor not found: " + d)
                docs_out = []
                lis = ""
                for d in docs:
                    r = by[d]
                    docs_out.append({"id": d, "name": r.lead_name, "code": r.custom_doctor_code, "city": r.city})
                    lis = lis + "<li>" + esc(r.lead_name) + " <small>(" + esc(d) + (" · " + esc(r.city) if r.city else "") + ")</small></li>"
                n_doctors = n_doctors + len(docs)
                lines.append("Doctor visits · " + hq + " · " + str(len(docs)) + (" — " + note if note else ""))
                sections.append("<p><b>Doctor visits</b> · " + esc(hq) + " · " + str(len(docs)) + "</p><ol>" + lis + "</ol>" + ("<p>Note: " + esc(note) + "</p>" if note else ""))
                clean_entries.append({"type": kind, "hq": hq, "doctors": docs_out, "note": note})
            elif kind == "meeting":
                title = clean(e.get("title"), 140)
                if len(title) < 3:
                    frappe.throw("Give the meeting a title.")
                n_meet = n_meet + 1
                lines.append("Meeting · " + title + " · " + hq + (" — " + note if note else ""))
                sections.append("<p><b>Meeting</b> · " + esc(title) + " · HQ " + esc(hq) + ("<br>Note: " + esc(note) if note else "") + "</p>")
                clean_entries.append({"type": kind, "hq": hq, "title": title, "note": note})
            elif kind == "other":
                ot = str(e.get("other_type") or "")
                if ot not in OTHER_TYPES:
                    frappe.throw("Pick what kind of other work it was.")
                title = clean(e.get("title"), 140)
                if ot == "Conference" and len(title) < 3:
                    frappe.throw("Name the conference.")
                if ot == "Meeting" and len(title) < 3:
                    frappe.throw("Give the meeting a title.")
                if ot == "Meeting":
                    n_meet = n_meet + 1
                else:
                    n_other = n_other + 1
                lines.append(ot + (" · " + title if title else "") + " · " + hq + (" — " + note if note else ""))
                sections.append("<p><b>" + esc(ot) + "</b>" + (" · " + esc(title) if title else "") + " · HQ " + esc(hq) + ("<br>Note: " + esc(note) if note else "") + "</p>")
                clean_entries.append({"type": kind, "other_type": ot, "hq": hq, "title": title, "note": note})
            elif kind == "meeting_hq":
                ev = str(e.get("event") or "")
                if ev not in mine_hqless:
                    frappe.throw("That meeting is not one of yours with no HQ on this day.")
                x = mine_hqless[ev]
                n_meet = n_meet + 1
                lines.append("HQ for " + str(x.custom_other_type or "meeting") + " · " + str(x.subject or ev) + " · " + hq)
                sections.append("<p><b>HQ for " + esc(x.custom_other_type or "meeting") + "</b> · " + esc(x.subject or ev) + " → " + esc(hq) + "</p>")
                clean_entries.append({"type": kind, "event": ev, "hq": hq, "title": str(x.subject or ""), "other_type": str(x.custom_other_type or "")})
            else:
                frappe.throw("Unknown entry type: " + kind)

        label = str(int(day[8:])) + " " + MONTHS[int(day[5:7]) - 1] + " " + day[:4]
        bits = []
        if n_doctors:
            bits.append(str(n_doctors) + " doctor" + ("s" if n_doctors > 1 else ""))
        if n_meet:
            bits.append(str(n_meet) + " meeting" + ("s" if n_meet > 1 else ""))
        if n_other:
            bits.append(str(n_other) + " other work")
        if n_leave:
            bits.append("leave")
        subject = (PREFIX + label + " · " + " + ".join(bits) + " — " + str(emp.employee_name or "") + " (" + emp.name + ")")[:140]
        data = {"employee": emp.name, "employee_name": emp.employee_name, "date": day, "field_expense_day": fed.name if fed else None, "entries": clean_entries}
        body = ("<p><b>" + esc(emp.employee_name) + " (" + esc(emp.name) + ") reports for " + label + ":</b></p>"
                + "<p>" + esc(chr(10).join(lines)).replace(chr(10), "<br>") + "</p>" + "".join(sections)
                + "<p>Waiting for " + esc(NR["names"](rt.get("approvers"))) + " to approve in the app (Claims → Non-reported days). "
                + ("On approval a leave application is raised for the day and goes to the leave approver.</p>" if n_leave else "On approval the events are made and the day is recalculated.</p>")
                + "<pre>" + esc(json.dumps(data, indent=1)) + "</pre>")
        t = frappe.get_doc({"doctype": "Task", "subject": subject, "project": PROJECT, "status": "Open", "priority": "Medium",
                            "exp_start_date": day, "exp_end_date": day, "description": body}).insert(ignore_permissions=True)
        for u in rt.get("approvers") + rt.get("escalation"):
            if u in rt.get("approvers"):
                frappe.get_doc({"doctype": "ToDo", "allocated_to": u, "reference_type": "Task", "reference_name": t.name,
                                "description": subject, "priority": "Medium", "date": day, "assigned_by": user}).insert(ignore_permissions=True)
            sh = frappe.get_doc({"doctype": "DocShare", "share_doctype": "Task", "share_name": t.name, "user": u,
                                 "read": 1, "write": 0, "share": 0, "notify_by_email": 0})
            sh.flags.ignore_share_permission = True
            sh.insert(ignore_permissions=True)
        r = frappe.db.get_value("Task", t.name, TASK_FIELDS, as_dict=True)
        frappe.response["message"] = {"ok": 1, "task": shape(r, {}, user)}

    elif action == "list":
        if not emp:
            frappe.throw("No active employee is linked to this login.")
        d_from = iso(fd.get("from"))
        d_to = iso(fd.get("to")) or d_from
        if not d_from or d_to < d_from:
            frappe.throw("Which month is this about?")
        rows = frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", PREFIX + "%"], "exp_start_date": ["between", [d_from, d_to]],
                                               "description": ["like", "%&quot;employee&quot;: &quot;" + emp.name + "&quot;%"]},
                              fields=TASK_FIELDS, order_by="creation desc", limit_page_length=200)
        rep = replies_of([r.name for r in rows])
        frappe.response["message"] = {"tasks": [shape(r, rep, user) for r in rows]}

    elif action == "route":
        # who would approve: the caller's own, or anyone's for a System Manager
        target = emp.name if emp else None
        if fd.get("employee") and frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": "System Manager"}):
            target = str(fd.get("employee"))
        if not target:
            frappe.throw("No active employee is linked to this login.")
        rt = NR["route"](target)
        frappe.response["message"] = {"employee": target, "approver_seat": rt.get("seat"), "approver_names": NR["names"](rt.get("approvers")),
                                      "escalation_seat": rt.get("esc_seat"), "escalation_names": NR["names"](rt.get("escalation")) if rt.get("escalation") else ""}

    elif action == "hqless":
        if not emp:
            frappe.throw("No active employee is linked to this login.")
        day = iso(fd.get("date"))
        if not day:
            frappe.throw("Which day?")
        frappe.response["message"] = {"events": [{"name": x.name, "type": x.custom_other_type or "Other", "subject": x.subject or ""} for x in hqless_events(emp.name, day)]}

    elif action == "queue":
        rows = frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", PREFIX + "%"], "status": ["in", OPEN]},
                              fields=TASK_FIELDS, order_by="exp_start_date asc", limit_page_length=500)
        pending = []
        for r in rows:
            x = shape(r, {}, user)
            # only the days this user is the approver of (25 Nov 2026, the owner): not one passed
            # up because its approver let it wait ("escalation"), nor every open day a System
            # Manager may unblock ("override" -- a GM with that role saw the whole company).
            # Both can still decide a day they open; it is just not in their list.
            if x["can"] == "approver":
                pending.append(x)
        since = frappe.utils.add_days(today, -30)
        done = frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", PREFIX + "%"], "status": ["in", ["Completed", "Cancelled"]],
                                               "modified": [">=", since], "completed_by": user},
                              fields=TASK_FIELDS, order_by="modified desc", limit_page_length=60)
        rep = replies_of([r.name for r in pending] + [r.name for r in done])
        for x in pending:
            x["replies"] = rep.get(x["name"], [])
        frappe.response["message"] = {"pending": pending, "recent": [shape(r, rep, user) for r in done],
                                      "approver": bool(pending) or bool(done) or bool(frappe.get_all("Employee", filters={"reports_to": (emp.name if emp else "-"), "status": "Active"}, limit_page_length=1))}

    elif action == "decide":
        name = str(fd.get("name") or "")
        decision = str(fd.get("decision") or "")
        note = " ".join(str(fd.get("note") or "").split())[:1000]
        if decision not in ["Approve", "Reject"]:
            frappe.throw("Approve or Reject?")
        r = frappe.db.get_value("Task", name, TASK_FIELDS, as_dict=True) if name else None
        if not r or not str(r.subject or "").startswith(PREFIX):
            frappe.throw("Not a non-reported day request.")
        if r.status not in OPEN:
            frappe.throw("Already " + ("approved" if r.status == "Completed" else "decided") + ".")
        d = task_data(r.description)
        e_id = d.get("employee")
        day = iso(d.get("date"))
        rep = frappe.db.get_value("Employee", e_id, ["name", "employee_name", "user_id", "custom_role_profile", "reports_to", "department"], as_dict=True)
        if not rep or not day:
            frappe.throw("This request has no employee or day.")
        # MONTH LOCK (4 Dec 2026): a month that went to payroll is read only (Field Expense Settings.finalised_upto)
        fx_lock = str(frappe.db.get_single_value("Field Expense Settings", "finalised_upto") or "")[:7]
        fx_when = [str(x or "")[:7] for x in [day] if len(str(x or "")) >= 7]
        if fx_lock and [x for x in fx_when if x <= fx_lock]:
            frappe.throw(frappe.utils.format_date(min(fx_when) + "-01", "MMMM yyyy") + " is finalised: it went to payroll and can no longer change. A correction goes on a later claim as a plus or minus line -- ask HR.", title="Month finalised")
        rt = NR["route"](e_id)
        who = NR["can"](user, rep.user_id, rt, r.creation, today)
        if not who:
            frappe.throw("Only " + NR["names"](rt.get("approvers")) + " can decide this.", frappe.PermissionError)
        if decision == "Reject" and len(note) < 3:
            frappe.throw("Say why it is rejected — the employee sees it.")
        me_name = (NR["emp"](emp.name) or {}).get("employee_name") if emp else user
        made = []
        if decision == "Approve":
            seat = rep.custom_role_profile or ""
            parent_seat = frappe.db.get_value("Role Profile", seat, "parent_role_profile") if seat else None
            base = {"custom_employee_id": rep.name, "custom_role_profile": seat, "custom_reporting_to": parent_seat or "",
                    "custom_department": rep.department or "", "custom_reporting_emp": rep.reports_to or "",
                    "status": "Completed", "all_day": 1}
            reason = "Non-reported day, approved by " + str(me_name or user) + " (" + r.name + ")"
            ups = NR["upline"](rep.name)
            for en in d.get("entries") or []:
                kind = en.get("type")
                if kind == "doctor_visit":
                    for doc_ in en.get("doctors") or []:
                        f = {}
                        f.update(base)
                        f.update({"doctype": "Event", "subject": str(doc_.get("name") or doc_.get("id")) + "-Visit-Reported",
                                                          "event_category": "Doctor Visit plan", "event_type": "Private", "color": "#16A34A",
                                                          "starts_on": day + " 00:00:00", "ends_on": day + " " + VISIT_TIME,
                                                          "custom_doctor": doc_.get("id"), "custom_hq": en.get("hq"), "description": en.get("note") or "",
                                                          "event_participants": [{"reference_doctype": "Employee", "reference_docname": rep.name,
                                                                                  "custom_visit_time": day + " " + VISIT_TIME, "custom_is_force_visit": 1,
                                                                                  "custom_force_visit_reason": reason}]})
                        ev = frappe.get_doc(f)
                        ev.insert(ignore_permissions=True)
                        made.append(ev.name)
                elif kind == "meeting" or kind == "other":
                    ot = "Meeting" if kind == "meeting" else en.get("other_type")
                    f = {}
                    f.update(base)
                    f.update({"doctype": "Event", "subject": en.get("title") or ot, "event_category": "Other",
                                                      "custom_other_type": ot, "event_type": "Public", "color": "#2563EB",
                                                      "starts_on": day + " " + VISIT_TIME, "custom_hq_territory": en.get("hq"),
                                                      "description": ((en.get("note") or "") + " — " + reason).strip(" —")})
                    ev = frappe.get_doc(f)
                    ev.insert(ignore_permissions=True)
                    made.append(ev.name)
                elif kind == "leave":
                    # a Leave Application for the day, raised OPEN: the leave rule's approver decides it as any
                    # other leave (balance, probation, the route guard) -- 21 Nov 2026
                    # a month whose salary is already processed takes no leave application (the ERP refuses
                    # it): the leave type is only recorded on this request (the user, 2026-11-21: "Record only")
                    sal_done = frappe.db.exists("Salary Slip", {"employee": rep.name, "docstatus": 1,
                                                                "start_date": ["<=", day], "end_date": [">=", day]})
                    if sal_done:
                        en["recorded_only"] = 1
                    else:
                        la = frappe.get_doc({"doctype": "Leave Application", "employee": rep.name, "leave_type": en.get("leave_type"),
                                             "from_date": day, "to_date": day, "half_day": 0, "posting_date": today, "status": "Open",
                                             "description": ((en.get("note") or "") + " — " + reason).strip(" —")})
                        la.insert(ignore_permissions=True)
                        made.append(la.name)
                elif kind == "meeting_hq":
                    evn = en.get("event")
                    if evn and frappe.db.exists("Event", evn) and not frappe.db.get_value("Event", evn, "custom_hq_territory"):
                        frappe.db.set_value("Event", evn, "custom_hq_territory", en.get("hq"))
                        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Event", "reference_name": evn,
                                        "content": "HQ " + str(en.get("hq")) + " set — " + reason}).insert(ignore_permissions=True)
                        made.append(evn)
            # the events are the rep's: his name as owner, shared up his line as the planner does
            for evn in made:
                if not frappe.db.exists("Event", evn):
                    # the leave application: his own, like one he applied for himself
                    if rep.user_id and frappe.db.exists("Leave Application", evn):
                        frappe.db.set_value("Leave Application", evn, "owner", rep.user_id, update_modified=False)
                    continue
                if frappe.db.get_value("Event", evn, "owner") != rep.user_id and rep.user_id:
                    frappe.db.set_value("Event", evn, "owner", rep.user_id, update_modified=False)
                for u in ups:
                    if u and u != rep.user_id and not frappe.db.exists("DocShare", {"share_doctype": "Event", "share_name": evn, "user": u}):
                        sh = frappe.get_doc({"doctype": "DocShare", "share_doctype": "Event", "share_name": evn, "user": u,
                                             "read": 1, "write": 1, "share": 0, "notify_by_email": 0})
                        sh.flags.ignore_share_permission = True
                        sh.insert(ignore_permissions=True)
        lwp = None
        if decision == "Reject":
            # rejected = LOP: a Leave Without Pay application for the day, approved (3 Dec 2026)
            lwp = lop_leave(rep, day, "Leave Without Pay", "Not reported — rejected by " + str(me_name or user) + " (" + r.name + "): " + note)
        d["decision"] = {"decision": decision, "by": user, "by_name": me_name, "as": who, "on": frappe.utils.now(), "note": note, "events": made,
                         "lop": 1 if decision == "Reject" else 0, "leave_application": lwp}
        desc = str(r.description or "")
        k = desc.rfind("<pre>")
        desc = (desc[:k] if k >= 0 else desc) + ("<p><b>" + ("Approved" if decision == "Approve" else "Rejected — LOP") + "</b> by " + esc(me_name or user)
                                                 + (" — " + esc(note) if note else "") + (" · events " + esc(", ".join(made)) if made else "") + "</p>"
                                                 + "<pre>" + esc(json.dumps(d, indent=1)) + "</pre>")
        frappe.db.set_value("Task", r.name, {"status": "Completed" if decision == "Approve" else "Cancelled", "completed_by": user,
                                             "completed_on": today, "description": desc})
        for td in frappe.get_all("ToDo", filters={"reference_type": "Task", "reference_name": r.name, "status": "Open"}, pluck="name"):
            frappe.db.set_value("ToDo", td, "status", "Closed")
        if note:
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": r.name,
                            "content": ("Approved: " if decision == "Approve" else "Rejected (LOP): ") + esc(note)}).insert(ignore_permissions=True)
        # re-price this rep's month with the ERP's day engine (4 Dec 2026, was the Cloud Run engine service):
        # a background Field Expense Engine Run, mode Save, for this employee only; only changed days are written
        recalc = None
        if decision == "Approve":
            try:
                run = frappe.get_doc({"doctype": "Field Expense Engine Run", "month": day[:7], "mode": "Save", "status": "Queued", "employees": rep.name,
                                      "triggered_by": user + " (non-reported day " + r.name + ")", "message": "Waiting for a worker"})
                run.insert(ignore_permissions=True)
                frappe.enqueue("fx_engine_run", queue="long", timeout=3600, job_name="fx_engine_run " + run.name, enqueue_after_commit=True, action="work", run=run.name)
                recalc = {"run": run.name}
            except Exception as ex:
                frappe.log_error("Field Non-Reported Day: engine run not queued for " + r.name + ": " + str(ex)[:300], "Field Non-Reported Day API")
                recalc = {"error": "engine run not queued — the nightly run will pick it up"}
        r2 = frappe.db.get_value("Task", r.name, TASK_FIELDS, as_dict=True)
        frappe.response["message"] = {"ok": 1, "task": shape(r2, replies_of([r.name]), user), "events": made, "recalc": recalc}

    elif action == "status":
        # employee=: anyone's, for a System Manager (a read-only check)
        who = emp.name if emp else None
        if fd.get("employee") and frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": "System Manager"}):
            who = str(fd.get("employee"))
        e = field_emp(who) if who else None
        frappe.response["message"] = my_status(e) if e else {"field": 0, "locked": 0, "days": []}

    elif action == "dayoff_answer":
        e = field_emp(emp.name) if emp else None
        if not e:
            frappe.throw("No field employee is linked to this login.")
        day = iso(fd.get("date"))
        choice = str(fd.get("choice") or "")
        if choice not in ["stayed", "home", "hq"]:
            frappe.throw("Where were you that day?")
        hq = clean(fd.get("hq"), 140)
        if choice == "hq" and (not hq or not frappe.db.exists("Territory", hq)):
            frappe.throw("Pick the town.")
        q = [x for x in dayoff_days(e) if x["date"] == day]
        if not q:
            frappe.throw("This day needs no answer.")
        x = q[0]
        town = (x.get("before") or {}).get("town") or "the outstation HQ"
        said = "Stayed in " + town if choice == "stayed" else ("Base HQ" + (" · " + x["home"] if x.get("home") else "") if choice == "home" else "At " + town_of(hq))
        label = frappe.utils.format_date(day, "d MMM yyyy")
        subject = (DAYOFF_PREFIX + label + " · " + said + " — " + str(e.employee_name or "") + " (" + e.name + ")")[:140]
        data = {"employee": e.name, "employee_name": e.employee_name, "date": day, "kind": x.get("kind"), "choice": choice,
                "hq": hq if choice == "hq" else None, "before": x.get("before"), "after": x.get("after"), "home": x.get("home"), "by": user}
        body = ("<p><b>" + esc(e.employee_name) + " (" + esc(e.name) + ")</b> · " + esc(x.get("kind") or "Day off") + " " + esc(label)
                + ": " + esc(said) + ".</p>" + "<pre>" + esc(json.dumps(data, indent=1)) + "</pre>")
        # the rep's seat details for the Event, from his latest event (as the Back to HQ mark)
        ref = frappe.get_all("Event", filters={"custom_employee_id": e.name, "custom_role_profile": ["is", "set"]},
                             fields=["custom_role_profile", "custom_reporting_to", "custom_department", "custom_reporting_emp"],
                             order_by="starts_on desc", limit_page_length=1)
        ref = ref[0] if ref else {}
        seat_hq = frappe.db.get_value("Role Profile", e.custom_role_profile, "custom_territory") if e.custom_role_profile else None
        where_hq = hq if choice == "hq" else (seat_hq if choice == "home" else None)
        if where_hq and not frappe.db.exists("Territory", where_hq):
            where_hq = None
        t = frappe.get_doc({"doctype": "Event", "subject": subject, "event_category": DAYOFF_CATEGORY, "event_type": "Public",
                            "starts_on": day + " 00:00:00", "ends_on": day + " 23:59:59", "all_day": 1, "status": "Completed",
                            "color": "#7C3AED" if choice != "home" else "#059669",
                            "custom_employee_id": e.name, "custom_role_profile": ref.get("custom_role_profile"),
                            "custom_reporting_to": ref.get("custom_reporting_to"), "custom_department": ref.get("custom_department"),
                            "custom_reporting_emp": ref.get("custom_reporting_emp"), "custom_hq_territory": where_hq,
                            "description": body})
        t.insert(ignore_permissions=True)
        # insert() stamps the rep as owner; Administrator keeps him from re-saving it as Other Work
        frappe.db.set_value("Event", t.name, "owner", "Administrator", update_modified=False)
        recalc = None
        if choice == "home":
            bday = x["before"]["date"]
            fx_lock = str(frappe.db.get_single_value("Field Expense Settings", "finalised_upto") or "")[:7]
            if not (fx_lock and bday[:7] <= fx_lock):
                if not frappe.get_all("Event", filters={"custom_employee_id": e.name, "event_category": "Other", "custom_other_type": "Back to HQ",
                                                        "starts_on": ["between", [bday + " 00:00:00", bday + " 23:59:59"]]}, limit_page_length=1):
                    why = "went home for the day off " + label
                    frappe.get_doc({"doctype": "Event", "subject": ("Back to HQ: " + why)[:140], "event_category": "Other", "custom_other_type": "Back to HQ",
                                    "event_type": "Public", "starts_on": bday + " 20:00:00", "all_day": 1, "status": "Completed",
                                    "custom_employee_id": e.name, "custom_role_profile": ref.get("custom_role_profile"), "custom_reporting_to": ref.get("custom_reporting_to"),
                                    "custom_department": ref.get("custom_department"), "custom_reporting_emp": ref.get("custom_reporting_emp"),
                                    "description": "The rep's answer (" + t.name + "): " + why + ". Saved by " + user + " on " + str(frappe.utils.now_datetime())[:16]}).insert(ignore_permissions=True)
                try:
                    run = frappe.get_doc({"doctype": "Field Expense Engine Run", "month": bday[:7], "mode": "Save", "status": "Queued", "employees": e.name,
                                          "triggered_by": user + " (day off " + t.name + ")", "message": "Waiting for a worker"})
                    run.insert(ignore_permissions=True)
                    frappe.enqueue("fx_engine_run", queue="long", timeout=3600, job_name="fx_engine_run " + run.name, enqueue_after_commit=True, action="work", run=run.name)
                    recalc = {"run": run.name}
                except Exception as ex:
                    frappe.log_error("Field Non-Reported Day: engine run not queued for " + t.name + ": " + str(ex)[:300], "Field Non-Reported Day API")
                    recalc = {"error": "engine run not queued — the nightly run will pick it up"}
        frappe.response["message"] = {"ok": 1, "event": t.name, "task": t.name, "recalc": recalc, "status": my_status(e)}

    elif action == "lock_reason":
        e = field_emp(emp.name) if emp else None
        if not e:
            frappe.throw("No field employee is linked to this login.")
        # no length limits on the reason (the owner, 3 Dec 2026) -- only not empty
        reason = str(fd.get("reason") or "").strip()
        if not reason:
            frappe.throw("Say why these days weren't reported.")
        stt = my_status(e)
        lk = stt.get("lock")
        if lk and lk["status"] == "waiting":
            r = frappe.db.get_value("Task", lk["name"], TASK_FIELDS, as_dict=True)
            d = task_data(r.description)
            d["reason"] = reason
            d["edited_at"] = frappe.utils.now()
            desc = str(r.description or "")
            k = desc.rfind("<pre>")
            frappe.db.set_value("Task", r.name, "description", (desc[:k] if k >= 0 else desc) + "<pre>" + esc(json.dumps(d, indent=1)) + "</pre>")
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": r.name,
                            "content": "Reason edited: " + esc(reason)}).insert(ignore_permissions=True)
        else:
            if not stt.get("locked"):
                frappe.throw("Your app is not locked.")
            nd = []
            for x in stt.get("days") or []:
                if x["state"] == "none":
                    nd.append(x["date"])
            mgr = NR["route"](e.name)
            hist = len(frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", LOCK_PREFIX + "%"],
                                                      "description": ["like", "%&quot;employee&quot;: &quot;" + e.name + "&quot;%"]}, pluck="name"))
            data = {"employee": e.name, "employee_name": e.employee_name, "designation": e.designation, "month": stt["month"],
                    "manager_name": NR["names"](mgr.get("approvers")) if mgr.get("approvers") else "", "days": nd, "reason": reason, "history": hist}
            subject = (LOCK_PREFIX + str(e.employee_name or "") + " (" + e.name + ") · " + str(len(nd)) + " days not reported")[:140]
            body = ("<p><b>" + esc(e.employee_name) + " (" + esc(e.name) + ")</b> — the app is locked: " + str(len(nd)) + " working days not reported ("
                    + esc(", ".join(nd)) + ").</p><p>Reason: " + esc(reason) + "</p><p>HR unlocks it in the app (Approvals → Unlock).</p>"
                    + "<pre>" + esc(json.dumps(data, indent=1)) + "</pre>")
            t = frappe.get_doc({"doctype": "Task", "subject": subject, "project": PROJECT, "status": "Open", "priority": "High",
                                "exp_start_date": today, "exp_end_date": today, "description": body}).insert(ignore_permissions=True)
            for u in hr_users():
                frappe.get_doc({"doctype": "ToDo", "allocated_to": u, "reference_type": "Task", "reference_name": t.name,
                                "description": subject, "priority": "High", "date": today, "assigned_by": user}).insert(ignore_permissions=True)
                sh = frappe.get_doc({"doctype": "DocShare", "share_doctype": "Task", "share_name": t.name, "user": u,
                                     "read": 1, "write": 0, "share": 0, "notify_by_email": 0})
                sh.flags.ignore_share_permission = True
                sh.insert(ignore_permissions=True)
        frappe.response["message"] = my_status(e)

    elif action == "lock_queue":
        if not is_hr(user):
            frappe.throw("Only HR unlocks the app.", frappe.PermissionError)
        rows = frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", LOCK_PREFIX + "%"], "status": ["in", OPEN]},
                              fields=TASK_FIELDS, order_by="creation asc", limit_page_length=500)
        since = frappe.utils.add_days(today, -30)
        done = frappe.get_all("Task", filters={"project": PROJECT, "subject": ["like", LOCK_PREFIX + "%"], "status": ["in", ["Completed", "Cancelled"]],
                                               "modified": [">=", since]}, fields=TASK_FIELDS, order_by="modified desc", limit_page_length=100)
        pend = []
        for r in rows:
            x = lock_shape(r)
            fe = field_emp(x.get("employee"))
            now_days = []
            if fe:
                for y in live_days(fe, today[:7]):
                    if y["state"] == "none":
                        now_days.append(y["date"])
            x["days_now"] = now_days
            pend.append(x)
        lts = frappe.get_all("Leave Type", fields=["name"], order_by="name asc", limit_page_length=100, pluck="name")
        frappe.response["message"] = {"pending": pend, "recent": [lock_shape(r) for r in done], "hr": 1, "leave_types": lts}

    elif action == "lock_decide":
        if not is_hr(user):
            frappe.throw("Only HR unlocks the app.", frappe.PermissionError)
        name = str(fd.get("name") or "")
        note = " ".join(str(fd.get("note") or "").split())[:1000]
        r = frappe.db.get_value("Task", name, TASK_FIELDS, as_dict=True) if name else None
        if not r or not str(r.subject or "").startswith(LOCK_PREFIX):
            frappe.throw("Not an unlock request.")
        if r.status not in OPEN:
            frappe.throw("Already decided.")
        d = task_data(r.description)
        fe = field_emp(d.get("employee"))
        if not fe:
            frappe.throw("This employee is no longer on the field roster.")
        raw = fd.get("marks") or "{}"
        marks = json.loads(raw) if isinstance(raw, str) else raw
        if not isinstance(marks, dict):
            frappe.throw("Mark each day.")
        open_days = []
        for y in live_days(fe, today[:7]):
            if y["state"] == "none":
                open_days.append(y["date"])
        lts = frappe.get_all("Leave Type", fields=["name"], limit_page_length=200, pluck="name")
        for dd in open_days:
            m = str(marks.get(dd) or "")
            if not m:
                frappe.throw("Mark " + dd + ": LOP, a leave type, or for the employee to send.")
            if m not in ["LOP", "rep"] and m not in lts:
                frappe.throw("Unknown leave type: " + m)
        left = []
        for dd in open_days:
            if str(marks.get(dd)) == "rep":
                left.append(dd)
        nd = 0
        try:
            nd = int(fd.get("days") or 0)
        except Exception:
            nd = 0
        if left and nd not in UNLOCK_DAYS:
            frappe.throw("Unlock for 1, 3 or 7 days for the employee to send the rest.")
        me_name = frappe.db.get_value("Employee", {"user_id": user, "status": "Active"}, "employee_name") or user
        marked = []
        for dd in open_days:
            m = str(marks.get(dd))
            if m == "rep":
                continue
            label = str(int(dd[8:])) + " " + MONTHS[int(dd[5:7]) - 1] + " " + dd[:4]
            la_name = lop_leave(fe, dd, "Leave Without Pay" if m == "LOP" else m,
                                "Not reported — marked " + m + " by " + str(me_name) + " (HR, " + r.name + ")" + (": " + note if note else ""))
            subj = (PREFIX + label + " · " + m + " (HR) — " + str(fe.employee_name or "") + " (" + fe.name + ")")[:140]
            data = {"employee": fe.name, "employee_name": fe.employee_name, "date": dd, "field_expense_day": None, "entries": [],
                    "hr_mark": m, "lock_request": r.name, "leave_application": la_name,
                    "decision": {"decision": "HR mark", "by": user, "by_name": me_name, "on": frappe.utils.now(), "note": m + (" — " + note if note else ""),
                                 "events": [], "hr_mark": m}}
            body = ("<p><b>" + esc(fe.employee_name) + " (" + esc(fe.name) + ")</b> — " + label + " not reported. Marked <b>" + esc(m)
                    + "</b> by " + esc(me_name) + " (HR, unlock request " + esc(r.name) + ").</p><pre>" + esc(json.dumps(data, indent=1)) + "</pre>")
            t = frappe.get_doc({"doctype": "Task", "subject": subj, "project": PROJECT, "status": "Completed", "priority": "Medium",
                                "exp_start_date": dd, "exp_end_date": dd, "completed_by": user, "completed_on": today,
                                "description": body}).insert(ignore_permissions=True)
            marked.append({"date": dd, "mark": m, "task": t.name, "leave_application": la_name})
        until = str(frappe.utils.add_days(today, nd)) if left else None
        d["decision"] = {"decision": "Unlock", "by": user, "by_name": me_name, "on": frappe.utils.now(), "note": note,
                         "days": nd if left else 0, "until": until, "marks": marked, "left": left}
        bits = []
        for x in marked:
            bits.append(x["date"] + " " + x["mark"])
        desc = str(r.description or "")
        k = desc.rfind("<pre>")
        desc = (desc[:k] if k >= 0 else desc) + ("<p><b>Unlocked</b> by " + esc(me_name) + (" — marked " + esc(", ".join(bits)) if bits else "")
                                                 + (" — " + str(len(left)) + " day(s) for the employee to send by " + esc(until) if left else "")
                                                 + (" — " + esc(note) if note else "") + "</p><pre>" + esc(json.dumps(d, indent=1)) + "</pre>")
        frappe.db.set_value("Task", r.name, {"status": "Completed", "completed_by": user, "completed_on": today, "description": desc})
        for td in frappe.get_all("ToDo", filters={"reference_type": "Task", "reference_name": r.name, "status": "Open"}, pluck="name"):
            frappe.db.set_value("ToDo", td, "status", "Closed")
        frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": r.name,
                        "content": "Unlocked" + (" — marked " + esc(", ".join(bits)) if bits else "") + (": " + esc(note) if note else "")}).insert(ignore_permissions=True)
        r2 = frappe.db.get_value("Task", r.name, TASK_FIELDS, as_dict=True)
        frappe.response["message"] = {"ok": 1, "request": lock_shape(r2), "marked": marked}

    else:
        frappe.throw("Unknown action.")


main()
