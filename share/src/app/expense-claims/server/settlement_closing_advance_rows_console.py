# SYSTEM CONSOLE -- PROD, 1 Dec 2026: SETTLEMENT CLOSING SHOWS THE ADVANCE ON THE EMPLOYEE ROW.
# Web Page "settlement-closing": an employee whose paid cash advance covers part of the bills (Sanjay S P) shows the
# net amount in "Approved . to close" with "Rs 72,863.95 - Rs 34,597 advance" under it; the "Approved . to close" card
# shows the total net, "N bills . Rs 34,597 from advance". The Final closing amount was already net -- only the display.
# 4 spots in the page script (each must match exactly once, else nothing is saved); the old script kept as a private File.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
PATCHES = [['      (data.bills || []).forEach(function (b) { if (t[b.stage]) { t[b.stage][0] += b.amount; t[b.stage][1]++; } });\n      ["approved", "waiting", "closed", "rejected"].forEach(function (k) {\n', '      (data.bills || []).forEach(function (b) { if (t[b.stage]) { t[b.stage][0] += b.amount; t[b.stage][1]++; } });\n      // what paid cash advances still cover comes off the approved bills (1 Dec 2026)\n      var byEmp = {}, adv = data.advances || {}, off = 0;\n      (data.bills || []).forEach(function (b) { if (b.stage === "approved") byEmp[b.employee] = (byEmp[b.employee] || 0) + b.amount; });\n      Object.keys(byEmp).forEach(function (k) { off += Math.min(Number(adv[k]) || 0, byEmp[k]); });\n      ["approved", "waiting", "closed", "rejected"].forEach(function (k) {\n'], ['        $(\'[data-k="\' + k + \'"]\').textContent = money(t[k][0]);\n        $(\'[data-k="\' + k + \'_sub"]\').textContent = plural(t[k][1], "bill");\n', '        $(\'[data-k="\' + k + \'"]\').textContent = money(k === "approved" ? t[k][0] - off : t[k][0]);\n        $(\'[data-k="\' + k + \'_sub"]\').textContent = plural(t[k][1], "bill") + (k === "approved" && off ? " · " + money(off) + " from advance" : "");\n'], ['    var cell = function (v) { return v ? \'<span class="sp-amt">\' + money(v) + "</span>" : \'<span class="sp-sub">–</span>\'; };\n\n', '    var cell = function (v) { return v ? \'<span class="sp-amt">\' + money(v) + "</span>" : \'<span class="sp-sub">–</span>\'; };\n    // approved bills less the paid cash advance still unused (1 Dec 2026): what goes in the salary\n    var approvedCell = function (x) {\n      var a = Math.min(Number((data.advances || {})[x.e.employee]) || 0, x.sum.approved);\n      if (!a) return cell(x.sum.approved);\n      return \'<span class="sp-amt">\' + money(x.sum.approved - a) + \'</span><span class="sp-sub" style="display:block">\' + money(x.sum.approved) + " − " + money(a) + " advance</span>";\n    };\n\n'], ['        + \'<td class="r sp-total">\' + cell(x.sum.approved) + "</td>"\n', '        + \'<td class="r sp-total">\' + approvedCell(x) + "</td>"\n']]

pg = frappe.get_doc("Web Page", "settlement-closing")
js = (pg.javascript or "").replace(chr(13) + chr(10), chr(10))
out = js
st = []
for p in PATCHES:
    if out.count(p[1]) == 1 and out.count(p[0]) == 0:
        st.append("done")
    elif out.count(p[0]) == 1:
        out = out.replace(p[0], p[1])
        st.append("patch")
    else:
        st.append("MISSING")
print("page script: " + str(st.count("patch")) + " to patch, " + str(st.count("done")) + " done, " + str(st.count("MISSING")) + " not found")
if "MISSING" in st:
    print("STOPPED -- the page is not the expected version; nothing changed.")
elif out == js:
    print("already up to date -- nothing to do.")
else:
    print(W + "update the settlement-closing page script")
    if not DRY:
        frappe.get_doc({"doctype": "File", "file_name": "settlement-closing-page-before-advance-rows-" + STAMP + ".js", "content": pg.javascript,
                        "is_private": 1, "attached_to_doctype": "Web Page", "attached_to_name": pg.name}).insert(ignore_permissions=True)
        pg.javascript = out
        pg.save(ignore_permissions=True)
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
