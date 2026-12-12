# =====================================================================
# SERVER SCRIPT — the source of truth for the ERP's copy. Keep in step.
#
#   Name          : Secondary Data Entry Permission Query
#   Script Type   : Permission Query
#   Reference     : Secondary Data Entry
#
# BE (12 Dec 2026): a BE reads every stockist of THEIR HQ AND TEAM, not only
# the ones mapped to their own seat — so the Secondary page and the Home card
# show the whole HQ. HQ and team come from the seat's Role Profile
# (custom_territory, custom_department): a stockist counts when its Role
# Profile table names any seat with that territory and department (the BE's
# own seat always counts). A seat without a territory keeps the old rule:
# its own stockists only.
#
# ENTRY IS NOT WIDENED: Elbrit Secondary Entry reads only the seat's own
# lines (filter on Secondary Data Table.custom_role_profile), "Add stockist"
# offers only the seat's own stockists, and the Seat Guard refuses a BE any
# change to another seat's lines or to a stockist the seat is not mapped to.
#
# ABM / RBM / SM: unchanged (User Permission buckets).
# =====================================================================

user = frappe.session.user
role_profile = frappe.db.get_value("User", user, "role_profile_name") or ""

SALES_PREFIXES = ("ABM", "BE", "RBM", "SM")

def in_clause(values):
    return ", ".join([frappe.db.escape(v) for v in values])

if user == "Administrator" or not role_profile.startswith(SALES_PREFIXES):
    conditions = ""

elif role_profile.startswith("BE"):
    seat_info = frappe.db.get_value("Role Profile", role_profile,
                                    ["custom_territory", "custom_department"], as_dict=True) or {}
    seat_hq = seat_info.get("custom_territory") or ""
    seat_dept = seat_info.get("custom_department") or ""
    seat_match = "role_profile_list = " + frappe.db.escape(role_profile)
    if seat_hq:
        peers = "SELECT name FROM `tabRole Profile` WHERE custom_territory = " + frappe.db.escape(seat_hq)
        if seat_dept:
            peers = peers + " AND custom_department = " + frappe.db.escape(seat_dept)
        seat_match = "(" + seat_match + " OR role_profile_list IN (" + peers + "))"
    conditions = (
        "`tabSecondary Data Entry`.distributor IN (SELECT DISTINCT parent FROM `tabRole Profile Multiselect` "
        "WHERE parenttype = 'Customer' AND " + seat_match + ")"
    )

else:
    perms = frappe.db.sql(
        "SELECT allow, for_value FROM `tabUser Permission` WHERE user = %s",
        user, as_dict=True
    )

    buckets = {}
    for p in perms:
        buckets.setdefault(p["allow"], []).append(p["for_value"])

    clauses = []

    if "Customer" in buckets:
        clauses.append("`tabSecondary Data Entry`.distributor IN (" + in_clause(buckets["Customer"]) + ")")

    if "Territory" in buckets:
        clauses.append(
            "`tabSecondary Data Entry`.distributor IN (SELECT name FROM `tabCustomer` "
            "WHERE territory IN (" + in_clause(buckets["Territory"]) + "))"
        )

    if "Department" in buckets:
        depts = frappe.db.sql(
            "SELECT DISTINCT d.name FROM `tabDepartment` d "
            "JOIN `tabDepartment` p ON p.name IN (" + in_clause(buckets["Department"]) + ") "
            "WHERE d.lft >= p.lft AND d.rgt <= p.rgt",
            as_dict=True
        )
        names = [r["name"] for r in depts]
        if names:
            clauses.append(
                "`tabSecondary Data Entry`.distributor IN (SELECT DISTINCT parent FROM `tabRole Profile Multiselect` "
                "WHERE parenttype = 'Customer' AND department IN (" + in_clause(names) + "))"
            )

    conditions = " AND ".join(clauses) if clauses else ""
