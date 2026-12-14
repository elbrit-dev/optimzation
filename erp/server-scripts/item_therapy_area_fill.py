# Item "Therapy Area" (custom_therapy_area) — fill once per brand.
#
# ERP had no therapy-area field; the app's Product page worked the area out
# from Therapeutic Class / composition / Target Doctors
# (components/productTherapy.js). On 14 Dec 2026 the area became a real Item
# field: Custom Field "Item-custom_therapy_area" (Select, after Therapeutic
# Class, standard filter):
#   options: Diabetes, Cardiac, Ortho, Gyno, Neuro, Gastro, Nutrition, Others
#
# This fills it for every enabled product from the brand -> area list below
# (the app's own result, one area per brand). It only fills EMPTY values, so
# areas MIS has set by hand are kept and it is safe to run again.
#
# UAT: ran as a one-off Scheduler Event Server Script (cron), then disabled.
# PROD: paste into System Console (or the same one-off Server Script), after
# creating the Custom Field there.

BRAND_AREA = {
    "ACEBRIT": "Ortho",
    "AMOXIBRIT": "Others",
    "ARNIBLOC": "Cardiac",
    "AURAGEST": "Gyno",
    "BENISTAR": "Cardiac",
    "BISOBRIT": "Cardiac",
    "BRITORVA": "Cardiac",
    "BRITVIT": "Nutrition",
    "BRITVOG": "Diabetes",
    "C 500": "Nutrition",
    "C FERT": "Gyno",
    "CALBRIT": "Ortho",
    "CARDI": "Cardiac",
    "CARTITAB": "Ortho",
    "CHLORVIX": "Cardiac",
    "CILNITAB": "Cardiac",
    "CITIBRIT": "Neuro",
    "CZD": "Nutrition",
    "DABITON": "Cardiac",
    "DAFAX": "Diabetes",
    "DROXIT": "Gyno",
    "ELPROL": "Cardiac",
    "ELVIX": "Neuro",
    "Empabrit": "Diabetes",
    "EXIPAM": "Neuro",
    "FENZIT": "Gyno",
    "FERTIBRIT": "Gyno",
    "FOFA": "Gyno",
    "FOLBRIT": "Neuro",
    "GLIMIBRIT": "Diabetes",
    "GLIZATO": "Diabetes",
    "IEN": "Gyno",
    "LARGIX": "Nutrition",
    "LINATO": "Diabetes",
    "MAXFLORA": "Gastro",
    "MY20": "Nutrition",
    "MYCISS": "Ortho",
    "MYCLOP": "Cardiac",
    "MYGUT": "Gastro",
    "MYMAG": "Ortho",
    "MYWASH": "Gyno",
    "NEBILOC": "Cardiac",
    "NERO PG": "Neuro",
    "NEURONZ": "Neuro",
    "NIG CR": "Cardiac",
    "NIKOBRIT": "Cardiac",
    "OLMETOP": "Cardiac",
    "ONLY E": "Nutrition",
    "ONLY Q": "Cardiac",
    "PANBRIT": "Gastro",
    "PREGABRIT": "Neuro",
    "RABRITON": "Gastro",
    "ROZULA": "Cardiac",
    "RUTONZ": "Ortho",
    "SITADOC": "Diabetes",
    "TELBRIT": "Cardiac",
    "TENLIBRIT": "Diabetes",
    "TENLITAB": "Diabetes",
    "TICABRIT": "Cardiac",
    "TORBRIT": "Cardiac",
    "TRIGLIMIBRIT": "Diabetes",
    "VEINEX": "Cardiac",
    "VERTONZ": "Neuro",
    "VILZATO": "Diabetes",
    "ZI24": "Nutrition",
}

items = frappe.get_all(
    "Item",
    filters={"item_group": "Products", "disabled": 0},
    fields=["name", "brand", "custom_therapy_area"],
    limit_page_length=0,
)
done = 0
missing = []
for it in items:
    if it.custom_therapy_area:
        continue
    area = BRAND_AREA.get((it.brand or "").strip())
    if not area:
        missing.append(it.name)
        continue
    frappe.db.set_value("Item", it.name, "custom_therapy_area", area, update_modified=False)
    done += 1

# Scheduled jobs commit by themselves; in System Console tick "Commit".
# No str.format here: safe_exec calls it "an unsafe attribute", and the error
# rolls back every write above (UAT, 14 Dec 2026).
frappe.log_error(
    title="Item therapy area fill",
    message="set " + str(done) + " of " + str(len(items)) + "; no brand area: " + (", ".join(missing) or "none"),
)
#
# PROD ran it on 14 Dec 2026 as a one-off API Server Script
# (api_method elbrit_item_therapy_area_fill, called once with the it@ token,
# then disabled), ending with
#   frappe.response["message"] = {"set": done, "products": len(items), "no_brand_area": missing}
# instead of the log line: it set 213 of 213.
