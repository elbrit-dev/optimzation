"""Email one manager the Oct 2026 field expense statements of their team (files already on each Employee in ERP).
    python -I scripts/fx_team_statements.py --boss E00182 --emps E00828,E01035,... [--send]
"""
import argparse, csv, json, sys, time, urllib.parse, urllib.request
from pathlib import Path
sys.argv, _a = sys.argv[:1], sys.argv[1:]
import importlib.util
ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("fx", ROOT / "scripts" / "fx_statements_erp.py")
sys.argv += ["whoami"]
src = (ROOT / "scripts" / "fx_statements_erp.py").read_text(encoding="utf-8").split("\np = argparse.ArgumentParser()")[0]
ns = {"__file__": str(ROOT / "scripts" / "fx_statements_erp.py")}
exec(src, ns)
sys.argv = sys.argv[:1] + _a
call, PREFIX, MONTH, SENDER, SENDER_NAME = ns["call"], ns["PREFIX"], ns["MONTH"], ns["SENDER"], ns["SENDER_NAME"]
FOLDER = ROOT / "Field Expense Statements Oct 2026"

p = argparse.ArgumentParser()
p.add_argument("--boss", required=True)
p.add_argument("--emps", required=True)
p.add_argument("--send", action="store_true")
a = p.parse_args()
emps = [e.strip() for e in a.emps.split(",") if e.strip()]
boss = call("GET", "/api/resource/Employee/" + a.boss)["data"]
to = (boss.get("personal_email") or "").strip()
print("to:", boss["employee_name"], a.boss, "->", to)
files, rows = [], []
for emp in emps:
    q = urllib.parse.urlencode({"fields": json.dumps(["name", "file_name", "file_size", "is_private"]), "order_by": "creation desc",
        "filters": json.dumps([["file_name", "like", PREFIX + "%(" + emp + ").pdf"], ["attached_to_doctype", "=", "Employee"],
                               ["attached_to_name", "=", emp]])})
    got = call("GET", "/api/resource/File?" + q)["data"]
    if not got:
        sys.exit("STOP: no uploaded statement in ERP for " + emp)
    f = got[0]
    local = list(FOLDER.glob("*(" + emp + ").pdf"))
    ok = local and local[0].name == f["file_name"] and local[0].stat().st_size == f["file_size"]
    print("  %s  File %s  %s  %.1f MB  private=%s  matches-local=%s" % (emp, f["name"], f["file_name"], f["file_size"] / 1048576, f["is_private"], ok))
    if not ok:
        sys.exit("STOP: ERP file differs from local PDF for " + emp)
    files.append(f["name"])
    rows.append(f["file_name"][len(PREFIX):-4])
if not a.send:
    sys.exit("dry run -- nothing sent.")
items = "".join("<li>" + r + "</li>" for r in rows)
content = ("<p>Dear <strong>" + boss["employee_name"].strip() + "</strong>,</p>"
           "<p>Please find attached the field expense statements for <strong>" + MONTH + "</strong> of your team (" + str(len(rows)) + "):</p>"
           "<ol>" + items + "</ol>"
           "<p>For any queries, please contact the HR team at <a href=\"mailto:hr@elbrit.org\">hr@elbrit.org</a>.</p>"
           "<p>Best Regards,<br><strong>HR Team</strong><br><strong>Elbrit Lifesciences Private Limited</strong></p>")
r = call("POST", "/api/method/frappe.core.doctype.communication.email.make", data={
    "doctype": "Employee", "name": a.boss, "recipients": to,
    "subject": "ELBRIT Field Expense Statements for " + MONTH + " - Your Team",
    "content": content, "sender": SENDER, "sender_full_name": SENDER_NAME, "send_email": 1,
    "communication_medium": "Email", "attachments": json.dumps(files), "print_letterhead": 0})
c = (r.get("message") or {}).get("name", "")
with open(str(FOLDER) + ".erp-sent.csv", "a", newline="", encoding="utf-8") as fh:
    csv.writer(fh).writerow([a.boss, to, "team:" + ",".join(emps), c, "team", time.strftime("%Y-%m-%d %H:%M:%S")])
print("queued -> %s  (Communication %s, %d attachments)" % (to, c, len(files)))
