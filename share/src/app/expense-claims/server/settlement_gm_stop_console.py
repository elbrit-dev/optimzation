# SYSTEM CONSOLE -- PROD, 10 Dec 2026: THE SETTLEMENT CHAIN STOPS AT THE GM.
# Server Script "Settlement API", 4 exact spots:
# 1. header comment.
# 2. chain_of: the line up stops at the GM -- no CEO step after a GM. With no GM in the line (the GM's
#    own bill, a back-office head reporting straight to the CEO) it still ends with the CEO (the user's pick).
# 3-4. approve_one: a GM's approval is FINAL (Verified); a request sent before today keeps a CEO step
#    after its GM -- that step is dropped when the GM approves, so nothing reaches the CEO's batches.
# Base = the live script of 10 Dec 2026 13:15 (= repo). Any spot not matching exactly once: NOTHING is saved.
# The old script is kept as a private File on the Server Script.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
PAIRS = [["# Settlement approval: a request goes up the requester's reporting line --\n# BE > ABM > RBM > SM/ZSM > GM > CEO -- one approver at a time.\n#\n", "# Settlement approval: a request goes up the requester's reporting line --\n# BE > ABM > RBM > SM/ZSM > GM -- one approver at a time; the GM's approval is\n# final (10 Dec 2026, the user). The CEO approves only where no GM is in the\n# line: the GM's own bills and the back-office heads who report to him.\n#\n"], ['def chain_of(emp_name, ceo_user, ceo_designation, levels):\n    # [{user, name, level}] up the reporting line, ending with the CEO\n    out = []\n', "def chain_of(emp_name, ceo_user, ceo_designation, levels):\n    # [{user, name, level}] up the reporting line, ending with the GM -- or,\n    # with no GM in the line (the GM's own bill, a back-office head reporting\n    # straight to the CEO), with the CEO (10 Dec 2026, the user)\n    out = []\n"], ['            out.append({"user": m.user_id, "name": m.employee_name, "level": lv})\n            if lv == "CEO":\n                ceo = True\n', '            out.append({"user": m.user_id, "name": m.employee_name, "level": lv})\n            if lv == "CEO" or lv == "GM":\n                ceo = True\n'], ['    step.decision = "Approved"\n    if i + 1 < len(d.steps):\n', '    step.decision = "Approved"\n    # 10 Dec 2026 (the user): the chain stops at the GM -- the GM\'s approval is\n    # final; a request sent before keeps a CEO step after the GM: dropped here\n    if str(step.level or "").upper() == "GM" and i + 1 < len(d.steps):\n        d.set("steps", d.steps[:i + 1])\n    if i + 1 < len(d.steps):\n']]
sc = frappe.get_doc("Server Script", "Settlement API")
src = (sc.script or "").replace(chr(13) + chr(10), chr(10))
new = src
state = "go"
done = 0
for i in range(len(PAIRS)):
    o = PAIRS[i][0]
    n = PAIRS[i][1]
    if new.count(n) == 1:
        done = done + 1
        print(str(i + 1) + ". already in place")
    elif new.count(o) == 1:
        new = new.replace(o, n)
        print(str(i + 1) + ". " + W + "patch")
    else:
        state = "stop"
        print(str(i + 1) + ". NOT FOUND exactly once")
if state == "stop":
    print("STOPPED -- the Settlement API is not the expected version; nothing changed.")
elif done == len(PAIRS):
    print("nothing to do -- already patched.")
else:
    if not DRY:
        frappe.get_doc({"doctype": "File", "file_name": "settlement-api-before-gm-stop-" + STAMP + ".py", "content": sc.script,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
        sc.script = new
        sc.save(ignore_permissions=True)
    print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
