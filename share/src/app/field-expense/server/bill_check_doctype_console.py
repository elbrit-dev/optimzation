# Bill Check -- the new bill register (27 Nov 2026). UAT first; run on prod
# from the System Console only when the user says so.
#
# One row per bill used on a planner trip or a settlement (and per rejected
# attempt). It replaces nothing: Bill Fingerprint and its API stay as they are
# until the app is switched over. Written only by the "Bill Check API" script.
#
# The flow (the user's flowchart "DA bills: classification and duplicate check"):
#   same file (SHA-256)                       -> Rejected
#   read the bill -> category, first match:
#     A  signed GST e-invoice QR              key IRN
#     B  valid GSTIN + printed invoice no     key GSTIN | inv no | FY
#     C  printed bill no, no valid GSTIN      key phone | bill no | FY
#     D  pre-printed bill book                key vendor | serial
#     E  handwritten only                     key UTR (if paid by UPI)
#   keys only from printed, clearly read fields
#   any solid key matches any earlier bill    -> Rejected (matched shown)
#   any soft signal (photo, fuzzy, altered,
#     unclear read)                           -> Flagged: a Task to the
#                                                reporting officer, always
#   nothing                                   -> Clean
#
# The reporting officer = the holder of the PARENT ROLE PROFILE of the rep's
# seat (Employee.custom_role_profile -> Role Profile.parent_role_profile).

FIELDS = [
    # the bill
    {"fieldname": "employee", "label": "Employee", "fieldtype": "Link", "options": "Employee", "reqd": 1, "search_index": 1, "in_list_view": 1, "in_standard_filter": 1},
    {"fieldname": "employee_name", "label": "Employee Name", "fieldtype": "Data", "fetch_from": "employee.employee_name", "read_only": 1},
    {"fieldname": "source", "label": "Source", "fieldtype": "Select", "options": "Planner\nSettlement", "in_list_view": 1, "in_standard_filter": 1},
    {"fieldname": "ref", "label": "Trip / Settlement", "fieldtype": "Data", "description": "Planner trip id, or the Settlement Expense"},
    {"fieldname": "kind", "label": "Bill Kind", "fieldtype": "Select", "options": "Stay\nFood\nFuel\nToll\nBill"},
    {"fieldname": "column_break_1", "fieldtype": "Column Break"},
    {"fieldname": "outcome", "label": "Outcome", "fieldtype": "Select", "options": "Clean\nFlagged\nRejected", "in_list_view": 1, "in_standard_filter": 1},
    {"fieldname": "status", "label": "Status", "fieldtype": "Select", "options": "Used\nReleased\nRefused", "default": "Used", "in_standard_filter": 1},
    {"fieldname": "bill_date", "label": "Bill Date", "fieldtype": "Date", "search_index": 1, "in_list_view": 1},
    {"fieldname": "amount", "label": "Bill Total", "fieldtype": "Currency", "in_list_view": 1},
    {"fieldname": "vendor", "label": "Vendor", "fieldtype": "Data"},
    {"fieldname": "bill_no", "label": "Bill No", "fieldtype": "Data"},
    {"fieldname": "file_url", "label": "Bill File", "fieldtype": "Data"},
    # the category
    {"fieldname": "category_section", "label": "Category", "fieldtype": "Section Break"},
    {"fieldname": "category", "label": "Category", "fieldtype": "Select", "options": "\nA\nB\nC\nD\nE", "in_standard_filter": 1, "description": "A e-invoice / B printed GST / C printed no GST / D bill book / E handwritten"},
    {"fieldname": "category_why", "label": "Why this category", "fieldtype": "Data"},
    {"fieldname": "fy", "label": "Financial Year", "fieldtype": "Data", "description": "Apr-Mar, e.g. 2026-27"},
    {"fieldname": "column_break_2", "fieldtype": "Column Break"},
    {"fieldname": "handwritten", "label": "Handwritten", "fieldtype": "Check", "default": "0"},
    {"fieldname": "altered", "label": "Looks Altered", "fieldtype": "Check", "default": "0"},
    {"fieldname": "unclear", "label": "Unclear Read", "fieldtype": "Check", "default": "0"},
    # the keys
    {"fieldname": "keys_section", "label": "Keys", "fieldtype": "Section Break"},
    {"fieldname": "file_hash", "label": "File Hash", "fieldtype": "Data", "search_index": 1, "description": "SHA-256 of the file bytes"},
    {"fieldname": "image_hash", "label": "Image Hash", "fieldtype": "Data", "description": "64-bit dHash (hex); near = 6 or fewer bits apart"},
    {"fieldname": "irn", "label": "IRN", "fieldtype": "Data", "search_index": 1, "description": "A: from the signed e-invoice QR"},
    {"fieldname": "gst_key", "label": "GST Key", "fieldtype": "Data", "search_index": 1, "description": "B: GSTIN | invoice no digits | FY"},
    {"fieldname": "phone_key", "label": "Phone Key", "fieldtype": "Data", "search_index": 1, "description": "C: phone | bill no digits | FY"},
    {"fieldname": "book_key", "label": "Bill Book Key", "fieldtype": "Data", "search_index": 1, "description": "D: vendor | printed serial"},
    {"fieldname": "utr", "label": "UTR", "fieldtype": "Data", "search_index": 1, "description": "UPI reference (12 digits)"},
    {"fieldname": "column_break_3", "fieldtype": "Column Break"},
    {"fieldname": "gstin", "label": "GSTIN", "fieldtype": "Data"},
    {"fieldname": "phone", "label": "Phone", "fieldtype": "Data"},
    {"fieldname": "serial", "label": "Printed Serial", "fieldtype": "Data"},
    # the match and the review
    {"fieldname": "review_section", "label": "Match and Review", "fieldtype": "Section Break"},
    {"fieldname": "matched", "label": "Matched Bill", "fieldtype": "Link", "options": "Bill Check"},
    {"fieldname": "reasons", "label": "Reasons", "fieldtype": "Small Text", "description": "Why it was rejected or flagged"},
    {"fieldname": "column_break_4", "fieldtype": "Column Break"},
    {"fieldname": "reporting_officer", "label": "Reporting Officer", "fieldtype": "Link", "options": "Employee", "description": "Holder of the parent role profile"},
    {"fieldname": "task", "label": "Review Task", "fieldtype": "Link", "options": "Task"},
    {"fieldname": "read_section", "label": "Read", "fieldtype": "Section Break", "collapsible": 1},
    {"fieldname": "read_json", "label": "What was read", "fieldtype": "Long Text", "read_only": 1},
    # UAT has this as a Custom Field ("Bill Check-card"), same fieldname
    {"fieldname": "card", "label": "App Card", "fieldtype": "Long Text", "read_only": 1,
     "description": "The app's copy (JSON) of a planner bill, so it shows on every device until the trip is sent"},
]

DOCTYPE = {
    "doctype": "DocType",
    "name": "Bill Check",
    "module": "Elbrit Mod",
    "custom": 1,
    "autoname": "BC-.#####",
    "naming_rule": "Expression",
    "title_field": "employee_name",
    "sort_field": "creation",
    "sort_order": "DESC",
    "description": "The new bill register (27 Nov 2026): category A-E, solid keys, soft signals. Written only by the Bill Check API script.",
    "fields": FIELDS,
    "permissions": [
        {"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1, "export": 1},
        {"role": "HR Manager", "read": 1, "report": 1, "export": 1},
    ],
}

if frappe.db.exists("DocType", "Bill Check"):
    print("Bill Check already exists -- nothing done")
else:
    frappe.get_doc(DOCTYPE).insert()
    frappe.db.commit()
    print("Bill Check created")
