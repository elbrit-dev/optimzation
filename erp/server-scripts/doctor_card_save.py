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
#   card_name     the doctor's name on the card, in English letters (17 Dec
#                 2026: read from an Indian script when printed so)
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


def name_parts(s):
    # "Dr. G.C. Hiremath" -> (["hiremath"], ["g", "c"]): 3+ letter words, initials
    titles = ["dr", "drs", "mr", "mrs", "ms", "miss", "prof", "doctor", "smt"]
    words = []
    initials = []
    t = ""
    for ch in (s or "").lower() + " ":
        if "a" <= ch <= "z":
            t = t + ch
            continue
        if t and t not in titles:
            if len(t) >= 3:
                words.append(t)
            else:
                for c in t:
                    initials.append(c)
        t = ""
    return [words, initials]


def swap_first(s, pats, to):
    # left to right, the first of `pats` found at each place -> `to` (a regex a|b|c)
    out = ""
    i = 0
    while i < len(s):
        hit = None
        for p in pats:
            if s[i:i + len(p)] == p:
                hit = p
                break
        if hit:
            out = out + to
            i = i + len(hit)
        else:
            out = out + s[i]
            i = i + 1
    return out


def fold_name(w):
    # the same folding as lib/doctorNameMatch.js foldName
    s = ""
    for ch in (w or "").lower():
        if "a" <= ch <= "z":
            s = s + ch
    for a, b in [["x", "ks"], ["tch", "ks"], ["ph", "f"], ["w", "v"], ["zh", "l"], ["z", "j"], ["q", "k"], ["ck", "k"],
                 ["th", "t"], ["dh", "d"], ["bh", "b"], ["kh", "k"], ["gh", "g"], ["jh", "j"], ["sh", "s"],
                 ["b", "p"], ["g", "k"], ["d", "t"]]:
        s = s.replace(a, b)
    s = swap_first(s, ["ee", "ii", "ie"], "i")
    s = swap_first(s, ["oo", "ou"], "u")
    s = swap_first(s, ["au", "ov"], "o")
    if len(s) > 1:
        s = s[0] + s[1:].replace("ya", "a")
    if s.endswith("y"):
        s = s[:-1] + "i"
    out = ""
    for ch in s:
        if not out or out[-1] != ch:
            out = out + ch
    return out


def lev(a, b):
    # Levenshtein edit distance
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i]
        for j in range(1, len(b) + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost))
        prev = cur
    return prev[len(b)]


def vowel_swap(fa, fb, n):
    for i in range(len(fa)):
        if fa[i] == fb[i]:
            continue
        if fa[i] in "aeiou" and fb[i] in "aeiou":
            return True
        return n >= 9 and i > 0
    return False


def same_word(a, b, joined):
    fa = fold_name(a)
    fb = fold_name(b)
    if not fa or not fb:
        return False
    if fa == fb:
        return True
    n = min(len(a), len(b))
    d = lev(fa, fb)
    if d == 1 and n >= 5:
        if len(fa) != len(fb):
            if fa[0] == fb[0] or fa[1:] == fb or fb[1:] == fa:
                return True
        elif vowel_swap(fa, fb, n):
            return True
    if d == 2 and not joined and n >= 9 and abs(len(fa) - len(fb)) == 2 and fa[:3] == fb[:3]:
        return True
    return len(a) >= 6 and fb.startswith(fa) and len(fb) - len(fa) <= 5


def name_matches(doctor_name, card_name):
    # The same rule as the app (lib/doctorNameMatch.js doctorNameMatches):
    # every name word of the ERP name on the card, Indian spellings folded.
    mine = name_parts(doctor_name)
    theirs = name_parts(card_name)
    A = mine[0]
    B = theirs[0]
    if not A:
        a = "".join(mine[1])
        return bool(a) and a == "".join(theirs[1]) + "".join(B)
    if not B:
        return False
    full = [False for x in A]
    for k in range(len(A)):
        a = A[k]
        fa = fold_name(a)
        for b in B:
            if same_word(a, b, False):
                full[k] = True
        for i in range(len(B) - 1):
            if same_word(a, B[i] + B[i + 1], True):
                full[k] = True
            tail = fold_name(B[i + 1])
            if len(B[i]) >= 4 and len(B[i + 1]) >= 5 and len(fa) > len(tail) and fa.startswith(fold_name(B[i])[:4]) and fa.endswith(tail):
                full[k] = True
        if k + 1 < len(A):
            for b in B:
                if same_word(a + A[k + 1], b, True):
                    full[k] = True
                    full[k + 1] = True
    missing = [A[k] for k in range(len(A)) if not full[k]]
    if not missing:
        return True
    return len(missing) == 1 and len(missing) < len(A) and len(theirs[1]) > 0 and theirs[1][0] == missing[0][0]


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

# The name check again (the app checks first), the same rule as
# lib/doctorNameMatch.js (17 Dec 2026: every ERP name word, spellings folded).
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
