# SYSTEM CONSOLE -- PROD, 2 Dec 2026: SETTLEMENT DATE WINDOW = NOVEMBER, FOR FIELD STAFF ONLY.
# 1. Settlement Settings "Bills from / Bills to": 1 Oct-31 Oct 2026 -> 1 Nov-30 Nov 2026. It limits the field staff
#    (BE, ABM, RBM, SRBM, DEPUTY RBM, SM, ZSM, GM) only.
# 2. Server Script "Settlement API": that window is for the field staff only. Everyone else (PMT, HR, IT, Accounts,
#    ... and the CEO) can add and send a bill of the LAST 2 MONTHS AND THIS MONTH UP TO TODAY (today: 1 Oct - 2 Dec;
#    from 1 Jan: 1 Nov - today), and it goes through the approvals as usual. Never a future date, for anyone.
# The app takes the window from the server per person, so no app change is needed.
# The script spot must match exactly once, else NOTHING is saved (settings included). Old script kept as a File.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
OLD = 'FIELD = MY_LEVEL in BOOKING["field_levels"]\nTA_DA_BLOCK = MY_LEVEL in BOOKING["ta_da_levels"]\n'
NEW = 'FIELD = MY_LEVEL in BOOKING["field_levels"]\nTA_DA_BLOCK = MY_LEVEL in BOOKING["ta_da_levels"]\n# 2 Dec 2026 (the user): the bills\' date window (Bills from / Bills to) is for the\n# field staff only -- office staff (PMT, HR, IT, ...) add and send a bill of the\n# last 2 months and this month up to today (on 2 Dec: 1 Oct - 2 Dec), never a\n# future date; it goes through the approvals as usual\nif not FIELD:\n    BILLS_FROM = str(frappe.utils.add_months(frappe.utils.get_first_day(frappe.utils.today()), -2))[:10]\n    BILLS_TO = ""\n    WINDOW_TEXT = "Settlement is open only for bills dated " + frappe.utils.formatdate(BILLS_FROM, "d MMM yyyy") + " to today."\n'
FROM = "2026-11-01"
TO = "2026-11-30"
st = frappe.get_doc("Settlement Settings")
was = str(st.get("custom_bills_from") or "")[:10] + " to " + str(st.get("custom_bills_to") or "")[:10]
sc = frappe.get_doc("Server Script", "Settlement API")
src = (sc.script or "").replace(chr(13) + chr(10), chr(10))
patch = ""
if src.count(NEW) == 1:
    print("2. Settlement API already applies the window to field staff only")
elif src.count(OLD) == 1:
    patch = "go"
    print("2. " + W + "patch Server Script Settlement API (1 spot): the window for field staff only")
else:
    patch = "stop"
if patch == "stop":
    print("STOPPED -- the Settlement API is not the expected version; nothing changed.")
else:
    if was == FROM + " to " + TO:
        print("1. field staff's bill window already " + was)
    else:
        print("1. " + W + "set the field staff's bill window: " + was + " -> " + FROM + " to " + TO)
        if not DRY:
            st.custom_bills_from = FROM
            st.custom_bills_to = TO
            st.save(ignore_permissions=True)
    if patch == "go" and not DRY:
        frappe.get_doc({"doctype": "File", "file_name": "settlement-api-before-window-field-only-" + STAMP + ".py", "content": sc.script,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
        sc.script = src.replace(OLD, NEW)
        sc.save(ignore_permissions=True)
    print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
