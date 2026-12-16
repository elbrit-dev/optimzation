# Doctor Clinic Save - Elbrit One "Add / Edit clinic / hospital" (2026-12-16)
# -----------------------------------------------------------------------------
# Server Script
#   Script Type : API
#   API Method  : save_doctor_clinic
#   Allow Guest : No
#
# The doctor popup's clinic sheet saves straight to ERP's Address (the user,
# 16 Dec 2026: no "Visiting Cards" request in between):
#   - the clinic / hospital: one Address, type "Clinic" or "Hospital"
#   - each pharmacy ticked:   one Address, type "Pharma"
#   - both linked to the doctor by Links (Dynamic Link -> Lead)
# One call, one database transaction: everything is saved, or nothing.
#
# Input (JSON body):
#   doctor      the Lead code (DR-574)
#   address     Edit: the clinic's ERP Address name; empty for Add
#   clinic      { address_title, address_type, address_line1, address_line2,
#                 city, state, pincode, latitude, longitude, google_place_id }
#   pharmacies  [{ address_title, address_line1, address_line2, city, state,
#                  pincode, phone, latitude, longitude, google_place_id }]
#               every pharmacy ticked for this clinic. On Edit, a Pharma
#               linked to this doctor within 500 m of the clinic and not in the
#               list loses its link to this doctor (it was unticked); the
#               Address itself stays.
#
# Add: the same place already in ERP (same Google place id, or same name and
# type within about 50 m) is reused and the doctor linked to it.
#
# Output: { address, status: "created" | "linked" | "already_linked" | "updated",
#           pharmacies: [{ address, status }], unlinked: n, doctor }
#
# Sandbox notes: no `math`; a def sees only its arguments and frappe; no dict
# keys starting with "_".

if frappe.db.exists("Has Role", {"parent": frappe.session.user, "parenttype": "User", "role": "Elbrit Viewer"}):
    frappe.throw("Read-only access: this action is not available.", frappe.PermissionError)

CLINIC_TYPES = ["Clinic", "Hospital"]
NEAR_M = 50
PHARMACY_RADIUS_M = 500


def clean(value, size):
    if value is None:
        return ""
    return str(value).strip()[:size]


def plus_code(lat, lng):
    # Open Location Code (Google plus code), 10 digits: about 14 m x 14 m
    alphabet = "23456789CFGHJMPQRVWX"
    lat = min(max(lat, -90.0), 89.9999999)
    while lng < -180:
        lng = lng + 360
    while lng >= 180:
        lng = lng - 360
    la = int((lat + 90) * 8000 + 0.0000001)
    lo = int((lng + 180) * 8000 + 0.0000001)
    code = ""
    for place in [160000, 8000, 400, 20, 1]:
        code = code + alphabet[la // place] + alphabet[lo // place]
        la = la % place
        lo = lo % place
        if place == 20:
            code = code + "+"
    return code


def metres(a_lat, a_lng, b_lat, b_lng):
    # Flat-earth distance, fine within a few km. cos(lat) by its series (no math module).
    x = a_lat * 3.141592653589793 / 180
    c = 1 - x * x / 2 + x * x * x * x / 24 - x * x * x * x * x * x / 720
    dy = (a_lat - b_lat) * 111320
    dx = (a_lng - b_lng) * 111320 * c
    return (dx * dx + dy * dy) ** 0.5


def point(row):
    lat = frappe.utils.flt(row.get("latitude"))
    lng = frappe.utils.flt(row.get("longitude"))
    if not lat or not lng or abs(lat) > 90 or abs(lng) > 180:
        return None
    return [lat, lng]


def fields_of(row, kind):
    ll = point(row)
    title = clean(row.get("address_title"), 140)
    out = {
        "address_title": title,
        "address_type": kind,
        "address_line1": clean(row.get("address_line1"), 240) or title,
        "address_line2": clean(row.get("address_line2"), 240),
        "city": clean(row.get("city"), 140),
        "state": clean(row.get("state"), 140),
        "pincode": clean(row.get("pincode"), 20),
    }
    phone = clean(row.get("phone"), 40)
    if phone:
        out["phone"] = phone
    place_id = clean(row.get("google_place_id"), 255)
    if place_id:
        out["custom_google_place_id"] = place_id
    if ll:
        out["custom_latitude"] = str(frappe.utils.flt(ll[0], 6))
        out["custom_longitude"] = str(frappe.utils.flt(ll[1], 6))
        out["custom_google_plus_code"] = plus_code(ll[0], ll[1])
    return out


def find_same(f, kinds, near_m):
    # The same place already in ERP: same Google place id, else same name and type nearby.
    if f.get("custom_google_place_id"):
        hit = frappe.db.get_value("Address", {"custom_google_place_id": f["custom_google_place_id"], "address_type": ["in", kinds], "disabled": 0}, "name")
        if hit:
            return hit
    if not f.get("custom_latitude"):
        return None
    lat = frappe.utils.flt(f["custom_latitude"])
    lng = frappe.utils.flt(f["custom_longitude"])
    rows = frappe.get_all("Address",
        filters={"address_title": f["address_title"], "address_type": ["in", kinds], "disabled": 0},
        fields=["name", "custom_latitude", "custom_longitude"], limit_page_length=50)
    for r in rows:
        rl = frappe.utils.flt(r.get("custom_latitude"))
        rg = frappe.utils.flt(r.get("custom_longitude"))
        if rl and rg and metres(lat, lng, rl, rg) <= near_m:
            return r.get("name")
    return None


def link_lead(doc, doctor):
    for l in doc.links:
        if l.link_doctype == "Lead" and l.link_name == doctor:
            return False
    doc.append("links", {"link_doctype": "Lead", "link_name": doctor})
    return True


def save_place(f, kinds, doctor, near_m):
    # Reuse the same place (link the doctor, fill a missing point / place id), else create it.
    hit = find_same(f, kinds, near_m)
    if hit:
        doc = frappe.get_doc("Address", hit)
        added = link_lead(doc, doctor)
        changed = added
        if f.get("custom_google_place_id") and not doc.get("custom_google_place_id"):
            doc.set("custom_google_place_id", f["custom_google_place_id"])
            changed = True
        if f.get("custom_latitude") and not frappe.utils.flt(doc.get("custom_latitude")):
            doc.set("custom_latitude", f["custom_latitude"])
            doc.set("custom_longitude", f["custom_longitude"])
            doc.set("custom_google_plus_code", f["custom_google_plus_code"])
            changed = True
        if changed:
            doc.save(ignore_permissions=True)
        return [doc.name, "linked" if added else "already_linked"]
    new = {"doctype": "Address", "country": "India", "gst_category": "Unregistered", "links": [{"link_doctype": "Lead", "link_name": doctor}]}
    for k in f:
        new[k] = f[k]
    doc = frappe.get_doc(new)
    doc.insert(ignore_permissions=True)
    return [doc.name, "created"]


body = frappe.form_dict
doctor = clean(body.get("doctor"), 140)
address = clean(body.get("address"), 140)
clinic = body.get("clinic") or {}
pharmacies = body.get("pharmacies") or []
if isinstance(clinic, str):
    clinic = frappe.parse_json(clinic) or {}
if isinstance(pharmacies, str):
    pharmacies = frappe.parse_json(pharmacies) or []

# --- checks ---
if not doctor:
    frappe.throw("Doctor is missing.")
if not frappe.get_list("Lead", filters={"name": doctor}, fields=["name"], limit_page_length=1):
    frappe.throw("Doctor " + doctor + " was not found, or you can't see this doctor.", frappe.PermissionError)
kind = clean(clinic.get("address_type"), 20)
if kind not in CLINIC_TYPES:
    frappe.throw("Type must be Clinic or Hospital.")
cf = fields_of(clinic, kind)
if not cf["address_title"]:
    frappe.throw("Clinic / hospital name is missing.")
if not cf.get("custom_latitude"):
    frappe.throw("Pin the clinic on the map first (latitude and longitude are needed).")
if not cf["city"]:
    frappe.throw("The town is missing for this spot. Pin it closer to a road, or search the clinic by name.")
if len(pharmacies) > 30:
    frappe.throw("Too many pharmacies in one save (30 at most).")

clat = frappe.utils.flt(cf["custom_latitude"])
clng = frappe.utils.flt(cf["custom_longitude"])

# --- the clinic / hospital ---
old_ll = None
if address:
    # Edit: only an Address of this doctor's, of type Clinic / Hospital.
    if not frappe.db.exists("Dynamic Link", {"parenttype": "Address", "parent": address, "link_doctype": "Lead", "link_name": doctor}):
        frappe.throw("This clinic isn't linked to " + doctor + ".", frappe.PermissionError)
    doc = frappe.get_doc("Address", address)
    if doc.address_type not in CLINIC_TYPES:
        frappe.throw("Only a clinic or hospital address can be edited here.")
    ol = frappe.utils.flt(doc.get("custom_latitude"))
    og = frappe.utils.flt(doc.get("custom_longitude"))
    if ol and og:
        old_ll = [ol, og]
    for k in cf:
        doc.set(k, cf[k])
    doc.save(ignore_permissions=True)
    clinic_name = doc.name
    status = "updated"
else:
    res = save_place(cf, CLINIC_TYPES, doctor, NEAR_M)
    clinic_name = res[0]
    status = res[1]

# --- the pharmacies ticked ---
ph_out = []
kept = []
for row in pharmacies:
    if not isinstance(row, dict):
        continue
    pf = fields_of(row, "Pharma")
    if not pf["address_title"]:
        continue
    if not pf["city"]:
        pf["city"] = cf["city"]
        if not pf["state"]:
            pf["state"] = cf["state"]
    res = save_place(pf, ["Pharma"], doctor, NEAR_M)
    kept.append(res[0])
    ph_out.append({"address": res[0], "status": res[1]})

# --- Edit: pharmacies unticked lose this doctor's link ---
unlinked = 0
if address:
    mine = frappe.get_all("Dynamic Link",
        filters={"parenttype": "Address", "link_doctype": "Lead", "link_name": doctor},
        fields=["parent"], limit_page_length=500)
    names = [m.get("parent") for m in mine if m.get("parent") not in kept]
    if names:
        rows = frappe.get_all("Address",
            filters={"name": ["in", names], "address_type": "Pharma"},
            fields=["name", "custom_latitude", "custom_longitude"], limit_page_length=500)
        for r in rows:
            rl = frappe.utils.flt(r.get("custom_latitude"))
            rg = frappe.utils.flt(r.get("custom_longitude"))
            if not rl or not rg:
                continue
            close = metres(clat, clng, rl, rg) <= PHARMACY_RADIUS_M
            if old_ll and metres(old_ll[0], old_ll[1], rl, rg) <= PHARMACY_RADIUS_M:
                close = True
            if not close:
                continue
            pd = frappe.get_doc("Address", r.get("name"))
            pd.set("links", [l for l in pd.links if not (l.link_doctype == "Lead" and l.link_name == doctor)])
            pd.save(ignore_permissions=True)
            unlinked = unlinked + 1

# The doctor's "Address Created" box
if not frappe.utils.cint(frappe.db.get_value("Lead", doctor, "custom_address_created")):
    frappe.db.set_value("Lead", doctor, "custom_address_created", 1)

frappe.response["message"] = {"address": clinic_name, "status": status, "pharmacies": ph_out, "unlinked": unlinked, "doctor": doctor}
