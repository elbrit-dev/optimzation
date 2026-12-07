# SYSTEM CONSOLE -- PROD, 7 Dec 2026: TA/DA HELP = ONE REQUEST PER TRIP (+ a file on a reply).
# Why: the app no longer offers "Resolved. Still wrong? Raise a new request". A trip that has a
#   request opens straight into its chat; "Reopen" + a message on a RESOLVED one must REOPEN it,
#   not be refused ("This request is closed -- raise a new one"). A reply may carry a bill photo.
# Patches the live Server Script "Field Trip Help API" (method field_trip_help) in 5 spots:
#   1) raise        -- refuses a second trip request ("write in it instead"); settlement help unchanged.
#   2) reply input  -- file=<file_url>: the caller's own private, unattached File (as raise); a reply
#                      with a file may have no words.
#   3) reply reopen -- on Completed / Cancelled: Task back to Open (completed_on cleared), the
#                      assignee's ToDo reopened (or a new one).
#   4) reply text   -- the comment ends "Bill attached: open it" (a link); the File goes on the Task.
#   5) reply answer -- carries reopened: 0 | 1.
# Source: share/src/app/field-expense/server/field_trip_help_api.py (same code).
# All-or-nothing: if any spot is not the expected text, NOTHING is saved. The old script is kept
# as a private File on the Server Script. Safe to re-run.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.
# RUN THIS BEFORE (or with) the app release: until then a reply on a resolved request is refused.

DRY = True
W = "WOULD " if DRY else ""
NAME = "Field Trip Help API"
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
NL = chr(10)
Q = chr(34)
BS = chr(92)

A_OLD = '    open_now = frappe.get_all("Task", filters={"owner": user, "project": PROJECT, "exp_start_date": d_from,'
A_NEW = NL.join([
    '    # 7 Dec 2026: ONE request per trip -- a trip that has one continues in it (a reply reopens it)',
    '    if str(fd.get("source") or "") != "settlement":',
    '        had = frappe.get_all("Task", filters=mine, pluck="name", order_by="creation desc", limit_page_length=1)',
    '        if had:',
    '            frappe.throw("This trip already has a request (" + had[0] + ") -- write in it instead.")',
    A_OLD,
])

D_OLD = NL.join([
    '    message = str(fd.get("message") or "").strip()[:1000]',
    '    if len(message) < 2:',
    '        frappe.throw("Write your reply first.")',
])
D_NEW = NL.join([
    '    message = str(fd.get("message") or "").strip()[:1000]',
    '    # 7 Dec 2026: a reply may carry a bill photo / PDF -- only the caller' + "'" + 's own',
    '    # private File, attached to nothing yet (as raise)',
    '    rphoto = None',
    '    rurl = str(fd.get("file") or "").strip()[:300]',
    '    if rurl:',
    '        rhit = frappe.get_all("File", filters={"file_url": rurl, "owner": user, "is_private": 1}, fields=["name", "file_url", "attached_to_name"],',
    '                              order_by="creation desc", limit_page_length=1)',
    '        if not rhit or rhit[0].attached_to_name:',
    '            frappe.throw("That file is not yours to send -- attach it again.")',
    '        rphoto = rhit[0]',
    '    if len(message) < 2 and not rphoto:',
    '        frappe.throw("Write your reply first.")',
])

B_OLD = NL.join([
    '    if t.status in ["Completed", "Cancelled"]:',
    '        frappe.throw("This request is closed -- raise a new one if something is still wrong.")',
])
B_NEW = NL.join([
    '    # 7 Dec 2026: one request per trip -- a reply on a resolved one reopens it,',
    "    # back in the assignee's list (was: \"closed -- raise a new one\")",
    '    reopened = 0',
    '    if t.status in ["Completed", "Cancelled"]:',
    '        frappe.db.set_value("Task", t.name, {"status": "Open", "completed_on": None})',
    '        todo = frappe.get_all("ToDo", filters={"reference_type": "Task", "reference_name": t.name, "allocated_to": ASSIGNEE},',
    '                              fields=["name", "status"], order_by="creation desc", limit_page_length=1)',
    '        if todo:',
    '            if todo[0].status != "Open":',
    '                frappe.db.set_value("ToDo", todo[0].name, "status", "Open")',
    '        else:',
    '            frappe.get_doc({"doctype": "ToDo", "allocated_to": ASSIGNEE, "reference_type": "Task", "reference_name": t.name,',
    '                            "description": "Reopened by the employee", "priority": "Medium", "assigned_by": user}).insert(ignore_permissions=True)',
    '        reopened = 1',
])

E_OLD = NL.join([
    '        "content": esc(message).replace(chr(10), "<br>"),',
    '    }).insert(ignore_permissions=True)',
])
E_NEW = NL.join([
    '        "content": esc(message).replace(chr(10), "<br>")',
    '                   + (("<br><br>" if message else "") + "Bill attached: <a href=' + BS + Q + '" + esc(rphoto.file_url) + "' + BS + Q + '>open it</a>" if rphoto else ""),',
    '    }).insert(ignore_permissions=True)',
    '    if rphoto:',
    '        frappe.db.set_value("File", rphoto.name, {"attached_to_doctype": "Task", "attached_to_name": t.name})',
])

C_OLD = '    frappe.response["message"] = {"ok": 1, "reply": {"by": str(emp.employee_name or user), "mine": True,'
C_NEW = '    frappe.response["message"] = {"ok": 1, "reopened": reopened, "reply": {"by": str(emp.employee_name or user), "mine": True,'

SPOTS = [["raise guard", A_OLD, A_NEW], ["reply input", D_OLD, D_NEW], ["reply reopen", B_OLD, B_NEW],
         ["reply text", E_OLD, E_NEW], ["reply answer", C_OLD, C_NEW]]

if not frappe.db.exists("Server Script", NAME):
    print("STOPPED -- Server Script " + NAME + " not found; nothing changed.")
else:
    doc = frappe.get_doc("Server Script", NAME)
    cur = (doc.script or "").replace(chr(13), "")
    done = 0
    for s in SPOTS:
        if cur.count(s[2]) == 1:
            done = done + 1
    if done == len(SPOTS):
        print("already patched -- nothing to do.")
    else:
        bad = []
        for s in SPOTS:
            n = cur.count(s[1])
            print(s[0] + ": " + ("found" if n == 1 else "found " + str(n) + " times -- expected once"))
            if n != 1:
                bad.append(s[0])
        if bad:
            print("STOPPED -- " + ", ".join(bad) + " not the expected text; nothing changed.")
        else:
            new = cur
            for s in SPOTS:
                new = new.replace(s[1], s[2])
            print(W + "patch Server Script " + NAME + " (" + str(len(cur)) + " -> " + str(len(new)) + " characters)")
            if not DRY:
                frappe.get_doc({"doctype": "File",
                                "file_name": "field-trip-help-before-one-request-" + STAMP + ".py",
                                "content": doc.script or "", "is_private": 1,
                                "attached_to_doctype": "Server Script", "attached_to_name": NAME}).insert(ignore_permissions=True)
                doc.script = new
                doc.save(ignore_permissions=True)
            print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
