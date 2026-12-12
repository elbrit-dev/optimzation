# SYSTEM CONSOLE -- PROD, 1 Dec 2026: EMAIL THE NOVEMBER 2026 PAYSLIPS TO EACH EMPLOYEE'S PERSONAL EMAIL.
# Payroll Entry HR-PRUN-2026-00055 (433 submitted slips, 1-30 Nov). Uses the ERP Email Template "Salary Slip"
# and attaches the PDF in the default "Salary Slip" print format (same file the app downloads). The PDF is
# made when the queue sends each mail, so this run is fast. Sent from the default outgoing account
# (Elbrit Notifications <notifications@elbrit.org>).
# Paste into ERP > System Console (type Python), as Administrator.
#   STEP 1 -- test:  MODE = "TEST", DRY = False, TICK "Commit", Execute -> 1 mail (IN002's slip) to IN002's
#                    personal email, the same way every employee will get theirs.
#   STEP 2 -- all:   MODE = "ALL",  DRY = True,  "Commit" unticked, Execute -> read the list.
#   STEP 3 -- all:   MODE = "ALL",  DRY = False, TICK "Commit", Execute.
# Safe to re-run in ALL: a slip already queued/sent to that same address is skipped.

MODE = "TEST"            # "TEST" or "ALL"
DRY = True
PAYROLL_ENTRY = "HR-PRUN-2026-00055"
TEST_SLIP = "Sal Slip/IN002/00031"
TEST_TO = ""             # "" = the test slip's employee's own personal email (IN002 -> bbharanidharan43@gmail.com)
PRINT_FORMAT = "Salary Slip"
W = "WOULD " if DRY else ""


def good_email(x):
    x = (x or "").strip()
    if not x or " " in x or x.count("@") != 1:
        return False
    host = x.split("@")[1]
    return "." in host and not host.startswith(".") and not host.endswith(".")


tpl = frappe.get_doc("Email Template", "Salary Slip")
body_tpl = tpl.response_html if tpl.use_html else tpl.response

if MODE == "TEST":
    slips = frappe.get_all("Salary Slip", filters={"name": TEST_SLIP, "docstatus": 1},
                           fields=["name", "employee", "employee_name", "start_date"])
else:
    slips = frappe.get_all("Salary Slip", filters={"payroll_entry": PAYROLL_ENTRY, "docstatus": 1},
                           fields=["name", "employee", "employee_name", "start_date"], order_by="employee asc")

# already queued/sent (not failed) -> {(slip, recipient)}
done = set()
names = [s.name for s in slips]
if names:
    queued = frappe.get_all("Email Queue", filters={"reference_doctype": "Salary Slip", "reference_name": ["in", names],
                                                   "status": ["not in", ["Error", "Cancelled"]]},
                            fields=["name", "reference_name"])
    qmap = {}
    for q in queued:
        qmap[q.name] = q.reference_name
    if qmap:
        for r in frappe.get_all("Email Queue Recipient", filters={"parent": ["in", list(qmap.keys())]},
                                fields=["parent", "recipient"]):
            done.add((qmap[r.parent], (r.recipient or "").strip().lower()))

sent = 0
skipped = []
for s in slips:
    to = (frappe.db.get_value("Employee", s.employee, "personal_email") or "").strip()
    if MODE == "TEST" and TEST_TO:
        to = TEST_TO
    if not good_email(to):
        skipped.append(s.employee + " " + s.employee_name + ": no valid personal email (" + str(to) + ")")
        continue
    if MODE != "TEST" and (s.name, to.lower()) in done:
        skipped.append(s.employee + " " + s.employee_name + ": already sent to " + to)
        continue
    ctx = frappe.get_doc("Salary Slip", s.name).as_dict()
    subject = frappe.render_template(tpl.subject, ctx)
    message = frappe.render_template(body_tpl, ctx)
    month = str(s.start_date)[:7]
    print(W + "send " + s.name + " (" + s.employee_name + ") -> " + to + "  | " + subject)
    if not DRY:
        frappe.sendmail(
            recipients=[to],
            subject=subject,
            message=message,
            attachments=[{"print_format_attachment": 1, "doctype": "Salary Slip", "name": s.name,
                          "print_format": PRINT_FORMAT, "file_name": "Payslip-" + month + "-" + s.employee}],
            reference_doctype="Salary Slip",
            reference_name=s.name,
            add_unsubscribe_link=0,
        )
    sent += 1

print("")
print(MODE + ": " + str(len(slips)) + " slips, " + W + "queue " + str(sent) + ", skipped " + str(len(skipped)))
for x in skipped:
    print("  skipped " + x)
print("dry run -- nothing sent." if DRY else "queued. (sent only if Commit was ticked; check Email Queue)")
