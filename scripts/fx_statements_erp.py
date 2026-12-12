"""Upload each Field Expense Statement PDF to the PROD ERP (private, attached to the Employee) and email it
to the employee from the ERP (Communication on the Employee -> Email Queue -> Elbrit Notifications).

Token: ERP_WRITE_TOKEN="api_key:api_secret" in .env.local (git-ignored) or the environment.
ERP_URL defaults to https://erp.elbrit.org.

    python -I scripts/fx_statements_erp.py whoami
    python -I scripts/fx_statements_erp.py test --folder "<folder>" --emp E01039 --to a@x.com --to b@y.com
    python -I scripts/fx_statements_erp.py all  --folder "<folder>" [--send]      # dry run without --send

Every upload/send is logged to <folder>.erp-sent.csv; a re-run skips what is logged there.
"""
import argparse
import csv
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PREFIX = "Field Expense Statement Oct 2026 - "
MONTH = "October 2026"
SUBJECT = "ELBRIT Field Expense Statement for " + MONTH
SENDER = "notifications@elbrit.org"
SENDER_NAME = "Elbrit Notifications"


def env(key, default=""):
    v = os.environ.get(key, "")
    f = ROOT / ".env.local"
    if not v and f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith(key + "="):
                v = line.split("=", 1)[1].strip().strip('"').strip("'")
    return v or default


URL = env("ERP_URL", "https://erp.elbrit.org").rstrip("/")
TOKEN = env("ERP_WRITE_TOKEN")


def call(method, path, data=None, body=None, ctype=None):
    if not TOKEN:
        sys.exit("No ERP_WRITE_TOKEN (env or .env.local). Nothing done.")
    req = urllib.request.Request(URL + path, method=method, data=body)
    req.add_header("Authorization", "token " + TOKEN)
    req.add_header("Accept", "application/json")
    if data is not None:
        req.data = json.dumps(data).encode()
        req.add_header("Content-Type", "application/json")
    elif ctype:
        req.add_header("Content-Type", ctype)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        sys.exit("ERP %s %s -> HTTP %s: %s" % (method, path, e.code, e.read()[:800].decode("utf-8", "replace")))


def statements(folder):
    out = {}
    for pdf in sorted(Path(folder).glob("*.pdf")):
        n = pdf.name
        if not n.startswith(PREFIX) or not n.endswith(").pdf") or "(" not in n:
            continue
        i = n.rfind("(")
        out[n[i + 1:-5].strip()] = {"name": n[len(PREFIX):i].strip(), "pdf": pdf}
    return out


def employees():
    q = urllib.parse.urlencode({"fields": json.dumps(["name", "employee_name", "personal_email", "status"]),
                                "limit_page_length": 0})
    return {r["name"]: r for r in call("GET", "/api/resource/Employee?" + q)["data"]}


def good_email(x):
    x = (x or "").strip()
    return bool(x) and " " not in x and x.count("@") == 1 and "." in x.split("@")[1]


def upload(emp, pdf):
    # already uploaded for this employee? reuse the newest
    q = urllib.parse.urlencode({"fields": json.dumps(["name", "file_url"]), "order_by": "creation desc",
                                "filters": json.dumps([["file_name", "=", pdf.name], ["attached_to_doctype", "=", "Employee"],
                                                       ["attached_to_name", "=", emp]])})
    got = call("GET", "/api/resource/File?" + q)["data"]
    if got:
        return got[0]["name"]
    b = "----fx" + uuid.uuid4().hex
    parts = []
    for k, v in (("is_private", "1"), ("doctype", "Employee"), ("docname", emp), ("folder", "Home/Attachments")):
        parts.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n" % (b, k, v)).encode())
    parts.append(("--%s\r\nContent-Disposition: form-data; name=\"file\"; filename=\"%s\"\r\n"
                  "Content-Type: application/pdf\r\n\r\n" % (b, pdf.name)).encode())
    parts.append(pdf.read_bytes())
    parts.append(("\r\n--%s--\r\n" % b).encode())
    r = call("POST", "/api/method/upload_file", body=b"".join(parts), ctype="multipart/form-data; boundary=" + b)
    return r["message"]["name"]


def send(emp, name, to, file_id):
    content = ("<p>Dear <strong>" + name + "</strong>,</p>"
               "<p>Please find attached your field expense statement for <strong>" + MONTH + "</strong>.</p>"
               "<p>For any queries regarding your statement, please contact the HR team at "
               "<a href=\"mailto:hr@elbrit.org\">hr@elbrit.org</a>.</p>"
               "<p>Best Regards,<br><strong>HR Team</strong><br><strong>Elbrit Lifesciences Private Limited</strong></p>")
    r = call("POST", "/api/method/frappe.core.doctype.communication.email.make", data={
        "doctype": "Employee", "name": emp, "recipients": to, "subject": SUBJECT, "content": content,
        "sender": SENDER, "sender_full_name": SENDER_NAME, "send_email": 1, "communication_medium": "Email",
        "attachments": json.dumps([file_id]), "print_letterhead": 0})
    return (r.get("message") or {}).get("name", "")


def logrow(folder, row):
    log = Path(str(folder).rstrip("/\\") + ".erp-sent.csv")
    new = not log.exists()
    with open(log, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["employee", "email", "file", "communication", "mode", "at"])
        w.writerow(row + [time.strftime("%Y-%m-%d %H:%M:%S")])


def logged(folder):
    log = Path(str(folder).rstrip("/\\") + ".erp-sent.csv")
    if not log.exists():
        return set()
    with open(log, newline="", encoding="utf-8") as f:
        return {(r["employee"], r["email"].lower()) for r in csv.DictReader(f) if r["mode"] == "all"}


p = argparse.ArgumentParser()
sp = p.add_subparsers(dest="cmd", required=True)
sp.add_parser("whoami")
t = sp.add_parser("test")
t.add_argument("--folder", required=True)
t.add_argument("--emp", required=True)
t.add_argument("--to", action="append", required=True)
al = sp.add_parser("all")
al.add_argument("--folder", required=True)
al.add_argument("--send", action="store_true")
al.add_argument("--upload-only", action="store_true", help="upload every statement (private, on its Employee); send nothing")
a = p.parse_args()

if a.cmd == "whoami":
    print(URL, "->", call("GET", "/api/method/frappe.auth.get_logged_user").get("message"))
elif a.cmd == "test":
    st = statements(a.folder).get(a.emp)
    if not st:
        sys.exit("No statement PDF for " + a.emp)
    fid = upload(a.emp, st["pdf"])
    print("uploaded (private, on Employee %s): %s -> File %s" % (a.emp, st["pdf"].name, fid))
    for to in a.to:
        c = send(a.emp, st["name"], to, fid)
        logrow(a.folder, [a.emp, to, st["pdf"].name, c, "test"])
        print("queued -> %s  (Communication %s)" % (to, c))
else:
    st = statements(a.folder)
    emps = employees()
    done = logged(a.folder)
    jobs, skipped = [], []
    for emp in sorted(st):
        e = emps.get(emp)
        to = (e or {}).get("personal_email") or ""
        if not e:
            skipped.append(emp + " " + st[emp]["name"] + ": no such Employee")
        elif not good_email(to):
            skipped.append(emp + " " + st[emp]["name"] + ": no valid personal email (" + to + ")")
        elif (emp, to.strip().lower()) in done:
            skipped.append(emp + " " + st[emp]["name"] + ": already sent to " + to)
        else:
            jobs.append((emp, to.strip()))
    for emp, to in jobs:
        print(("send " if a.send else "WOULD send ") + emp + " " + st[emp]["name"] + " -> " + to)
    print("\n%d statements in folder, %d to send, %d skipped" % (len(st), len(jobs), len(skipped)))
    for x in skipped:
        print("  skipped " + x)
    if a.upload_only:
        ups = [emp for emp in sorted(st) if emp in emps]
        print("\nUPLOAD ONLY -- %d statements (no mail is sent)" % len(ups))
        for i, emp in enumerate(ups, 1):
            fid = upload(emp, st[emp]["pdf"])
            logrow(a.folder, [emp, "", st[emp]["pdf"].name, fid, "upload"])
            print("%d/%d uploaded %s -> File %s" % (i, len(ups), emp, fid), flush=True)
        print("upload done -- nothing sent.")
    elif not a.send:
        print("dry run -- nothing uploaded or sent.")
    else:
        for i, (emp, to) in enumerate(jobs, 1):
            fid = upload(emp, st[emp]["pdf"])
            c = send(emp, st[emp]["name"], to, fid)
            logrow(a.folder, [emp, to, st[emp]["pdf"].name, c, "all"])
            print("%d/%d %s -> %s (File %s, Communication %s)" % (i, len(jobs), emp, to, fid, c))
