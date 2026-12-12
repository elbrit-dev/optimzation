# SYSTEM CONSOLE -- PROD, 1 Dec 2026: TA/DA FINALISE IN BATCHES OF 80 -- ONE PRESS, WITH PROGRESS.
# The first Finalise of October (13:36) ran past the request time limit half way and NOTHING was saved.
# 1. Server Script "Field Expense Claims API", action finalize: 80 employees per call (one Additional Salary
#    each, as before); an employee who LEFT before the payroll date is skipped and named (the ERP refuses an
#    Additional Salary after the relieving date -- pay them in the Full & Final): October has one,
#    Manikanda Perumal Palanisamy (E00943, left 31 Oct).
# 2. Web Page "field-expenses" (the dashboard's Finalise): ONE press runs every batch in turn -- a progress bar
#    and "Finalised N of M employees · Rs · K left", each batch saved as it goes, a summary at the end
#    (who was skipped). If a batch fails, the ones before it stay saved: press Finalise again for the rest.
# Patches in place (3 spots in the script, 3 in the page; each must match exactly once, else nothing is
# saved); the old script and page script are kept as private Files.
# Paste into ERP > System Console (type Python), as Administrator.
#   1) DRY = True, "Commit" unticked.   2) DRY = False, TICK "Commit", Execute.   Safe to re-run.
# After a later redeploy of the dashboard, regenerate field_expense_claims_console.py from fx-claims.js first.

DRY = True
W = "WOULD " if DRY else ""
STAMP = str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-")
API_PATCHES = [['    # second claim in the same month; it is paid in the same line, not its own)\n    groups = {}\n', '    # second claim in the same month; it is paid in the same line, not its own)\n    # 1 Dec 2026: 80 employees per press -- all 324 at once ran past the request time\n    # limit and nothing was saved; press Finalise again until none is left\n    limit = frappe.utils.cint(fd.get("limit")) or 80\n    started = 0\n    left_over = 0\n    groups = {}\n'], ['        first = cs[0]\n        try:\n', '        first = cs[0]\n        # left before the payroll date: the ERP refuses an Additional Salary after the\n        # relieving date -- named here, paid in their Full & Final (1 Dec 2026)\n        rd = frappe.db.get_value("Employee", e, "relieving_date")\n        if rd and str(rd) < str(payroll_date):\n            for c in cs:\n                failed.append({"claim": c.name, "employee": (c.employee_name or c.employee) + " (left " + str(rd) + " -- pay in the Full & Final)"})\n            continue\n        if started >= limit:\n            left_over = left_over + 1\n            continue\n        started = started + 1\n        try:\n'], ['                                  "additional_salaries": len(paid_emps)}\n', '                                  "additional_salaries": len(paid_emps), "employees_left": left_over}\n']]
PAGE_PATCHES = [['      })() +\n      \'<div data-fxerr style="color:var(--critical);margin-top:6px"></div>\' +\n', '      })() +\n      \'<div data-fxprog hidden style="margin:10px 0 4px"><div style="height:8px;border-radius:99px;background:var(--surface-2);overflow:hidden"><div data-fxbar style="height:100%;width:0;background:var(--brand, #2563eb);transition:width .3s"></div></div><div data-fxstat style="margin-top:6px;font-size:13px"></div></div>\' +\n      \'<div data-fxerr style="color:var(--critical);margin-top:6px"></div>\' +\n'], ["    o.querySelector('[data-fxcancel]').onclick = function () { o.remove(); };\n    o.querySelector('[data-fxgo]').onclick = function () {\n", "    o.querySelector('[data-fxcancel]').onclick = function () { o.remove(); };\n    // 1 Dec 2026: the ERP finalises 80 employees per call (all at once ran past the\n    // request time limit) -- this one press calls it batch after batch until none is\n    // left, showing how many are done and how many remain; each batch is saved as it goes\n    o.querySelector('[data-fxgo]').onclick = function () {\n"], ["      var btn = this;\n      btn.disabled = true; btn.textContent = 'Finalising…';\n      api('POST', { action: 'finalize', month: M.month })\n        .then(function (r) {\n          o.remove();\n          var msg = (r.finalised || []).length + ' claim(s) finalised · ' + inr(r.total) + ' in payroll on ' + r.payroll_date +\n            ((r.failed || []).length ? '\\n' + r.failed.length + ' could not be finalised (see the ERP Error Log): ' + r.failed.map(function (f) { return f.employee; }).join(', ') : '');\n          window.alert(msg);\n          return load();\n        })\n        .catch(function (e) { o.querySelector('[data-fxerr]').textContent = e.message; btn.disabled = false; btn.textContent = 'Finalise'; });\n", '      var btn = this, cancel = o.querySelector(\'[data-fxcancel]\');\n      var people = ((trackOf().ready) || []).map(function (c) { return c.employee; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).length || 1;\n      var acc = { emps: 0, claims: 0, total: 0, skipped: [], pd: \'\' };\n      var prog = o.querySelector(\'[data-fxprog]\'), bar = o.querySelector(\'[data-fxbar]\'), stat = o.querySelector(\'[data-fxstat]\'), err = o.querySelector(\'[data-fxerr]\');\n      btn.disabled = true; cancel.disabled = true; btn.textContent = \'Finalising…\'; prog.hidden = false; err.textContent = \'\';\n      function show(left) {\n        bar.style.width = Math.min(100, Math.round(acc.emps * 100 / people)) + \'%\';\n        stat.innerHTML = \'Finalised <b>\' + acc.emps + \'</b> of \' + people + \' employees · \' + inr(acc.total) + (left ? \' · <b>\' + left + \'</b> left…\' : \'\');\n      }\n      function step() {\n        return api(\'POST\', { action: \'finalize\', month: M.month }).then(function (r) {\n          acc.claims += (r.finalised || []).length;\n          acc.emps += Number(r.additional_salaries) || 0;\n          acc.total += Number(r.total) || 0;\n          acc.pd = r.payroll_date || acc.pd;\n          acc.skipped = (r.failed || []).map(function (f) { return f.employee; }).filter(function (v, i, a) { return a.indexOf(v) === i; });\n          var left = Number(r.employees_left) || 0;\n          show(left);\n          if (left > 0 && (r.finalised || []).length) return step();\n        });\n      }\n      function finish(note) {\n        btn.disabled = false; btn.textContent = \'Close\'; cancel.hidden = true;\n        btn.onclick = function () { o.remove(); load(); };\n        if (note) err.textContent = note;\n      }\n      show(0);\n      step().then(function () {\n        bar.style.width = \'100%\';\n        stat.innerHTML = \'<b>Done</b> — \' + acc.emps + \' employees (\' + acc.claims + \' claims) · \' + inr(acc.total) + \' · payroll \' + esc(acc.pd) +\n          (acc.skipped.length ? \'<div style="margin-top:6px;color:var(--warn, #b45309)">Not finalised: \' + esc(acc.skipped.join(\'; \')) + \'</div>\' : \'\');\n        finish(\'\');\n      }).catch(function (e) {\n        finish(e.message + (acc.emps ? \' — \' + acc.emps + \' employees were finalised before this and are saved; press Finalise again for the rest.\' : \'\'));\n      });\n']]

def apply(text, pts):
    out = text
    st = []
    for p in pts:
        if out.count(p[1]) == 1 and out.count(p[0]) == 0:
            st.append("done")
        elif out.count(p[0]) == 1:
            out = out.replace(p[0], p[1])
            st.append("patch")
        else:
            st.append("MISSING")
    return [out, st]

sc = frappe.get_doc("Server Script", "Field Expense Claims API")
src = (sc.script or "").replace(chr(13) + chr(10), chr(10))
ra = apply(src, API_PATCHES)
wp = frappe.get_doc("Web Page", "field-expenses")
js = (wp.javascript or "").replace(chr(13) + chr(10), chr(10))
rp = apply(js, PAGE_PATCHES)
print("script: " + str(ra[1].count("patch")) + " to patch, " + str(ra[1].count("done")) + " done, " + str(ra[1].count("MISSING")) + " not found")
print("page:   " + str(rp[1].count("patch")) + " to patch, " + str(rp[1].count("done")) + " done, " + str(rp[1].count("MISSING")) + " not found")
if "MISSING" in ra[1] or "MISSING" in rp[1]:
    print("STOPPED -- this ERP is not the expected version; nothing changed.")
elif ra[0] == src and rp[0] == js:
    print("already up to date -- nothing to do.")
else:
    print(W + "patch the Field Expense Claims API and the field-expenses page")
    if not DRY:
        if ra[0] != src:
            frappe.get_doc({"doctype": "File", "file_name": "field-expense-claims-api-before-batches-" + STAMP + ".py", "content": sc.script,
                            "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": sc.name}).insert(ignore_permissions=True)
            sc.script = ra[0]
            sc.save(ignore_permissions=True)
        if rp[0] != js:
            frappe.get_doc({"doctype": "File", "file_name": "field-expenses-page-before-batches-" + STAMP + ".js", "content": wp.javascript,
                            "is_private": 1, "attached_to_doctype": "Web Page", "attached_to_name": wp.name}).insert(ignore_permissions=True)
            wp.javascript = rp[0]
            wp.save(ignore_permissions=True)
print("dry run -- nothing changed." if DRY else "done. (saved only if Commit was ticked)")
