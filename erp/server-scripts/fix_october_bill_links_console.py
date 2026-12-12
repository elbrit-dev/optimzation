# SYSTEM CONSOLE -- PROD, 8 Dec 2026: ATTACH 71 October TA/DA bill files to their claims.
# Why: 71 bills on 7 October Field TA/DA claims (Rs 52,016, paid in the 30 Nov Additional Salaries) are linked
#   correctly from their claim lines (custom_bill), but their File records are ATTACHED TO NOTHING (Home).
#   A private file attached to nothing opens only for its uploader and Administrator, so the claim, the
#   approvals page, the dashboard and the it@ token / ERP Prod Read connector cannot open these bills.
#   (Checked 8 Dec with the Administrator token: every one of the 71 exists; spot-checked visually.)
# What this does: for each file link below, the File record(s) with that file_url and NO attachment are
#   attached to the claim (attached_to_doctype "Expense Claim", attached_to_name <claim>), and one comment is
#   added on each claim. Nothing else: claim lines, amounts, approvals, Additional Salary are not touched.
# Checks first, ALL-OR-NOTHING: every link must have a File record; one attached to a DIFFERENT document
#   stops the run. If anything fails, NOTHING is changed. Safe to re-run (already attached = skipped).
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.

DRY = True
W = "WOULD " if DRY else ""

FILES = {
    "HR-EXP-2026-00065": [
        "/private/files/17959366619808002598523132660103.jpg",
        "/private/files/17959363045911445471088006905579.jpg",
        "/private/files/17959367075636023166493411126458.jpg"
    ],
    "HR-EXP-2026-00162": [
        "/private/files/kakinada 8nov hotel bill.jpeg",
        "/private/files/8th food bill.jpeg",
        "/private/files/8th food bill2.jpeg",
        "/private/files/9th food bill.jpeg",
        "/private/files/9th food bill2.jpeg",
        "/private/files/10tea bill.jpeg",
        "/private/files/10th food bill.jpeg",
        "/private/files/Atp hotel bill.jpeg",
        "/private/files/15 food bill.jpeg",
        "/private/files/17 food bill.jpeg",
        "/private/files/17nov food bill 2.jpeg",
        "/private/files/24nov hotel bill.jpeg",
        "/private/files/21nov food bill1.jpeg",
        "/private/files/21 NOV FOOD BILL2.jpeg",
        "/private/files/21FOOD BILL3.jpeg",
        "/private/files/22 FOOD BILL.jpeg",
        "/private/files/22FOOD BILL2.jpeg",
        "/private/files/22FOOD BILL3.jpeg",
        "/private/files/22FOOD BILL4.jpeg",
        "/private/files/23FOOD BILL1.jpeg",
        "/private/files/23 FOOD BILL2.jpeg",
        "/private/files/23FOOD BILL3.jpeg",
        "/private/files/24 TRAIN TKT1.jpeg",
        "/private/files/24TRAIN TKT2.jpeg",
        "/private/files/28 Hotel bill.jpeg",
        "/private/files/27 food bill2.jpeg",
        "/private/files/27 food bill3.jpeg"
    ],
    "HR-EXP-2026-00206": [
        "/private/files/Screenshot_2026-11-30-13-27-44-45_6012fa4d4ddec268fc5c7112cbb265e7.jpg",
        "/private/files/Screenshot_2026-11-30-13-41-16-06_96b26121e545231a3c569311a54cda96.jpg",
        "/private/files/Screenshot_2026-11-30-13-44-55-45_96b26121e545231a3c569311a54cda96.jpg",
        "/private/files/Screenshot_2026-11-30-14-07-43-34_96b26121e545231a3c569311a54cda96.jpg"
    ],
    "HR-EXP-2026-00383": [
        "/private/files/17960123933226114460810878629966.jpg",
        "/private/files/17960124119761152500265595392145.jpg",
        "/private/files/17960124996277478952045505993974.jpg",
        "/private/files/17960127347202264805809176232481.jpg",
        "/private/files/17960128860618140262899531982786.jpg",
        "/private/files/17960123647235330000345630483950.jpg",
        "/private/files/17960124318259140945463259745371.jpg",
        "/private/files/17960124682146534106270951966334.jpg",
        "/private/files/17960124859563163201045741690890.jpg",
        "/private/files/17960125189834918476100081178766.jpg"
    ],
    "HR-EXP-2026-00518": [
        "/private/files/Screenshot_2026-11-29-07-51-50-25_439a3fec0400f8974d35eed09a31f914.jpg",
        "/private/files/17960203658565803599186074607753.jpg",
        "/private/files/17959357774198488706103233259299.jpg",
        "/private/files/17959359062908847210617076173659.jpg",
        "/private/files/Screenshot_2026-11-29-13-26-14-21_439a3fec0400f8974d35eed09a31f914.jpg",
        "/private/files/17959406266241634721260605783733.jpg",
        "/private/files/17959393781425298857646059122266.jpg",
        "/private/files/17959394024014563864416276289199.jpg",
        "/private/files/17959394329576889498801836635555.jpg",
        "/private/files/IMG_20261129_133548.jpg",
        "/private/files/17959400388976907134932654429342.jpg",
        "/private/files/Screenshot_2026-11-29-13-26-29-88_439a3fec0400f8974d35eed09a31f914.jpg",
        "/private/files/17959400889662674755446996073613.jpg",
        "/private/files/17959401345515011263399984621183.jpg",
        "/private/files/17959401611483429701383972981491.jpg",
        "/private/files/17959401926774610592613059400980.jpg",
        "/private/files/17959405289224711606842211352013.jpg"
    ],
    "HR-EXP-2026-00557": [
        "/private/files/17959491911235018787120269672243.jpg",
        "/private/files/17960155240198548936662433698919.jpg",
        "/private/files/17960155911992886199777516264904.jpg",
        "/private/files/1795960311822955722840134108861.jpg",
        "/private/files/17959603423125972145682585320428.jpg",
        "/private/files/17959604072305033941003490297376.jpg",
        "/private/files/17959605313173760877775955414845.jpg",
        "/private/files/17959605601384529376592021009563.jpg",
        "/private/files/17959605836683451096998818656354.jpg"
    ],
    "HR-EXP-2026-00523": [
        "/private/files/E00069-fuel-2026-10-23.jpg"
    ]
}

bad = []
todo = []
skip = 0
for claim in FILES:
    if not frappe.db.exists("Expense Claim", claim):
        bad.append(claim + ": claim not found")
        continue
    for url in FILES[claim]:
        hit = frappe.get_all("File", filters={"file_url": url}, fields=["name", "attached_to_doctype", "attached_to_name"])
        if not hit:
            bad.append(claim + ": no File record for " + url)
            continue
        loose = [h.name for h in hit if not h.attached_to_name]
        mine = [h.name for h in hit if h.attached_to_name == claim]
        other = [h for h in hit if h.attached_to_name and h.attached_to_name != claim]
        if other:
            bad.append(claim + ": " + url + " is attached to " + str(other[0].attached_to_doctype) + " " + str(other[0].attached_to_name))
        elif loose:
            todo.append([claim, url, loose])
        elif mine:
            skip = skip + 1

n = 0
for t in todo:
    n = n + len(t[2])
print("files to attach: " + str(len(todo)) + " links (" + str(n) + " File records) | already attached: " + str(skip))
for b in bad:
    print("PROBLEM: " + b)

if bad:
    print("STOPPED -- " + str(len(bad)) + " problem(s); nothing changed.")
elif not todo:
    print("nothing to do.")
else:
    for claim in FILES:
        mine = [t for t in todo if t[0] == claim]
        if not mine:
            continue
        print(W + "attach " + str(len(mine)) + " bill file(s) to " + claim)
        if not DRY:
            for t in mine:
                for name in t[2]:
                    frappe.db.set_value("File", name, {"attached_to_doctype": "Expense Claim", "attached_to_name": claim}, update_modified=False)
            frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "Expense Claim", "reference_name": claim,
                            "content": "Bill files attached by the office (8 Dec 2026): " + str(len(mine))
                            + " bill(s) on this claim were uploaded but attached to nothing, so the claim could not open them. Amounts unchanged."}).insert(ignore_permissions=True)
    print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
