# SYSTEM CONSOLE -- PROD, 7 Dec 2026: NUMBERED RBM / SM SEATS PASS THE "Approval flow" WORKFLOW CONDITIONS TOO.
# Why: 2 Dec patched the 8 Server Scripts (extra_seats_numbered_console.py), so the app OFFERS an RBM2 seat
#   Rework / Approve on their team's trackers. But the workflow's own transition conditions still test
#   (role_profile_name).split("-")[0] in ("RBM", "SRBM", "Deputy RBM", "SM") -> "RBM2" is not "RBM" -> the ERP
#   refuses: "Not a valid Workflow Action". Hit: E01336 Balaji (RBM2-CND-CH-CHE), Doctor Support rework, 7 Dec.
# Fix: drop trailing digits before the test ("RBM2" -> "RBM"), same as the scripts.
#   15 transitions on 7 Dec (rows 41-55): 10 Approve/Revisit on "<X> Approval Waiting" (fallback / extra approver)
#   + 5 "Elbrit Rework Approved" Revisit on "<X> Approved and Waiting for Verification", for ABM/RBM/SM/GM/CEO.
# All-or-nothing: if a condition mentions EXTRA seats but has no spot to patch, NOTHING is saved.
# Every transition's old condition is kept as a private JSON File on the workflow. Safe to re-run.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.

DRY = True
W = "WOULD " if DRY else ""
WF = "Approval flow"
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
OLD = '.split("-")[0] in ("RBM"'
NEW = '.split("-")[0].rstrip("0123456789") in ("RBM"'

wf = frappe.get_doc("Workflow", WF)
todo = 0
bad = []
for t in wf.transitions:
    c = t.condition or ""
    if c.count(OLD):
        todo = todo + 1
        print(W + "patch row " + str(t.idx) + ": " + (t.state or "") + " -> " + (t.action or "") + " [" + (t.allowed or "") + "]")
    elif c.count(NEW):
        print("row " + str(t.idx) + ": already patched")
    elif '"Deputy RBM"' in c:
        bad.append(t.idx)
        print("row " + str(t.idx) + ": seat test but not the expected text -- check by hand")

if bad:
    print("STOPPED -- " + str(len(bad)) + " row(s) not the expected version; nothing changed.")
elif not todo:
    print("nothing to do.")
else:
    if not DRY:
        keep = []
        for t in wf.transitions:
            keep.append({"idx": t.idx, "name": t.name, "state": t.state, "action": t.action,
                         "allowed": t.allowed, "condition": t.condition or ""})
        frappe.get_doc({"doctype": "File",
                        "file_name": "before-numbered-seats-" + STAMP + ".json",
                        "content": json.dumps(keep, indent=1), "is_private": 1,
                        "attached_to_doctype": "Workflow", "attached_to_name": WF}).insert(ignore_permissions=True)
        for t in wf.transitions:
            if (t.condition or "").count(OLD):
                t.condition = t.condition.replace(OLD, NEW)
        wf.save(ignore_permissions=True)
    print("dry run -- nothing changed." if DRY else "done: " + str(todo) + " transition(s). (saved only if Commit was ticked)")
