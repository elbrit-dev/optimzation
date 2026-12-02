// CLIENT SCRIPT — Name: "Employee - Enrollment connection", DocType: Employee,
// Apply To: Form, Enabled. Source of truth for the ERP's copy; keep in step.
//
// Shows Employee Enrollment under the Employee's Connections tab.
// A Document Links row in Customize Form is not enough here: HRMS overrides the
// Employee dashboard (override_doctype_dashboards) and returns its own list of
// groups, which drops custom links. So the group is added in the browser, once
// per form, after the dashboard data is built. Counts still come from the
// server (fieldname "employee", the dashboard's own fieldname).
frappe.ui.form.on('Employee', {
	onload(frm) {
		const dash = frm.dashboard;
		if (!dash || !dash.add_transactions) return;
		if (!dash.data && dash.init_data) dash.init_data();
		const groups = (dash.data && dash.data.transactions) || [];
		if (groups.some((g) => (g.items || []).includes('Employee Enrollment'))) return;
		dash.add_transactions([{ label: __('Enrollment'), items: ['Employee Enrollment'] }]);
	},
});
