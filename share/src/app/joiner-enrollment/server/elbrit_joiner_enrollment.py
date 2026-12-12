# =====================================================================
# SERVER SCRIPT — the source of truth for the ERP's copy. Keep in step.
#
#   Name        : Elbrit Joiner Enrollment
#   Script Type : API
#   API Method  : elbrit_joiner_enrollment
#   Allow Guest : NO
#
#   GET  /api/method/elbrit_joiner_enrollment                    the caller's form
#   POST /api/method/elbrit_joiner_enrollment  action=save       data=<json>  submit=0|1
#   POST /api/method/elbrit_joiner_enrollment  action=upload     kind=<doc kind>
#                                              filename=<name>   content=<base64>
#
# The Joiner Enrollment screen's data for the CALLER — an upcoming new
# joiner filling in Elbrit's Employee Enrollment Form before day one.
#
# WHO: the caller's own Employee — user_id = the session user, else
# company_email, else personal_email — that has not Left. ELIGIBLE only when
# its date_of_joining is ON OR AFTER CUTOFF (2 Dec 2026, i.e. joining after
# 1 Dec). Everyone else gets eligible: false and no values; save and upload
# refuse them. The cutoff lives HERE, not in the app, so it cannot be changed
# from the browser.
#
# NEEDED: the screen shows only when eligible AND (something the form asks
# for is still missing - `missing`, after the job-application prefill, the
# declaration not counted - OR the joiner started the form and has not
# submitted it). Submitted, or completed by HR before the joiner ever saved:
# needed: false and the screen hides. The app uses it as a gate between
# login and home.
#
# WHERE IT IS STORED. The form's keys (FIELDS, the answer's `values`) stay as
# they were; the storage is split in two:
#   - Employee: the fields Employee already has (name, DOB, gender, blood group,
#     marital status, contact, bank account + IFSC, UAN, fsl_ addresses,
#     emergency contact) and its education / external_work_history tables.
#     Payroll and the HR dashboard read these there.
#   - Employee Enrollment (one per Employee, named after it): every key that
#     starts with "custom_" is stored there WITHOUT the prefix
#     (custom_religion -> religion, custom_epf_nominees -> epf_nominees), plus
#     status / submitted_on / known_fields / declaration. Employee is at
#     MySQL's row-size limit, so nothing enrollment-only goes on it.
#
# WRITES go to that Employee and its Employee Enrollment only, and only the
# fields in FIELDS plus the rows of the tables in TABLES. Saved with
# ignore_permissions — a new joiner has no write permission on either — which
# is why the whitelist and the eligibility check are the whole guard. Never
# widen FIELDS to anything HR or payroll owns (company, designation,
# approvers, the form's "office use" part).
#
# Required Employee fields (first_name, gender, date_of_birth) are never
# blanked by a draft save: an empty value for one of them is skipped.
# Yes / No fields (CHECKS) are Check fields in the ERP; number fields (INTS)
# are Int and stay empty rather than 0.
#
# SUBMIT validates the required set server-side as well, needs the
# declaration ticked, then sets the Enrollment's declaration_accepted,
# declaration_date, status = Submitted and submitted_on (what `submitted_on`
# answers), and leaves a Comment "Joiner enrollment submitted" on the Employee
# for HR's timeline. A SUBMITTED form is final: save and upload refuse it
# (HR can still change the records in the ERP).
#
# DOCUMENTS are private Files attached to the Employee, named
# "enroll-<kind>-<original name>". The photo is also set as Employee.image.
# The SIGNATURE (kind "signature", a PNG drawn on the Declaration step) is
# stored the same way; submit needs it, but it is not counted in `missing`
# (like the declaration). The joiner owns the Files they upload, so the app
# reads them back with the joiner's own token to show them (View).
#
# Answer (GET): { user, employee, employee_name, date_of_joining, cutoff,
#   eligible, needed, missing: [labels], submitted_on, declaration, values: {field: value},
#   education / experience /
#   epf_nominees / eps_family: [row],
#   documents: {kind: [{ name, file_name, file_url }]},
#   prefilled: [field / table names] the joiner is NOT asked for: taken from the
#              job application, or already filled in (by HR) before the joiner
#              first saved - see KNOWN BEFORE THE JOINER below,
#   options: { gender, blood_group, marital_status, bank_account_type } }
# Answer (save): the same as GET, re-read.  (upload): { kind, file }.
#
# safe_exec: no import, no .format(), no set literals, no tuple
# unpacking, no underscore-prefixed names. frappe.parse_json / frappe.as_json
# are NOT available there - use json.loads / json.dumps.
# =====================================================================

CUTOFF = "2026-12-02"
ENROLLMENT = "Employee Enrollment"
MAX_FILE_BYTES = 5 * 1024 * 1024
SUBMITTED_NOTE = "Joiner enrollment submitted"

FIELDS = [
    "first_name", "last_name", "date_of_birth", "gender",
    "blood_group", "marital_status", "custom_identification_mark",
    "custom_religion", "custom_total_experience",
    "cell_number", "fsl_whatsapp_number", "personal_email",
    "custom_driving_licence_number", "passport_number", "date_of_issue", "valid_upto",
    "bank_ac_no", "bank_name", "custom_bank_branch", "custom_bank_account_type", "ifsc_code",
    "provident_fund_account",
    "fsl_current_address_line1", "fsl_current_address_line2", "custom_current_location", "fsl_current_city",
    "custom_current_district", "fsl_current_state", "fsl_current_pincode", "custom_local_contact_number",
    "fsl_permanent_address_line1", "fsl_permanent_address_line2", "custom_permanent_location", "fsl_permanent_city",
    "custom_permanent_district", "fsl_permanent_state", "fsl_permanent_pincode", "custom_permanent_contact_number",
    "custom_father_name", "custom_father_date_of_birth", "custom_father_occupation", "custom_father_dependent",
    "custom_mother_name", "custom_mother_date_of_birth", "custom_mother_occupation", "custom_mother_dependent",
    "custom_spouse_name", "custom_spouse_occupation", "custom_marriage_date",
    "custom_languages_known",
    "person_to_be_contacted", "relation", "emergency_phone_number",
    "custom_epf_earlier_member", "custom_eps_earlier_member", "custom_previous_pf_number",
    "custom_previous_exit_date", "custom_international_worker",
    "custom_country_of_origin", "custom_epf_no_family", "custom_eps_no_family",
    # Medical insurance: married -> spouse's date of birth and up to 3 children;
    # otherwise one nominee.
    "custom_spouse_date_of_birth", "custom_children",
    "custom_child1_name", "custom_child1_gender", "custom_child1_date_of_birth",
    "custom_child2_name", "custom_child2_gender", "custom_child2_date_of_birth",
    "custom_child3_name", "custom_child3_gender", "custom_child3_date_of_birth",
    "custom_insurance_covered", "custom_insurance_nominee",
    "custom_insurance_nominee_name", "custom_insurance_nominee_gender", "custom_insurance_nominee_date_of_birth",
]
CHECKS = [
    "custom_father_dependent", "custom_mother_dependent", "custom_epf_earlier_member", "custom_eps_earlier_member",
    "custom_international_worker", "custom_epf_no_family", "custom_eps_no_family",
]
# Father / mother / spouse age are no longer asked (date of birth is).
INTS = []
NEVER_BLANK = ["first_name", "gender", "date_of_birth"]
# Every field is required on submit (as in data/fields.js), except OPTIONAL
# and the ones in REQUIRED_WHEN: [field, other field, values of the other
# field that make it required] — required if ANY of its entries matches.
# Yes / No (CHECKS) fields always have a value.
# Both addresses (from the Aadhaar) and the UAN (from the payslips) come from the
# job application and are not on the form, so they are never required here.
OPTIONAL = [
    "fsl_current_address_line1", "fsl_current_address_line2", "custom_current_location", "fsl_current_city",
    "custom_current_district", "fsl_current_state", "fsl_current_pincode", "custom_local_contact_number",
    "fsl_permanent_address_line1", "fsl_permanent_address_line2", "custom_permanent_location", "fsl_permanent_city",
    "custom_permanent_district", "fsl_permanent_state", "fsl_permanent_pincode", "custom_permanent_contact_number",
    "provident_fund_account", "passport_number", "date_of_issue", "valid_upto",
    "custom_driving_licence_number",
]
REQUIRED_WHEN = [
    ["custom_spouse_name", "marital_status", ["Married"]],
    ["custom_spouse_occupation", "marital_status", ["Married"]],
    ["custom_marriage_date", "marital_status", ["Married"]],
    ["custom_country_of_origin", "custom_international_worker", [1]],
    ["custom_spouse_date_of_birth", "marital_status", ["Married"]],
    ["custom_children", "marital_status", ["Married"]],
]
# Child n's details when married with at least n children (the form clears
# custom_children for anyone not married).
for n in [1, 2, 3]:
    for part in ["name", "gender", "date_of_birth"]:
        REQUIRED_WHEN.append(["custom_child" + str(n) + "_" + part, "custom_children", [str(k) for k in [1, 2, 3] if k >= n]])
for part in ["covered", "nominee", "nominee_name", "nominee_gender", "nominee_date_of_birth"]:
    REQUIRED_WHEN.append(["custom_insurance_" + part, "marital_status", ["Single", "Divorced", "Widowed"]])
for earlier in ["custom_epf_earlier_member", "custom_eps_earlier_member"]:
    for dep in ["custom_previous_pf_number", "custom_previous_exit_date"]:
        REQUIRED_WHEN.append([dep, earlier, [1]])
CONDITIONAL = [w[0] for w in REQUIRED_WHEN]
REQUIRED = [f for f in FIELDS if f not in CHECKS and f not in OPTIONAL and f not in CONDITIONAL]
# [answer key, table field, row fields, on the Enrollment (else on Employee)]
TABLES = [
    ["education", "education", ["qualification", "maj_opt_subj", "class_per", "school_univ", "year_of_passing"], False],
    ["experience", "external_work_history", ["designation", "custom_department", "company_name", "address", "total_experience"], False],
    ["epf_nominees", "epf_nominees", ["nominee_name", "address", "relationship", "date_of_birth", "share_percent", "guardian"], True],
    ["eps_family", "eps_family", ["member_name", "address", "date_of_birth", "relationship"], True],
]
# Keys stored on the Employee Enrollment (the rest are Employee's own fields).
ENROLL_FIELDS = [f for f in FIELDS if f.startswith("custom_")]


def enroll_name(f):
    # custom_religion -> religion: the Enrollment's fieldname for a form key
    return f[7:] if f in ENROLL_FIELDS else f


def label_of(f):
    if f in ENROLL_FIELDS:
        return frappe.get_meta(ENROLLMENT).get_label(enroll_name(f))
    return frappe.get_meta("Employee").get_label(f)


def enrollment_name(employee):
    # The Enrollment of this Employee, found by its Employee field (unique), not by its name:
    # a site whose Employee Enrollment is not named by Employee would otherwise not find it and
    # try to create a second one, which fails with "Employee must be unique".
    if not employee:
        return None
    return frappe.db.get_value(ENROLLMENT, {"employee": employee}, "name")


def enrollment_of(employee, create):
    name = enrollment_name(employee)
    if name:
        return frappe.get_doc(ENROLLMENT, name)
    if not create:
        return None
    enr = frappe.new_doc(ENROLLMENT)
    enr.employee = employee
    enr.status = "Draft"
    return enr


def value_of(f, emp, enr):
    if f in ENROLL_FIELDS:
        return enr.get(enroll_name(f)) if enr else None
    return emp.get(f)


def rows_of(t, emp, enr):
    if t[3]:
        return (enr.get(t[1]) if enr else None) or []
    return emp.get(t[1]) or []


DOC_KINDS = ["photo", "aadhaar", "pan", "passbook", "driving_licence", "passport", "signature"]
# The bank passbook is no longer asked ("passbook" stays a known kind so earlier uploads still list);
# the driving licence is optional.
DOCS_REQUIRED = [["photo", "Photo"], ["aadhaar", "Aadhaar copy"], ["pan", "PAN copy"]]
# The Aadhaar and PAN copies (the first file uploaded) are also shown in Attach
# fields on the Employee Enrollment, where the field exists (Custom Fields; NOT on
# Employee, which is at MySQL's row-size limit).
ENROLL_ATTACH = [["aadhaar", "aadhaar_attachment"], ["pan", "pan_attachment"]]
# The bank name and account number live on the Employee (payroll reads them
# there) and are copied to the Employee Enrollment on every save, so HR sees
# them on the Enrollment too.
BANK_COPY = ["bank_name", "bank_ac_no"]
# The passport (optional; the first file uploaded, i.e. the photo page) is also
# shown in an Attach field on the Employee and on the Employee Enrollment, where
# the field exists (Custom Field custom_passport_attachment on both).
PASSPORT_FIELD = "custom_passport_attachment"


def passport_url(employee):
    files = documents_of(employee)["passport"]
    return files[0]["file_url"] if files else None


def link_passport(employee):
    url = passport_url(employee)
    if not url:
        return
    if frappe.get_meta("Employee").has_field(PASSPORT_FIELD):
        frappe.db.set_value("Employee", employee, PASSPORT_FIELD, url)
    name = enrollment_name(employee)
    if name and frappe.get_meta(ENROLLMENT).has_field(PASSPORT_FIELD):
        frappe.db.set_value(ENROLLMENT, name, PASSPORT_FIELD, url)


def link_enrollment_docs(employee):
    # The first Aadhaar / PAN file into the Enrollment's Attach field, where it exists.
    name = enrollment_name(employee)
    if not name:
        return
    meta = frappe.get_meta(ENROLLMENT)
    docs = documents_of(employee)
    for pair in ENROLL_ATTACH:
        if docs[pair[0]] and meta.has_field(pair[1]):
            frappe.db.set_value(ENROLLMENT, name, pair[1], docs[pair[0]][0]["file_url"])


def pick(row, keys):
    out = {}
    for k in keys:
        v = row.get(k)
        out[k] = v.strip() if isinstance(v, str) else (v if v is not None else "")
    return out


def find_employee():
    user = frappe.session.user
    for key in ["user_id", "company_email", "personal_email"]:
        rows = frappe.get_all(
            "Employee",
            filters={key: user, "status": ["!=", "Left"]},
            fields=["name"],
            order_by="date_of_joining desc",
            limit_page_length=1,
            ignore_permissions=True,
        )
        if rows:
            return rows[0].name
    return None


def missing_of(vals, has_education, has_nominee, has_eps_family, docs):
    # What a submit would still ask for. vals: field -> stored-style value
    # (Check 1/0, Int or None, text or None). Labels, in form order.
    missing = []
    for f in REQUIRED:
        if not vals.get(f) and vals.get(f) != 0:
            missing.append(label_of(f))
    for w in REQUIRED_WHEN:
        label = label_of(w[0])
        if vals.get(w[1]) in w[2] and not vals.get(w[0]) and vals.get(w[0]) != 0 and label not in missing:
            missing.append(label)
    if not has_education:
        missing.append("Education")
    if not has_nominee:
        missing.append("EPF nominee")
    if not vals.get("custom_eps_no_family") and not has_eps_family:
        missing.append("EPS family members")
    for d in DOCS_REQUIRED:
        if not docs[d[0]]:
            missing.append(d[1])
    return missing


def is_eligible(doj):
    return bool(doj) and str(frappe.utils.getdate(doj)) >= CUTOFF


def select_options(meta, fieldname):
    field = meta.get_field(fieldname)
    if not field or not field.options:
        return []
    return [o for o in field.options.split("\n") if o]


def enroll_files(employee):
    # Every "enroll-" File on the Employee, including the copies Frappe makes
    # when an Attach field points at one (Employee.image -> the photo,
    # custom_passport_attachment -> the passport): those have attached_to_field.
    return frappe.get_all(
        "File",
        filters={"attached_to_doctype": "Employee", "attached_to_name": employee, "file_name": ["like", "enroll-%"]},
        fields=["name", "file_name", "file_url", "attached_to_field"],
        order_by="creation asc",
        ignore_permissions=True,
    )


def documents_of(employee):
    # The joiner's uploads by kind - not the Attach-field copies, so a file is listed once.
    out = {}
    for kind in DOC_KINDS:
        out[kind] = []
    for f in enroll_files(employee):
        if f.attached_to_field:
            continue
        for kind in DOC_KINDS:
            if f.file_name.startswith("enroll-" + kind + "-"):
                out[kind].append({"name": f.name, "file_name": f.file_name[len("enroll-" + kind + "-"):], "file_url": f.file_url})
    return out


def submitted_on(enr):
    return str(enr.submitted_on) if enr and enr.get("submitted_on") else None


def shown_value(f, v):
    if f in CHECKS:
        return "Yes" if v else "No"
    if f in INTS:
        return str(v) if v else ""
    return str(v) if v is not None else ""


# ---- Prefill from the joiner's job application (careers portal) ----
#
# EMPTY fields and tables are filled from the Job Applicant: Employee.job_applicant,
# else the newest applicant with the Employee's personal / company email or login.
# Nothing already on the Employee is overwritten; the values are saved when the
# joiner saves. `prefilled` lists every field / table whose value came from the
# application - filled now, or saved earlier and still the same - and the screen
# does not ask the joiner for those again.
# The careers portal writes the profile into cover_letter in a fixed format
# (Candidate-Portal lib/server/applicant.ts coverLetter) — read it here.
#
# ---- KNOWN BEFORE THE JOINER ----
# Fields and tables that already had a value before the joiner first saved (HR's
# entries: name, gender, date of birth, ...) are not asked again either. The first
# save records them in the Enrollment's known_fields (JSON list), so the
# joiner's own answers never count as "known" and stay editable.


def find_applicant(doc):
    if doc.get("job_applicant"):
        return frappe.get_doc("Job Applicant", doc.job_applicant)
    for email in [doc.get("personal_email"), doc.get("company_email"), doc.get("user_id")]:
        if not email:
            continue
        rows = frappe.get_all(
            "Job Applicant", filters={"email_id": email}, fields=["name", "status"],
            order_by="modified desc", ignore_permissions=True,
        )
        accepted = [r for r in rows if r.status == "Accepted"]
        if accepted or rows:
            return frappe.get_doc("Job Applicant", (accepted or rows)[0].name)
    return None


def digits_of(s):
    d = "".join([c for c in str(s or "") if c.isdigit()])
    return d[-10:] if len(d) > 10 and d.startswith("91") else d


def is_year(s):
    return len(s) == 4 and s.isdigit()


def split_bracket(s):
    # "B.Com (Finance)" -> ["B.Com", "Finance"]
    if s.endswith(")") and " (" in s:
        i = s.rfind(" (")
        return [s[:i], s[i + 2:-1]]
    return [s, ""]


def education_row(s):
    parts = s.split(", ")
    head = split_bracket(parts[0])
    rest = parts[1:]
    year = ""
    score = ""
    if len(rest) >= 2 and is_year(rest[-2]):
        year = rest[-2]
        score = rest[-1]
        rest = rest[:-2]
    elif rest and is_year(rest[-1]):
        year = rest[-1]
        rest = rest[:-1]
    return {"qualification": head[0], "maj_opt_subj": head[1], "class_per": score,
            "school_univ": ", ".join(rest), "year_of_passing": year}


def experience_row(s):
    # "Title, Company (Jan 2020 – Present): what they did"
    if "): " in s:
        s = s.split("): ", 1)[0] + ")"
    head = split_bracket(s)
    names = head[0].split(", ", 1)
    return {"designation": names[0], "custom_department": "", "company_name": names[1] if len(names) > 1 else "",
            "address": "", "total_experience": head[1]}


# "Label: value" lines of the cover letter's Profile block copied as they are.
# The address lines exist on applications made after the portal asked for the full address.
PROFILE_LINES = {
    "Current city": "fsl_current_city",
    "Door no. / building": "fsl_current_address_line1",
    "Street": "fsl_current_address_line2",
    "Location / area": "custom_current_location",
    "District": "custom_current_district",
    "State": "fsl_current_state",
    "Pincode": "fsl_current_pincode",
    "Address contact": "custom_local_contact_number",
}


def application_profile(app):
    values = {}
    if app.get("email_id"):
        values["personal_email"] = app.email_id
    if app.get("phone_number"):
        values["cell_number"] = digits_of(app.phone_number)
    education = []
    experience = []
    section = ""
    for raw in (app.get("cover_letter") or "").split("\n"):
        line = raw.strip()
        if line in ["Cover note:", "Profile", "Work history", "Education"]:
            section = line
            continue
        if section == "Profile" and ": " in line:
            kv = line.split(": ", 1)
            if kv[0] in PROFILE_LINES:
                values[PROFILE_LINES[kv[0]]] = kv[1]
            elif kv[0] == "Languages":
                values["custom_languages_known"] = kv[1]
            elif kv[0] == "Total experience":
                values["custom_total_experience"] = kv[1].replace(" years", "")
        elif section == "Work history" and line.startswith("- "):
            experience.append(experience_row(line[2:]))
        elif section == "Education" and line.startswith("- "):
            education.append(education_row(line[2:]))
    # UAN read off the payslips the candidate uploaded on the careers portal
    # (Candidate-Portal lib/server/payslipUan.ts); HR can correct it on the Job Applicant.
    uan = "".join([c for c in str(app.get("custom_uan") or "") if c.isdigit()])
    if len(uan) == 12:
        values["provident_fund_account"] = uan
    # The Job Applicant's Address field is the source of truth for the address
    # (HR can correct it on the Job Applicant page): it replaces the cover letter's.
    if (app.get("address") or "").strip():
        city = values.get("fsl_current_city")
        for f in ADDRESS_FIELDS:
            if f in values:
                values.pop(f)
        addr = address_values(app.address)
        if city and not addr.get("fsl_current_city"):
            addr["fsl_current_city"] = city
        for f in addr:
            values[f] = addr[f]
    # The Aadhaar address is the permanent address too (only fills an empty one).
    for f in ADDRESS_FIELDS:
        if values.get(f):
            values[PERMANENT_OF[f]] = values[f]
    return {"values": values, "education": education, "experience": experience}


INDIAN_STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
    "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
    "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
]
ADDRESS_FIELDS = [PROFILE_LINES[k] for k in PROFILE_LINES]
# Current-address field -> the matching permanent-address field.
PERMANENT_OF = {
    "fsl_current_address_line1": "fsl_permanent_address_line1",
    "fsl_current_address_line2": "fsl_permanent_address_line2",
    "custom_current_location": "custom_permanent_location",
    "fsl_current_city": "fsl_permanent_city",
    "custom_current_district": "custom_permanent_district",
    "fsl_current_state": "fsl_permanent_state",
    "fsl_current_pincode": "fsl_permanent_pincode",
    "custom_local_contact_number": "custom_permanent_contact_number",
}


def address_values(text):
    # The portal writes "Label: value" lines (the PROFILE_LINES labels).
    out = {}
    for raw in text.split("\n"):
        line = raw.strip()
        if ": " in line:
            kv = line.split(": ", 1)
            if kv[0] in PROFILE_LINES and kv[1].strip():
                out[PROFILE_LINES[kv[0]]] = kv[1].strip()
    if out:
        return out
    # Free text (typed by HR, or older applications): only what can be told for sure.
    flat = " ".join(text.split())
    if "," not in flat and not [c for c in flat if c.isdigit()]:
        out["fsl_current_city"] = flat  # just the city, as the portal used to send
    pins = [t for t in "".join([c if c.isdigit() else " " for c in flat]).split() if len(t) == 6 and t[0] != "0"]
    if len(pins) == 1:
        out["fsl_current_pincode"] = pins[0]
    states = [s for s in INDIAN_STATES if s.lower() in flat.lower()]
    if len(states) == 1:
        out["fsl_current_state"] = states[0]
    return out


def same_text(a, b):
    return " ".join(str(a or "").lower().split()) == " ".join(str(b or "").lower().split())


# The column that identifies a row, to tell whether a saved table is still the application's.
ROW_KEY = {"education": "qualification", "experience": "designation"}


def prefill(base, app):
    profile = application_profile(app)
    filled = []
    for f in FIELDS:
        v = profile["values"].get(f)
        if not v:
            continue
        current = base["values"].get(f)
        if not current:
            base["values"][f] = v
            filled.append(f)
        elif same_text(current, v) or (f == "cell_number" and digits_of(current) == v):
            filled.append(f)
    for key in ["education", "experience"]:
        rows = profile[key]
        if not rows:
            continue
        if not base[key]:
            base[key] = rows
            filled.append(key)
        else:
            k = ROW_KEY[key]
            if len(base[key]) == len(rows) and not [i for i in range(len(rows)) if not same_text(base[key][i].get(k), rows[i].get(k))]:
                filled.append(key)
    return filled


def known_fields(emp, enr):
    out = []
    for f in FIELDS:
        if value_of(f, emp, enr):  # Check / Int fields count only when non-zero
            out.append(f)
    for t in TABLES:
        if rows_of(t, emp, enr):
            out.append(t[0])
    return out


def answer(employee):
    base = {"user": frappe.session.user, "cutoff": CUTOFF, "employee": None, "eligible": False, "needed": False}
    if not employee:
        return base
    doc = frappe.get_doc("Employee", employee)
    base["employee"] = doc.name
    base["employee_name"] = doc.employee_name
    base["date_of_joining"] = str(doc.date_of_joining) if doc.date_of_joining else None
    base["eligible"] = is_eligible(doc.date_of_joining)
    if not base["eligible"]:
        return base
    enr = enrollment_of(doc.name, False)
    values = {}
    for f in FIELDS:
        values[f] = shown_value(f, value_of(f, doc, enr))
    base["values"] = values
    for t in TABLES:
        base[t[0]] = [pick(row, t[2]) for row in rows_of(t, doc, enr)]
    base["declaration"] = bool(enr and enr.get("declaration_accepted"))
    base["submitted_on"] = submitted_on(enr)
    base["prefilled"] = []
    app = find_applicant(doc)
    if app:
        base["prefilled"] = prefill(base, app)
    known = json.loads(enr.known_fields) if enr and enr.get("known_fields") else known_fields(doc, enr)
    for k in known or []:
        has = base[k] if k in base and isinstance(base[k], list) else base["values"].get(k) not in [None, "", "No"]
        if has and k not in base["prefilled"]:
            base["prefilled"].append(k)
    base["documents"] = documents_of(doc.name)
    meta = frappe.get_meta("Employee")
    vals = {}
    for f in FIELDS:
        vals[f] = stored_value(f, base["values"].get(f))
    base["missing"] = missing_of(vals, bool(base["education"]), bool(base["epf_nominees"]), bool(base["eps_family"]), base["documents"])
    # Started (an Enrollment exists, made by the joiner's first save) but not
    # submitted: still needed, so a half-done form is not dropped unsubmitted.
    base["needed"] = len(base["missing"]) > 0 or bool(enr and enr.get("status") != "Submitted")
    base["options"] = {
        "gender": [g.name for g in frappe.get_all("Gender", fields=["name"], ignore_permissions=True)],
        "blood_group": select_options(meta, "blood_group"),
        "marital_status": select_options(meta, "marital_status"),
        "bank_account_type": select_options(frappe.get_meta(ENROLLMENT), "bank_account_type"),
    }
    return base


def eligible_doc():
    employee = find_employee()
    if not employee:
        frappe.throw("No Employee record is linked to your login. Please contact HR.")
    doc = frappe.get_doc("Employee", employee)
    if not is_eligible(doc.date_of_joining):
        frappe.throw("The enrollment form is only for new joiners joining after 1 Dec 2026.")
    if frappe.db.get_value(ENROLLMENT, {"employee": employee}, "status") == "Submitted":
        frappe.throw("Your enrollment form is already submitted and can no longer be changed. Please contact HR for any correction.")
    return doc


def stored_value(f, v):
    if f in CHECKS:
        return 1 if v in ["Yes", "yes", "1", 1, True] else 0
    if f in INTS:
        return frappe.utils.cint(v) if v else None
    return v or None


def save(data, submit):
    doc = eligible_doc()
    enr = enrollment_of(doc.name, True)
    if not enr.get("known_fields"):
        enr.known_fields = json.dumps(known_fields(doc, enr))
    values = data.get("values") or {}
    for f in FIELDS:
        if f not in values:
            continue
        v = values.get(f)
        v = v.strip() if isinstance(v, str) else v
        if not v and f in NEVER_BLANK:
            continue
        if f in ENROLL_FIELDS:
            enr.set(enroll_name(f), stored_value(f, v))
        else:
            doc.set(f, stored_value(f, v))
    if doc.get("ifsc_code"):
        doc.ifsc_code = doc.ifsc_code.upper()
        if frappe.get_meta("Employee").has_field("custom_ifsc_code"):
            doc.custom_ifsc_code = doc.ifsc_code
    for prefix in ["fsl_current_", "fsl_permanent_"]:
        if doc.get(prefix + "address_line1") and not doc.get(prefix + "country"):
            doc.set(prefix + "country", "India")
    enr_meta = frappe.get_meta(ENROLLMENT)
    for f in BANK_COPY:
        if enr_meta.has_field(f):
            enr.set(f, doc.get(f))

    for t in TABLES:
        if t[0] not in data:
            continue
        owner = enr if t[3] else doc
        owner.set(t[1], [])
        for row in data.get(t[0]) or []:
            clean = pick(row, t[2])
            if [k for k in t[2] if clean.get(k)]:
                owner.append(t[1], clean)

    if submit:
        vals = {}
        for f in FIELDS:
            vals[f] = value_of(f, doc, enr)
        missing = missing_of(vals, bool(doc.get("education")), bool(enr.get("epf_nominees")), bool(enr.get("eps_family")), documents_of(doc.name))
        if not data.get("declaration"):
            missing.append("Declaration")
        if not documents_of(doc.name)["signature"]:
            missing.append("Signature")
        if missing:
            frappe.throw("Please fill in: " + ", ".join(missing))
        enr.declaration_accepted = 1
        enr.declaration_date = frappe.utils.nowdate()
        enr.status = "Submitted"
        enr.submitted_on = frappe.utils.now_datetime()

    doc.save(ignore_permissions=True)
    enr.save(ignore_permissions=True)
    link_passport(doc.name)  # the Enrollment may be new: link a passport uploaded before it existed
    link_enrollment_docs(doc.name)  # likewise the Aadhaar / PAN copies
    if submit:
        doc.add_comment("Comment", SUBMITTED_NOTE)
    return answer(doc.name)


def upload(kind, filename, content):
    if kind not in DOC_KINDS:
        frappe.throw("Unknown document type.")
    if not filename or not content:
        frappe.throw("No file was sent.")
    # base64 is 4 characters for every 3 bytes
    if len(content) * 3 / 4 > MAX_FILE_BYTES:
        frappe.throw("That file is over 5 MB. Please choose a smaller one.")
    lower = filename.lower()
    allowed = [".jpg", ".jpeg", ".png"] if kind == "photo" else [".pdf", ".jpg", ".jpeg", ".png"]
    if kind == "signature":
        allowed = [".png"]
    if not [ext for ext in allowed if lower.endswith(ext)]:
        frappe.throw("Please upload a " + " / ".join(allowed) + " file.")
    doc = eligible_doc()
    if kind in ["photo", "pan", "passbook", "signature"]:
        for old in enroll_files(doc.name):  # with the Attach-field copies
            if old.file_name.startswith("enroll-" + kind + "-"):
                frappe.get_doc("File", old.name).delete(ignore_permissions=True)
    f = frappe.get_doc({
        "doctype": "File",
        "file_name": "enroll-" + kind + "-" + filename,
        "attached_to_doctype": "Employee",
        "attached_to_name": doc.name,
        "is_private": 1,
        "content": content,
        "decode": True,
    })
    f.insert(ignore_permissions=True)
    if kind == "photo":
        frappe.db.set_value("Employee", doc.name, "image", f.file_url)
    if kind == "passport":
        link_passport(doc.name)
    if kind in ["aadhaar", "pan"]:
        link_enrollment_docs(doc.name)
    return {"kind": kind, "file": {"name": f.name, "file_name": filename, "file_url": f.file_url}}


action = frappe.form_dict.get("action")
if action == "save":
    frappe.response["message"] = save(json.loads(frappe.form_dict.get("data") or "{}"), str(frappe.form_dict.get("submit")) == "1")
elif action == "upload":
    frappe.response["message"] = upload(frappe.form_dict.get("kind"), frappe.form_dict.get("filename"), frappe.form_dict.get("content"))
else:
    frappe.response["message"] = answer(find_employee())
