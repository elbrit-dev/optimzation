# Doctor Card Save - Elbrit One "Visiting card" in the doctor popup (2026-12-16)
# -----------------------------------------------------------------------------
# Server Script
#   Script Type : API
#   API Method  : save_doctor_card
#   Allow Guest : No
#
# The rep photographs the doctor's visiting card (or board / Rx pad); the app
# reads the doctor's name, speciality and degree off it and checks the name
# is this doctor's. Then this script, in one transaction:
#   1. updates the doctor's speciality (Lead.custom_specialty, the Specialty
#      list) when the card gave one on that list
#   2. keeps the card as a "Visiting Cards" record: linked to the doctor, with
#      the photo, the degree, the speciality read, the OLD speciality and the
#      fingerprints. Status "Applied" when the speciality was set, else "Pending".
#
# Input (JSON body):
#   doctor        the Lead code (DR-574)
#   card_name     the doctor's name as printed on the card
#   speciality    a Specialty code read from the card (CARDIO), or ""
#   degree        the degrees as printed ("MBBS, MD")
#   source_type   "Visiting card" | "Address board" | "Letterhead" | "Prescription pad" | "Other"
#   card_image    the photo's file URL (uploaded first, private)
#   file_sha256, image_hash, text_hash   the photo's fingerprints
#   detected_speciality, detected_degree  what the card reader saw; the rep may
#                 edit speciality / degree, both are kept (16 Dec 2026)
#
# Output: { name, status, old_speciality, speciality, changed, doctor }
#
# Sandbox notes: a def sees only its arguments and frappe; no dict keys
# starting with "_"; frappe.utils.now() for times.

if frappe.db.exists("Has Role", {"parent": frappe.session.user, "parenttype": "User", "role": "Elbrit Viewer"}):
    frappe.throw("Read-only access: this action is not available.", frappe.PermissionError)

SOURCES = ["Visiting card", "Address board", "Letterhead", "Prescription pad", "Other"]


def clean(value, size):
    if value is None:
        return ""
    return str(value).strip()[:size]


def words(s):
    # "Dr. K. Balasubramanian" -> ["balasubramanian"]: 3+ letter words, no Dr
    out = []
    w = ""
    for ch in (s or "").lower() + " ":
        if "a" <= ch <= "z":
            w = w + ch
        else:
            if len(w) >= 3 and w != "dr":
                out.append(w)
            w = ""
    return out


def letters(s):
    t = ""
    for ch in (s or "").lower():
        if "a" <= ch <= "z":
            t = t + ch
    if t.startswith("dr"):
        t = t[2:]
    return t


def lev(a, b):
    # Levenshtein edit distance
    if abs(len(a) - len(b)) > 3:
        return 99
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i]
        for j in range(1, len(b) + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost))
        prev = cur
    return prev[len(b)]


def slip_for(w):
    # letters a misread may get wrong: 0 under 5, 1 from 5, 2 from 9
    if len(w) >= 9:
        return 2
    if len(w) >= 5:
        return 1
    return 0


def name_matches(doctor_name, card_name):
    # Same rule as the app (DoctorVisitingCard.jsx cardNameMatches): the
    # doctor's MAIN name (longest word) must be on the card, within a slip;
    # also as two words on the card, or two of the doctor's words as one.
    mine = words(doctor_name)
    theirs = words(card_name)
    if not mine:
        a = letters(doctor_name)
        return bool(a) and a == letters(card_name)
    if not theirs:
        return False
    main = mine[0]
    for w in mine:
        if len(w) > len(main):
            main = w
    slip = slip_for(main)
    for t in theirs:
        if lev(main, t) <= slip:
            return True
    for k in range(len(theirs) - 1):
        if lev(main, theirs[k] + theirs[k + 1]) <= slip:
            return True
    for k in range(len(mine) - 1):
        two = mine[k] + mine[k + 1]
        for t in theirs:
            if lev(two, t) <= max(1, slip_for(two)):
                return True
    return False


body = frappe.form_dict
doctor = clean(body.get("doctor"), 140)
card_name = clean(body.get("card_name"), 140)
spec = clean(body.get("speciality"), 140)
degree = clean(body.get("degree"), 140)
source = clean(body.get("source_type"), 40) or "Visiting card"
image = clean(body.get("card_image"), 500)
seen_spec = clean(body.get("detected_speciality"), 140)
seen_degree = clean(body.get("detected_degree"), 140)
edited = seen_spec != spec or seen_degree != degree

if not doctor:
    frappe.throw("Doctor is missing.")
rows = frappe.get_list("Lead", filters={"name": doctor}, fields=["name", "lead_name", "custom_specialty"], limit_page_length=1)
if not rows:
    frappe.throw("Doctor " + doctor + " was not found, or you can't see this doctor.", frappe.PermissionError)
lead = rows[0]
if source not in SOURCES:
    source = "Other"
if not card_name:
    frappe.throw("The doctor's name from the card is missing.")

# The name check again (the app checks first), the same Levenshtein rule.
if not name_matches(lead.get("lead_name"), card_name):
    frappe.throw("This card is for \"" + card_name + "\", not " + (lead.get("lead_name") or doctor) + ".")

# One card per doctor (a rejected one allows another).
same = frappe.get_all("Visiting Cards", filters={"doctor": doctor, "source_type": "Visiting card", "status": ["!=", "Rejected"]}, fields=["name"], limit_page_length=1)
if same and source == "Visiting card":
    frappe.throw("This doctor's card is already saved (" + same[0].get("name") + ").")

old = lead.get("custom_specialty") or ""
changed = False
valid = bool(spec) and bool(frappe.db.exists("Specialty", spec))
if valid and spec != old:
    frappe.db.set_value("Lead", doctor, "custom_specialty", spec)
    changed = True

now = frappe.utils.now()
doc = frappe.get_doc({
    "doctype": "Visiting Cards",
    "doctor_name": lead.get("lead_name") or doctor,
    "doctor": doctor,
    "card_for": "Existing doctor",
    "source_type": source,
    "status": "Applied" if valid else "Pending",
    "degree": degree,
    "speciality": spec,
    "old_speciality": old,
    "detected_speciality": seen_spec,
    "detected_degree": seen_degree,
    "remarks": "Name on the card: " + card_name + " (matched)" + (" · edited by the rep" if edited else ""),
    "card_image": image,
    "captured_by": frappe.session.user,
    "file_sha256": clean(body.get("file_sha256"), 140),
    "image_hash": clean(body.get("image_hash"), 140),
    "text_hash": clean(body.get("text_hash"), 140),
    "applied_on": now if valid else None,
})
doc.insert(ignore_permissions=True)

frappe.response["message"] = {
    "name": doc.name,
    "status": doc.status,
    "old_speciality": old,
    "speciality": spec if valid else old,
    "changed": changed,
    "doctor": doctor,
}
