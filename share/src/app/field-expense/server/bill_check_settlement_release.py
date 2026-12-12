# Server Script "Bill Check - settlement bill removed" -- type DocType Event,
# Settlement Expense, Before Delete (27 Nov 2026). UAT first.
#
# The Settlement API's remove_bill frees the bill's place in Bill Fingerprint;
# this does the same for the new Bill Check register without touching that
# script: the bill's rows are Released (kept, never matched again) and an open
# review Task is cancelled.
if frappe.db.exists("DocType", "Bill Check"):
    for r in frappe.get_all("Bill Check", filters={"source": "Settlement", "ref": doc.name, "status": "Used"}, fields=["name", "task"]):
        frappe.db.set_value("Bill Check", r.name, "status", "Released")
        if r.task and frappe.db.get_value("Task", r.task, "status") not in ["Completed", "Cancelled"]:
            frappe.db.set_value("Task", r.task, "status", "Cancelled")
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Task", "reference_name": r.task,
                            "content": "The employee removed this bill (" + doc.name + "), so there is nothing to review."}).insert(ignore_permissions=True)
            for td in frappe.get_all("ToDo", filters={"reference_type": "Task", "reference_name": r.task, "status": "Open"}, fields=["name"]):
                frappe.db.set_value("ToDo", td.name, "status", "Cancelled")
