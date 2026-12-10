# SYSTEM CONSOLE -- PROD, 9 Dec 2026: SETTLEMENT FOR RBM AND ABOVE.
# Server Script "Settlement API", 3 exact spots:
# 1. a BE or ABM can no longer add a bill, send bills or ask for cash ("Settlement is for RBM and above.");
#    bills they already sent still go through their approvals as before.
# 2. RBM, SRBM and DEPUTY RBM: no bill-kind limit any more -- a hotel, food, fuel or travel bill is taken
#    as an own expense, the same as SM / ZSM.
# 3. the "settings" answer says settle_open (false for a BE / ABM).
# Base = the live script of 2 Dec 2026 15:44 (= repo). Any spot not matching exactly once: NOTHING is saved.
# The old script is kept as a private File on the Server Script.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
PAIRS = [['    "ta_da_levels": ["BE", "ABM", "RBM", "SRBM", "DEPUTY RBM"],\n', '    # 9 Dec 2026 (the user): settlement is for RBM and above -- a BE or ABM adds\n    # no bill, sends none and asks for no cash (bills already sent still finish\n    # their approvals); RBM, SRBM and DEPUTY RBM claim any kind, as SM / ZSM do\n    "ta_da_levels": ["BE", "ABM"],\n    "no_settle_levels": ["BE", "ABM"],\n'], ['TA_DA_BLOCK = MY_LEVEL in BOOKING["ta_da_levels"]\n', 'TA_DA_BLOCK = MY_LEVEL in BOOKING["ta_da_levels"]\n# 9 Dec 2026 (the user): no settlement for a BE or ABM -- RBM and above only\nNO_SETTLE = MY_LEVEL in BOOKING["no_settle_levels"]\nif NO_SETTLE and action in ("add_bill", "send_bills", "send_cash"):\n    frappe.throw("Settlement is for RBM and above.", frappe.PermissionError)\n'], ['"ta_da_block": TA_DA_BLOCK, "all_kinds": every,', '"ta_da_block": TA_DA_BLOCK, "settle_open": not NO_SETTLE, "all_kinds": every,']]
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
        frappe.get_doc({"doctype": "File", "file_name": "settlement-api-before-rbm-up-" + STAMP + ".py", "content": sc.script,
                        "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
        sc.script = new
        sc.save(ignore_permissions=True)
    print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
