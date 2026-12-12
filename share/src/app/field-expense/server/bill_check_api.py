# Server Script "Bill Check API" -- type API, method bill_check (27 Nov 2026).
# The new duplicate-bill check (the user's flowchart "DA bills: classification
# and duplicate check"). UAT first; "Bill Fingerprint API" is not touched.
#
# The app server reads the bill, sorts it into a category and builds its keys
# (lib/billCheck.js), then calls this with the REP'S OWN token:
#   action=check   everything below, nothing written (a settlement bill, the
#                  moment it is read) -> { ok, outcome, reason(s), matched }
#   action=claim   the same, and the bill registered to the rep
#     -> { ok: 1, name, outcome: "Clean" | "Flagged", reasons, matched, task }
#     -> { ok: 0, outcome: "Rejected", reason, matched }  (the attempt is kept
#        as a "Refused" row)
#   action=release name   the rep removed the bill: Released, its Task cancelled
#   action=get name       one of the rep's own bills in use (/api/claims/restore-bill)
#   action=card / mine    the app's copy of a planner bill on every device (as
#                         Bill Fingerprint API's, 25 Nov 2026)
# A settlement bill removed: Released by "Bill Check - settlement bill removed"
# (bill_check_settlement_release.py, Settlement Expense Before Delete).
#
# Params for check / claim: source (Planner | Settlement), ref (trip id or
# Settlement Expense), kind, bill_date, amount, vendor, bill_no, file_url,
# file_hash, image_hash, category (A-E), category_why, fy, irn, gstin,
# gst_key, phone, phone_key, serial, book_key, utr, handwritten, altered,
# unclear, read_json.
#
# REJECTED only on an exact or a solid key, against every bill in use (any
# employee, any category, any date):
#   the same file (SHA-256) . IRN . GSTIN|inv no|date . phone|bill no|date .
#   vendor|serial . UTR   (date = the bill's exact day, 27 Nov 2026)
# FLAGGED on the flowchart's soft signals only (no total, 27 Nov 2026):
#   ALTERED          the reader saw an amount, date or number overwritten
#   LOW CONFIDENCE   part of the bill not read clearly, or typed in by hand
#   IMAGE            a near-identical photo
#   FUZZY            the same shop (GSTIN, phone or name) and the same bill no
# CLEAN otherwise.
#
# EVERY FLAGGED BILL BECOMES A TASK for the reporting officer, in the same
# request as its row: if the Task cannot be made, nothing is saved and the
# rep is told -- a flagged bill never goes in without its Task.
# The reporting officer = the active holder of the PARENT ROLE PROFILE of the
# rep's seat (Employee.custom_role_profile -> Role Profile.parent_role_profile);
# a vacant parent seat -> the one above it.
# The Task (project "Expense claim") carries both photos -- this bill and the
# matched one -- as File copies attached to it, so whoever may open the Task
# may open them; assigned (ToDo) and shared with the reporting officer.
#
# Reps cannot read Bill Check (System Manager / HR Manager only): this script
# reads with get_all and writes with ignore_permissions.
# safe_exec: no import, no .format(), no set literals, no tuple unpacking,
# and a def sees only its own arguments.

PROJECT = "PROJ-2026-2027-0016"               # "Expense claim"
KEYS = ["irn", "gst_key", "phone_key", "book_key", "utr"]
KEY_WHY = {
    "irn": "the same e-invoice (IRN)",
    "gst_key": "the same GST invoice (GSTIN, invoice no, date)",
    "phone_key": "the same printed bill (phone, bill no, date)",
    "book_key": "the same bill-book page (vendor, serial)",
    "utr": "the same UPI payment (UTR)",
}


def esc(s):
    return str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def no_key(s):
    # lib/billCheck.js billNoKey: bill_key at any length ("No. 87" -> "87")
    t = ""
    for c in str(s or "").lower():
        if ("a" <= c <= "z") or ("0" <= c <= "9"):
            t = t + c
    i = 0
    while i < len(t) and "a" <= t[i] <= "z":
        i = i + 1
    out = ""
    for c in t[i:]:
        if c == "o":
            out = out + "0"
        elif c == "i" or c == "l":
            out = out + "1"
        elif "0" <= c <= "9":
            out = out + c
    s2 = out.lstrip("0")
    return s2 if s2 else ("0" if out else "")


def vendor_key(s):
    # letters and digits in any script (a Tamil shop name, 27 Nov 2026)
    t = ""
    for c in str(s or "").lower():
        if c.isalnum():
            t = t + c
    return t


def same_vendor(a, b, n):
    # n: the shortest name that counts (3 with a matching bill no, e.g. "ola")
    if len(a) < n or len(b) < n:
        return False
    return a == b or a.startswith(b) or b.startswith(a)


def bits_apart(a, b):
    if len(a or "") != 16 or len(b or "") != 16:
        return 64
    x = int(a, 16) ^ int(b, 16)
    n = 0
    while x:
        x = x & (x - 1)
        n = n + 1
    return n


def matched_info(r, emp_name, source, ref, why):
    # what the rep (and the Task) is told about the earlier bill
    mine = r.employee == emp_name
    if r.source == "Settlement":
        where = "settlement bill " + str(r.ref or "")
    elif mine and r.ref == ref and source == "Planner":
        where = "this trip"
    else:
        where = "the trip of " + str(r.ref or "")[:10]
    return {"name": r.name, "mine": 1 if mine else 0, "employee": r.employee, "employee_name": r.employee_name or "",
            "where": where, "why": why, "bill_date": str(r.bill_date or ""), "amount": r.amount or 0,
            "vendor": r.vendor or "", "claimed_on": str(r.creation or "")[:10], "file_url": r.file_url or ""}


fd = frappe.form_dict
action = str(fd.get("action") or "check")
user = frappe.session.user
emp = None
if user and user != "Guest":
    emp = frappe.db.get_value("Employee", {"user_id": user, "status": "Active"}, ["name", "employee_name", "custom_role_profile"], as_dict=True)
if not emp:
    frappe.throw("No active employee is linked to this login.")

if action == "release":
    name = str(fd.get("name") or "")
    row = None
    if name:
        row = frappe.db.get_value("Bill Check", name, ["employee", "status", "task"], as_dict=True)
    if row and row.employee == emp.name and row.status == "Used":
        frappe.db.set_value("Bill Check", name, "status", "Released")
        if row.task and frappe.db.get_value("Task", row.task, "status") not in ["Completed", "Cancelled"]:
            frappe.db.set_value("Task", row.task, "status", "Cancelled")
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": row.task,
                            "content": "The employee removed this bill, so there is nothing to review."}).insert(ignore_permissions=True)
            # off the reporting officer's to-do list too (27 Nov 2026 E2E: it stayed Open)
            for td in frappe.get_all("ToDo", filters={"reference_type": "Task", "reference_name": row.task, "status": "Open"}, fields=["name"]):
                frappe.db.set_value("ToDo", td.name, "status", "Cancelled")
        frappe.response["message"] = {"released": name}
    else:
        frappe.response["message"] = {"released": None}

elif action == "check" or action == "claim":
    source = "Settlement" if str(fd.get("source") or "") == "Settlement" else "Planner"
    kind = str(fd.get("kind") or "")
    if kind not in ["Stay", "Food", "Fuel", "Toll", "Bill"]:
        frappe.throw("Unknown bill kind.")
    ref = str(fd.get("ref") or "")[:40]
    fh = str(fd.get("file_hash") or "").strip().lower()[:64]
    ih = str(fd.get("image_hash") or "").strip().lower()[:16]
    bdate = str(fd.get("bill_date") or "")[:10]
    if len(bdate) != 10:
        bdate = None
    amount = frappe.utils.flt(fd.get("amount"))
    vendor = str(fd.get("vendor") or "").strip()[:140]
    bill_no = str(fd.get("bill_no") or "").strip()[:140]
    file_url = str(fd.get("file_url") or "").strip()[:400]
    category = str(fd.get("category") or "").strip().upper()[:1]
    if category not in ["A", "B", "C", "D", "E"]:
        category = ""
    keys = {}
    for k in KEYS:
        keys[k] = str(fd.get(k) or "").strip().lower()[:140]
    flags = {}
    for k in ["handwritten", "altered", "unclear"]:
        flags[k] = 1 if str(fd.get(k) or "") in ["1", "true", "True"] else 0
    cols = ["name", "employee", "employee_name", "source", "ref", "kind", "bill_date", "amount", "vendor", "bill_no", "image_hash", "file_url", "creation"]
    done = False

    # a settlement bill checked again (the same file on the same settlement):
    # its own row, not a repeat of itself
    if action == "claim" and source == "Settlement" and fh and ref:
        same = frappe.get_all("Bill Check", filters={"employee": emp.name, "source": "Settlement", "ref": ref, "file_hash": fh, "status": "Used"},
                              fields=["name", "outcome", "reasons", "task"], limit_page_length=1)
        if same:
            prior = []
            for x in str(same[0].reasons or "").split("\n"):
                if x:
                    prior.append(x)
            frappe.response["message"] = {"ok": 1, "name": same[0].name, "outcome": same[0].outcome,
                                          "reasons": prior, "matched": None, "task": same[0].task}
            done = True

    if not done:
        # 1. REJECT: the same file, or any solid key, in any category
        hard = None
        if fh:
            r = frappe.get_all("Bill Check", filters={"file_hash": fh, "status": "Used"}, fields=cols,
                               order_by="creation asc", limit_page_length=1)
            if r:
                hard = matched_info(r[0], emp.name, source, ref, "the same file")
        if not hard:
            for k in KEYS:
                if hard or not keys[k]:
                    continue
                r = frappe.get_all("Bill Check", filters={k: keys[k], "status": "Used"}, fields=cols,
                                   order_by="creation asc", limit_page_length=1)
                if r:
                    hard = matched_info(r[0], emp.name, source, ref, KEY_WHY[k])

        # 2. FLAG: soft signals (only when nothing solid matched)
        soft = []
        soft_match = None
        if not hard:
            if flags["altered"]:
                soft.append("The bill looks altered (amount, date or number overwritten).")
            if flags["unclear"]:
                soft.append("Part of the bill could not be read clearly.")
            # The flowchart's soft signals are IMAGE, FUZZY, ALTERED and LOW CONFIDENCE only --
            # no total (the user, 27 Nov 2026): the total is what an altered bill changes, so
            # nothing below matches on it.
            seen = {}
            # IMAGE: a near-identical photo
            if ih:
                for r in frappe.get_all("Bill Check", filters={"status": "Used", "image_hash": ["!=", ""]},
                                        fields=cols, order_by="creation asc", limit_page_length=0):
                    if not seen.get(r.name) and bits_apart(ih, r.image_hash) <= 6:
                        seen[r.name] = 1
                        m = matched_info(r, emp.name, source, ref, "a near-identical photo")
                        if not soft_match:
                            soft_match = m
                        soft.append("Looks like " + ("your own" if m["mine"] else (m["employee_name"] or "another employee") + "'s")
                                    + " bill " + r.name + " (a near-identical photo).")
            # FUZZY: the same shop's same bill no, on any date -- a near match that is not a
            # solid key (no key, a date not read clearly or misread, another photo that read
            # the shop another way). The shop by its GSTIN, its phone or its name.
            nk = no_key(bill_no)
            gstin = str(fd.get("gstin") or "").strip().upper()[:20]
            phone = str(fd.get("phone") or "").strip()[:20]
            vkey = vendor_key(vendor)
            if nk and (gstin or phone or len(vkey) >= 3):
                for r in frappe.get_all("Bill Check", filters={"status": "Used", "bill_no": ["like", "%" + nk[-4:] + "%"]},
                                        fields=cols + ["gstin", "phone"], order_by="creation asc", limit_page_length=0):
                    if seen.get(r.name) or no_key(r.bill_no) != nk:
                        continue
                    by = None
                    if gstin and str(r.gstin or "").upper() == gstin:
                        by = "GSTIN"
                    elif phone and str(r.phone or "") == phone:
                        by = "phone"
                    elif same_vendor(vkey, vendor_key(r.vendor), 3):
                        by = "name"
                    if not by:
                        continue
                    seen[r.name] = 1
                    why = "the same shop (" + by + ") and bill no " + str(bill_no) + (", dated " + str(r.bill_date) if r.bill_date and str(r.bill_date) != str(bdate or "") else "")
                    m = matched_info(r, emp.name, source, ref, why)
                    if not soft_match:
                        soft_match = m
                    soft.append("Looks like " + ("your own" if m["mine"] else (m["employee_name"] or "another employee") + "'s")
                                + " bill " + r.name + " (" + why + ").")

        if hard:
            who = "you" if hard["mine"] else (hard["employee_name"] or "another employee")
            reason = "Already claimed by " + who + " on " + hard["where"] + " (" + hard["why"] + ")."
            # the rep is not shown another employee's photo
            shown = {}
            for k in hard:
                shown[k] = hard[k]
            if not hard["mine"]:
                shown["file_url"] = ""
            if action == "claim":
                frappe.get_doc({
                    "doctype": "Bill Check", "employee": emp.name, "source": source, "ref": ref, "kind": kind,
                    "outcome": "Rejected", "status": "Refused", "bill_date": bdate, "amount": amount, "vendor": vendor,
                    "bill_no": bill_no, "file_url": file_url, "category": category,
                    "category_why": str(fd.get("category_why") or "")[:140], "fy": str(fd.get("fy") or "")[:10],
                    "handwritten": flags["handwritten"], "altered": flags["altered"], "unclear": flags["unclear"],
                    "file_hash": fh, "image_hash": ih, "irn": keys["irn"], "gst_key": keys["gst_key"], "phone_key": keys["phone_key"],
                    "book_key": keys["book_key"], "utr": keys["utr"], "gstin": str(fd.get("gstin") or "")[:20],
                    "phone": str(fd.get("phone") or "")[:20], "serial": str(fd.get("serial") or "")[:40],
                    "matched": hard["name"], "reasons": reason, "read_json": str(fd.get("read_json") or "")[:20000],
                }).insert(ignore_permissions=True)
                # the reporting officer sees repeat attempts: a comment on the rep's
                # month claim (planner) or on the settlement bill, as Bill Fingerprint API does
                target = None
                rdt = "Expense Claim"
                if source == "Settlement":
                    rdt = "Settlement Expense"
                    if ref and frappe.db.exists("Settlement Expense", ref):
                        target = ref
                elif len(ref[:7]) == 7:
                    target = frappe.db.get_value("Expense Claim", {"employee": emp.name, "remark": ["like", "Field TA/DA % " + ref[:7]], "docstatus": ["<", 2]}, "name")
                if target:
                    frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": rdt, "reference_name": target,
                                    "content": "Bill rejected (" + kind + ", " + str(bdate or "no date") + ", Rs " + str(amount) + "): " + reason
                                    + " See Bill Check " + hard["name"] + "."}).insert(ignore_permissions=True)
            frappe.response["message"] = {"ok": 0, "outcome": "Rejected", "reason": reason, "matched": shown}

        elif action == "check":
            frappe.response["message"] = {"ok": 1, "outcome": "Flagged" if soft else "Clean", "reasons": soft, "matched": soft_match}

        else:
            outcome = "Flagged" if soft else "Clean"
            doc = frappe.get_doc({
                "doctype": "Bill Check", "employee": emp.name, "source": source, "ref": ref, "kind": kind,
                "outcome": outcome, "status": "Used", "bill_date": bdate, "amount": amount, "vendor": vendor,
                "bill_no": bill_no, "file_url": file_url, "category": category,
                "category_why": str(fd.get("category_why") or "")[:140], "fy": str(fd.get("fy") or "")[:10],
                "handwritten": flags["handwritten"], "altered": flags["altered"], "unclear": flags["unclear"],
                "file_hash": fh, "image_hash": ih, "irn": keys["irn"], "gst_key": keys["gst_key"], "phone_key": keys["phone_key"],
                "book_key": keys["book_key"], "utr": keys["utr"], "gstin": str(fd.get("gstin") or "")[:20],
                "phone": str(fd.get("phone") or "")[:20], "serial": str(fd.get("serial") or "")[:40],
                "matched": soft_match["name"] if soft_match else None, "reasons": "\n".join(soft),
                "read_json": str(fd.get("read_json") or "")[:20000],
            }).insert(ignore_permissions=True)
            task = None
            if outcome == "Flagged":
                # the reporting officer: the holder of the parent role profile
                ro = None
                seat = emp.custom_role_profile
                top = seat
                visited = {}
                hops = 0
                while seat and not ro and hops < 12 and not visited.get(seat):
                    hops = hops + 1
                    visited[seat] = 1
                    parent = frappe.db.get_value("Role Profile", seat, "parent_role_profile")
                    if not parent:
                        break
                    top = parent
                    holder = frappe.get_all("Employee", filters={"custom_role_profile": parent, "status": "Active", "user_id": ["is", "set"], "name": ["!=", emp.name]},
                                            fields=["name", "employee_name", "user_id"], order_by="name asc", limit_page_length=1)
                    if holder and frappe.db.get_value("User", holder[0].user_id, "enabled"):
                        ro = holder[0]
                    seat = parent
                if not ro:
                    # nothing is saved (the whole request is undone): never a flagged bill without its Task
                    frappe.throw("This bill needs your reporting officer's review, but no one active holds the role profile above "
                                 + str(top or "your seat") + ". Ask HR to fix it, then add the bill again.")
                subject = ("Bill check · " + kind + " Rs " + str(int(round(amount))) + " · " + str(bdate or "no date")
                           + " — " + str(emp.employee_name or "") + " (" + emp.name + ")")[:140]
                lines = ""
                for x in soft:
                    lines = lines + "<li>" + esc(x) + "</li>"
                body = ("<p><b>" + esc(emp.employee_name) + " (" + esc(emp.name) + ")</b> added a bill that needs your review.</p>"
                        + "<p><b>Why:</b></p><ul>" + lines + "</ul>"
                        + "<p><b>This bill</b> (" + esc(doc.name) + ", " + esc(source) + " " + esc(ref) + "): " + esc(kind) + ", Rs " + esc(amount)
                        + ", " + esc(bdate or "no date") + ", " + esc(vendor or "vendor not read") + ", bill no " + esc(bill_no or "-")
                        + ", category " + esc(category or "-") + (" · <a href=\"" + esc(file_url) + "\">photo</a>" if file_url else "") + "</p>")
                if soft_match:
                    body = body + ("<p><b>The earlier bill</b> (" + esc(soft_match["name"]) + ", claimed " + esc(soft_match["claimed_on"]) + " by "
                                   + esc(soft_match["employee_name"]) + " on " + esc(soft_match["where"]) + "): Rs " + esc(soft_match["amount"])
                                   + ", " + esc(soft_match["bill_date"]) + ", " + esc(soft_match["vendor"])
                                   + (" · <a href=\"" + esc(soft_match["file_url"]) + "\">photo</a>" if soft_match["file_url"] else "") + "</p>")
                body = body + "<p>Compare the two and decide on the claim. Bill Check: " + esc(doc.name) + "</p>"
                t = frappe.get_doc({
                    "doctype": "Task", "subject": subject, "status": "Open", "priority": "Medium",
                    # the "Expense claim" project is prod's; UAT has none
                    "project": PROJECT if frappe.db.exists("Project", PROJECT) else None,
                    "exp_start_date": frappe.utils.today(), "exp_end_date": frappe.utils.add_days(frappe.utils.today(), 3),
                    "description": body,
                }).insert(ignore_permissions=True)
                # both photos on the Task: whoever may open the Task may open them
                for u in [file_url, soft_match["file_url"] if soft_match else ""]:
                    if u:
                        frappe.get_doc({"doctype": "File", "file_url": u, "is_private": 1 if u.startswith("/private/") else 0,
                                        "attached_to_doctype": "Task", "attached_to_name": t.name}).insert(ignore_permissions=True)
                frappe.get_doc({
                    "doctype": "ToDo", "allocated_to": ro.user_id, "reference_type": "Task", "reference_name": t.name,
                    "description": subject, "priority": "Medium", "date": frappe.utils.add_days(frappe.utils.today(), 3), "assigned_by": user,
                }).insert(ignore_permissions=True)
                sh = frappe.get_doc({"doctype": "DocShare", "share_doctype": "Task", "share_name": t.name, "user": ro.user_id,
                                     "read": 1, "write": 1, "share": 0, "notify_by_email": 1})
                sh.flags.ignore_share_permission = True
                sh.insert(ignore_permissions=True)
                frappe.db.set_value("Bill Check", doc.name, {"task": t.name, "reporting_officer": ro.name})
                task = {"name": t.name, "officer": ro.employee_name}
            frappe.response["message"] = {"ok": 1, "name": doc.name, "outcome": outcome, "reasons": soft, "matched": soft_match, "task": task}

# BILLS ON EVERY DEVICE -- the same as "Bill Fingerprint API" (25 Nov 2026), on this register:
#   action=card   name, card    the app's copy (JSON) of the rep's own planner bill
#   action=mine                 the rep's planner bills not on any claim line yet -> { bills: [...] }
elif action == "card":
    name = str(fd.get("name") or "")
    card = str(fd.get("card") or "")
    row = frappe.db.get_value("Bill Check", name, ["employee", "status"], as_dict=True) if name else None
    if row and row.employee == emp.name and row.status == "Used" and card and len(card) < 200000:
        frappe.db.set_value("Bill Check", name, "card", card, update_modified=False)
        frappe.response["message"] = {"saved": name}
    else:
        frappe.response["message"] = {"saved": None}

elif action == "get":
    # one of the rep's own bills still in use, with its hashes (/api/claims/restore-bill:
    # a bill scanned on another phone, rebuilt here) -- as Bill Fingerprint API's "get"
    name = str(fd.get("name") or "")
    row = frappe.db.get_value("Bill Check", name, ["name", "employee", "status", "source", "ref", "kind", "bill_date", "amount", "vendor", "bill_no",
                                                   "file_url", "file_hash", "image_hash", "outcome", "reasons", "task", "reporting_officer"], as_dict=True) if name else None
    if not row or row.employee != emp.name or row.status != "Used":
        frappe.throw("That is not one of your bills.", frappe.PermissionError)
    row["bill_date"] = str(row.bill_date or "")
    row["trip"] = row.ref
    row["officer"] = frappe.db.get_value("Employee", row.reporting_officer, "employee_name") if row.reporting_officer else None
    frappe.response["message"] = {"bill": row}

elif action == "mine":
    since = frappe.utils.add_days(frappe.utils.today(), -150)
    rows = frappe.get_all("Bill Check", filters={"employee": emp.name, "status": "Used", "source": "Planner", "ref": ["!=", ""], "creation": [">=", since]},
                          fields=["name", "kind", "ref", "bill_date", "amount", "vendor", "bill_no", "file_url", "card", "creation"],
                          order_by="creation asc", limit_page_length=1000)
    urls = []
    for r in rows:
        if r.file_url:
            urls.append(r.file_url)
    used = {}
    if urls:
        for l in frappe.get_all("Expense Claim Detail", filters={"custom_bill": ["in", urls]}, fields=["custom_bill"], limit_page_length=0):
            used[l.custom_bill] = 1
    out = []
    for r in rows:
        if r.file_url and used.get(r.file_url):
            continue
        out.append({"name": r.name, "kind": r.kind, "trip": r.ref, "bill_date": str(r.bill_date or ""), "amount": r.amount,
                    "vendor": r.vendor, "bill_no": r.bill_no, "file_url": r.file_url, "card": r.card or None})
    frappe.response["message"] = {"bills": out}

else:
    frappe.throw("Unknown action.")
