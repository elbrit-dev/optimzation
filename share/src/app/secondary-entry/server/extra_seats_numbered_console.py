# SYSTEM CONSOLE -- PROD, 2 Dec 2026: NUMBERED RBM / SM SEATS GET THE TEAM WRITE OPTION TOO.
# Why: every RBM / SRBM / Deputy RBM / SM may enter Secondary + Doctor Support for their team (EXTRA_SEATS).
#   The scripts test the seat name's first part: "RBM-CND-CH-CHE".split("-")[0] = "RBM" -> yes.
#   But a second seat in a city is numbered: "RBM2-CND-CH-CHE" -> "RBM2" -> NOT in the list -> no write.
#   Hit: E01336 Balaji Nagarajan (RBM2-CND-CH-CHE), E00499 (RBM2-ELBR-CH-CHE), E01306 (RBM2-AURA-CH-CHE).
# Fix: drop trailing digits before the test ("RBM2" -> "RBM"). ABM2/BE3/KAM1 stay out (not in the list).
# Patches every Server Script holding EXTRA_SEATS (8 on 2 Dec): Secondary Entry/Add, Doctor Support Entry/Add,
#   Ring Nav, Approval Actions, Rework Approved, Operational Tracker Restriction.
# All-or-nothing: if any script has no spot to patch (and is not already patched), NOTHING is saved.
# Each old script is kept as a private File on it. Safe to re-run.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
OLD = '.split("-")[0] in EXTRA_SEATS'
NEW = '.split("-")[0].rstrip("0123456789") in EXTRA_SEATS'

names = frappe.get_all("Server Script", filters=[["script", "like", "%EXTRA_SEATS%"]], pluck="name", order_by="name asc")
todo = []
bad = []
for n in names:
    src = (frappe.db.get_value("Server Script", n, "script") or "").replace(chr(13) + chr(10), chr(10))
    o = src.count(OLD)
    if o:
        todo.append(n)
        print(W + "patch " + n + " (" + str(o) + " spot" + ("s" if o > 1 else "") + ")")
    elif src.count(NEW):
        print(n + ": already patched")
    else:
        bad.append(n)
        print(n + ": EXTRA_SEATS but no expected test -- check by hand")

if bad:
    print("STOPPED -- " + str(len(bad)) + " script(s) not the expected version; nothing changed.")
elif not todo:
    print("nothing to do.")
else:
    if not DRY:
        for n in todo:
            sc = frappe.get_doc("Server Script", n)
            frappe.get_doc({"doctype": "File",
                            "file_name": "before-extra-seats-numbered-" + STAMP + ".py",
                            "content": sc.script, "is_private": 1,
                            "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
            sc.script = (sc.script or "").replace(chr(13) + chr(10), chr(10)).replace(OLD, NEW)
            sc.save(ignore_permissions=True)
    print("dry run -- nothing changed." if DRY else "done: " + str(len(todo)) + " script(s). (saved only if Commit was ticked)")
