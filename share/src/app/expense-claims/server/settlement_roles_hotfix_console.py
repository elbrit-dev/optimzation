# SYSTEM CONSOLE -- HOTFIX (prod, 26 Nov 2026): the roles patch used the name "_sd", which the ERP's
# restricted Python refuses ("invalid variable name because it starts with _") -> renamed to "sd_emp".
# Paste into ERP > System Console (type Python), logged in as Administrator, TICK "Commit", Execute.
sc = frappe.get_doc("Server Script", "Settlement API")
n = sc.script.count("_sd")
if n == 0:
    print("nothing to fix -- no _sd in the script")
else:
    frappe.get_doc({"doctype": "File", "file_name": "settlement-api-before-sd-hotfix-" + str(frappe.utils.now())[:16].replace("-", "").replace(":", "").replace(" ", "-") + ".py",
                    "content": sc.script, "is_private": 1, "attached_to_doctype": "Server Script", "attached_to_name": "Settlement API"}).insert(ignore_permissions=True)
    sc.script = sc.script.replace("_sd", "sd_emp")
    sc.save(ignore_permissions=True)
    print("fixed: " + str(n) + " x _sd -> sd_emp. done. (saved only if Commit was ticked)")
