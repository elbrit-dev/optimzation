# Server Script "RxOrbit Team API" (API, method rx_orbit_team). Read-only.
#
# The app's RxOrbit widget (home) and /rxorbit page: how far the
# caller's team is with doctor capture -- the same figures as the ERP's
# /rxorbit dashboard (Web Page "doctor-capture"), cut to the caller's team.
#
#   doctors  active Leads tagged to a seat (Lead.custom_role_profile)
#   clinic   has a Clinic / Hospital Address with a map pin
#   card     has a Visiting Card with status Applied
#   both     clinic + card = "done"
#
# Who: RBM and above only (seat prefix or HR designation, the higher wins,
# as components/DoctorDetail/lib/grade.js). GM / CEO get the whole Sales
# tree (seat "GM"), and so do IT users, always (the user, 19 Dec 2026: IT
# counts as admin; nobody else does -- not MIS, Marketing or System Manager).
# Everyone else: { allowed: false }.
#
# The team = the caller's seat and every seat under it in the Role Profile
# tree (parent_role_profile), vacant seats included. A doctor counts ONCE per
# manager even when tagged to several seats under them.
#
#   (no args)      the team tree: one row per seat with its counts, map pins
#                  and cards per week (last 8 weeks) and the last capture day
#   ?only=total    just the caller's totals (the home widget), with done_today
#   ?seat=<seat>   that seat's own doctors (a seat in the caller's team)
#
# Rows go out as arrays (column order in "cols") to keep the answer small.

if frappe.session.user == "Guest":
    frappe.throw("Not permitted", frappe.PermissionError)

SEAT_RANK = {"BE": 1, "TL": 1, "KAM": 1, "KAE": 1, "ABM": 2, "RBM": 3, "SRBM": 4,
             "SM": 5, "ZSM": 5, "ZBM": 5, "GM": 8, "CEO": 9, "ADMIN": 9}
TITLE_RANK = [["chief executive", 9], ["managing director", 9], ["general manager", 8],
              ["deputy gm", 8], ["zonal sales manager", 5], ["sales manager", 5],
              ["senior regional", 4], ["deputy rbm", 4], ["regional business manager", 3]]
MIN_RANK = 3
ADMIN_DEPARTMENTS = ["IT - ELPL"]

def seat_prefix(seat):
    head = str(seat or "").split("-")[0]
    out = ""
    for ch in head:
        if not ch.isdigit():
            out = out + ch
    return out.upper()

def rank_of(seat, designation):
    r = SEAT_RANK.get(seat_prefix(seat), 0)
    t = str(designation or "").lower()
    for pair in TITLE_RANK:
        if pair[0] in t:
            if pair[1] > r:
                r = pair[1]
            break
    return r

me = frappe.db.sql("""
    select name, employee_name, ifnull(custom_role_profile, ''), ifnull(designation, ''), ifnull(department, '')
    from `tabEmployee` where user_id = %s and status = 'Active'
    order by modified desc limit 1
""", (frappe.session.user,))

my_seat = me[0][2] if me else ""
my_rank = rank_of(my_seat, me[0][3]) if me else 0
if me and me[0][4] in ADMIN_DEPARTMENTS:
    my_rank = 9
root = "GM" if my_rank >= 8 else my_seat

if my_rank < MIN_RANK or not root:
    frappe.response["message"] = {"allowed": False}
else:
    # ---- the seat tree under the caller ----
    info = {}
    kids = {}
    for row in frappe.db.sql("""
        select name, ifnull(parent_role_profile, ''), ifnull(custom_territory, ''), ifnull(custom_department, '')
        from `tabRole Profile`
    """):
        info[row[0]] = row
        kids.setdefault(row[1], []).append(row[0])

    team = [root]
    seen = {root: 1}
    up = {root: ""}
    i = 0
    while i < len(team):
        for k in kids.get(team[i], []):
            if k not in seen:
                seen[k] = 1
                up[k] = team[i]
                team.append(k)
        i = i + 1

    has_cards = frappe.db.exists("DocType", "Visiting Cards")
    # The day each doctor was first captured: the first pinned Clinic / Hospital
    # address, the first Applied visiting card ('' = not yet).
    card_join = ""
    card_col = "''"
    if has_cards:
        card_join = """
        left join (
            select doctor, date_format(min(creation), '%%Y-%%m-%%d') at from `tabVisiting Cards`
            where status = 'Applied' and ifnull(doctor, '') != '' group by doctor
        ) c on c.doctor = l.name"""
        card_col = "ifnull(min(c.at), '')"
    clinic_join = """
        left join (
            select dl.link_name lead, date_format(min(a.creation), '%%Y-%%m-%%d') at from `tabDynamic Link` dl
            join `tabAddress` a on a.name = dl.parent
            where dl.parenttype = 'Address' and dl.link_doctype = 'Lead'
              and a.address_type in ('Clinic', 'Hospital') and ifnull(a.custom_latitude, '') != ''
            group by dl.link_name
        ) g on g.lead = l.name"""
    clinic_col = "ifnull(min(g.at), '')"

    today = frappe.utils.today()
    WEEKS = 8

    def week_of(at):
        # 0 = the oldest of the last 8 weeks ... 7 = the last 7 days; -1 = before
        if not at:
            return -1
        d = frappe.utils.date_diff(today, at)
        if d < 0 or d >= 7 * WEEKS:
            return -1
        return WEEKS - 1 - int(d / 7)

    want_seat = frappe.form_dict.get("seat")
    if want_seat:
        if want_seat not in seen:
            frappe.throw("Not your team", frappe.PermissionError)
        docs = frappe.db.sql("""
            select l.name, l.lead_name, ifnull(l.custom_specialty, ''), ifnull(l.custom_map_town, ifnull(l.city, '')),
                """ + clinic_col + ", " + card_col + """
            from `tabRole Profile Multiselect` r
            join `tabLead` l on l.name = r.parent and l.status = 'Active'
            """ + clinic_join + card_join + """
            where r.parenttype = 'Lead' and r.parentfield = 'custom_role_profile' and r.role_profile_list = %s
            group by l.name
        """, (want_seat,))
        frappe.response["message"] = {
            "allowed": True, "seat": want_seat, "cards": 1 if has_cards else 0, "today": today,
            "cols": ["name", "doctor", "spec", "town", "clinic_at", "card_at"],
            "doctors": docs,
        }
    else:
        rows = frappe.db.sql("""
            select r.parent, r.role_profile_list, """ + clinic_col + ", " + card_col + """
            from `tabRole Profile Multiselect` r
            join `tabLead` l on l.name = r.parent and l.status = 'Active'
            """ + clinic_join + card_join + """
            where r.parenttype = 'Lead' and r.parentfield = 'custom_role_profile' and r.role_profile_list in %s
            group by r.parent, r.role_profile_list
        """, (tuple(team),))

        # each doctor once: its seats, clinic day, card day
        doc = {}
        for row in rows:
            d = doc.get(row[0])
            if not d:
                d = [[], "", ""]
                doc[row[0]] = d
            if row[1] not in d[0]:
                d[0].append(row[1])
            if row[2] and (not d[1] or row[2] < d[1]):
                d[1] = row[2]
            if row[3] and (not d[2] or row[3] < d[2]):
                d[2] = row[3]

        chain = {}
        def chain_of(s):
            if s in chain:
                return chain[s]
            out = []
            k = s
            n = 0
            while k and n < 30:
                out.append(k)
                k = up.get(k, "")
                n = n + 1
            chain[s] = out
            return out

        # per seat: [doctors, clinic, card, both], its own doctors the same,
        # map pins / cards per week (last 8), the last capture day, and the
        # doctors DONE TODAY (map + card, the later of the two today), team / own
        agg = {}
        own = {}
        tdn = {}
        tdo = {}
        wkm = {}
        wkc = {}
        last = {}
        for s in team:
            agg[s] = [0, 0, 0, 0]
            own[s] = [0, 0, 0, 0]
            wkm[s] = [0] * WEEKS
            wkc[s] = [0] * WEEKS
            last[s] = ""
            tdn[s] = 0
            tdo[s] = 0
        for lead in doc:
            d = doc[lead]
            cl = 1 if d[1] else 0
            cd = 1 if d[2] else 0
            flags = [1, cl, cd, 1 if (cl and cd) else 0]
            wm = week_of(d[1])
            wc = week_of(d[2])
            latest = d[1] if d[1] > d[2] else d[2]
            done_today = 1 if (cl and cd and latest == today) else 0
            hit = {}
            for s in d[0]:
                o = own[s]
                for j in range(4):
                    o[j] = o[j] + flags[j]
                tdo[s] = tdo[s] + done_today
                for a in chain_of(s):
                    hit[a] = 1
            for a in hit:
                g = agg[a]
                for j in range(4):
                    g[j] = g[j] + flags[j]
                if wm >= 0:
                    wkm[a][wm] = wkm[a][wm] + 1
                if wc >= 0:
                    wkc[a][wc] = wkc[a][wc] + 1
                if latest > last[a]:
                    last[a] = latest
                tdn[a] = tdn[a] + done_today

        if frappe.form_dict.get("only") == "total":
            frappe.response["message"] = {
                "allowed": True, "root": root, "cards": 1 if has_cards else 0, "today": today,
                "cols": ["doctors", "clinic", "card", "both"], "total": agg[root],
                "week": [wkm[root][WEEKS - 1], wkc[root][WEEKS - 1]], "last": last[root], "done_today": tdn[root],
            }
        else:
            people = {}
            for row in frappe.db.sql("""
                select name, employee_name, custom_role_profile from `tabEmployee`
                where status = 'Active' and custom_role_profile in %s and employee_name not like 'Vacant%%'
                order by employee_name
            """, (tuple(team),)):
                people.setdefault(row[2], []).append([row[0], row[1]])

            seats = []
            for s in team:
                rp = info.get(s) or [s, "", "", ""]
                seats.append([s, up.get(s, ""), rp[2], rp[3], people.get(s, [])] + agg[s] + own[s] + [wkm[s], wkc[s], last[s], tdn[s], tdo[s]])
            frappe.response["message"] = {
                "allowed": True, "at": frappe.utils.now(), "today": today, "root": root, "cards": 1 if has_cards else 0,
                "me": {"emp": me[0][0] if me else "", "name": me[0][1] if me else frappe.session.user, "seat": my_seat},
                "cols": ["seat", "parent", "hq", "dept", "people", "doctors", "clinic", "card", "both",
                         "own_doctors", "own_clinic", "own_card", "own_both", "wk_map", "wk_card", "last",
                         "done_today", "own_done_today"],
                "seats": seats,
            }
