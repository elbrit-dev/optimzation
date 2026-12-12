# SYSTEM CONSOLE -- PROD, 2 Dec 2026: EMAIL THE OCTOBER 2026 FIELD EXPENSE STATEMENTS FROM THE ERP.
# The PDFs ("Field Expense Statement Oct 2026 - <Name> (<EmployeeID>).pdf") are uploaded first as PRIVATE
# files (ERP > File > Upload, tick Private). This finds them by the employee ID in the file name and mails
# each one from the default outgoing account (Elbrit Notifications), like the payslips.
# Paste into ERP > System Console (type Python), as Administrator.
#   STEP 1 -- test:  MODE = "TEST", DRY = False, TICK "Commit", Execute -> TEST_EMP's statement to each TEST_TO,
#                    one mail per address, worded exactly as the employee gets it.
#   STEP 2 -- all:   MODE = "ALL",  DRY = True,  "Commit" unticked, Execute -> read the list.
#   STEP 3 -- all:   MODE = "ALL",  DRY = False, TICK "Commit", Execute.
# Safe to re-run in ALL: a statement already queued/sent to that same address is skipped.

MODE = "TEST"            # "TEST" or "ALL"
DRY = True
PREFIX = "Field Expense Statement Oct 2026 - "
MONTH = "October 2026"
TEST_EMP = "E01039"
TEST_TO = ["bbharanidharan43@gmail.com", "s.vickie14@gmail.com"]   # Baranidharan, Vignesh Kumar S (personal)
W = "WOULD " if DRY else ""


def good_email(x):
    x = (x or "").strip()
    if not x or " " in x or x.count("@") != 1:
        return False
    host = x.split("@")[1]
    return "." in host and not host.startswith(".") and not host.endswith(".")


def emp_of(fname):
    # "... - Name (E01039).pdf" -> ("E01039", "Name")
    if not fname.lower().endswith(").pdf") or "(" not in fname:
        return "", ""
    i = fname.rfind("(")
    return fname[i + 1:-5].strip(), fname[len(PREFIX):i].strip()


# newest upload per employee
files = frappe.get_all("File", filters={"file_name": ["like", PREFIX + "%"], "is_folder": 0},
                       fields=["name", "file_name", "file_size", "is_private", "creation"], order_by="creation desc")
latest = {}
for f in files:
    emp, nm = emp_of(f.file_name)
    if emp and emp not in latest:
        latest[emp] = {"file": f, "name": nm}
print("uploaded statements found: " + str(len(latest)) + " employees (" + str(len(files)) + " files)")
for emp in latest:
    if not latest[emp]["file"].is_private:
        print("  WARNING public file (anyone with the link can open it): " + latest[emp]["file"].file_name)

jobs = []
skipped = []
if MODE == "TEST":
    if TEST_EMP not in latest:
        print("STOPPED -- no uploaded statement for " + TEST_EMP + "; upload it first (Private).")
    else:
        for to in TEST_TO:
            jobs.append([TEST_EMP, to])
else:
    for emp in sorted(latest.keys()):
        to = (frappe.db.get_value("Employee", emp, "personal_email") or "").strip()
        if not good_email(to):
            skipped.append(emp + " " + latest[emp]["name"] + ": no valid personal email (" + str(to) + ")")
        else:
            jobs.append([emp, to])

# already queued/sent (not failed) -> {(file, recipient)}
done = set()
fids = [latest[j[0]]["file"].name for j in jobs]
if fids:
    qmap = {}
    for q in frappe.get_all("Email Queue", filters={"reference_doctype": "File", "reference_name": ["in", fids],
                                                   "status": ["not in", ["Error", "Cancelled"]]},
                            fields=["name", "reference_name"]):
        qmap[q.name] = q.reference_name
    if qmap:
        for r in frappe.get_all("Email Queue Recipient", filters={"parent": ["in", list(qmap.keys())]},
                                fields=["parent", "recipient"]):
            done.add((qmap[r.parent], (r.recipient or "").strip().lower()))

sent = 0
for j in jobs:
    emp = j[0]
    to = j[1]
    f = latest[emp]["file"]
    nm = latest[emp]["name"]
    if MODE != "TEST" and (f.name, to.lower()) in done:
        skipped.append(emp + " " + nm + ": already sent to " + to)
        continue
    subject = "ELBRIT Field Expense Statement for " + MONTH
    message = ("<p>Dear <strong>" + nm + "</strong>,</p>"
               "<p>Please find attached your field expense statement for <strong>" + MONTH + "</strong>.</p>"
               "<p>For any queries regarding your statement, please contact the HR team at "
               "<a href=\"mailto:hr@elbrit.org\">hr@elbrit.org</a>.</p>"
               "<p>Best Regards,<br><strong>HR Team</strong><br><strong>Elbrit Lifesciences Private Limited</strong></p>")
    mb = round((f.file_size or 0) / 1048576.0, 1)
    print(W + "send " + f.file_name + " (" + str(mb) + " MB) -> " + to)
    if not DRY:
        frappe.sendmail(recipients=[to], subject=subject, message=message,
                        attachments=[{"fid": f.name}],
                        reference_doctype="File", reference_name=f.name,
                        add_unsubscribe_link=0)
    sent += 1

print("")
print(MODE + ": " + W + "queue " + str(sent) + ", skipped " + str(len(skipped)))
for x in skipped:
    print("  skipped " + x)
print("dry run -- nothing sent." if DRY else "queued. (sent only if Commit was ticked; check Email Queue)")
