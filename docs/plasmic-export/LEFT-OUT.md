# What the plain pages left out, and why

Everything visible on app.elbrit.org / app-uat.elbrit.org was ported; the
items below were either hidden in Studio (CSS `display: none`, or a state that
never turned on) or did nothing anyone could see. Find each in
`<version>/components/plasmic/elbrit_app_new/Plasmic<Page>.jsx` by its name.

| Page | Left out | Why |
|---|---|---|
| Layout New (shell) | `local2`, `loginCheck` SideEffects (as such) | Ported as `lib/session` (Me query + Me object); the `local` echo to localStorage "Me" kept, `console.clear()` dropped |
| Layout New | `freeBox__m71` (PushNotificationToggle), `atomMenu` (Logout), `freeBox__vn9Ni` (old profile block, Manage Profile button), `text__rLiSz` ("Hi, name") | `display: none` |
| Layout New | "App Version" text (`text__rrlJh`) | Showed the Plasmic version; no Plasmic now. Core Version kept |
| Layout New | `employee1` query (100.0.3: it@'s key in the page) | Replaced by `fetchPeople` as the real person (`actorToken`) |
| Homepage, Survey | `localStorage` SideEffect (`roundUp`, `view`) | Nothing reads those keys |
| Doctor | `freeBox___1Wgsn`: second Doctors provider + DoctorCard loop | `display: none`, but fetched the doctor list a second time |
| Doctor new (UAT) | `freeBox__mcKkd` card loop, `elbritDataView`, `freeBox__taWac` provider + cards | `display: none` |
| Secondary | `secondarySwitchControll` (Lakhs / Cards switches) | `display: none` |
| Primary | `primarySwitchControll` switches, `priamryTotalSummary` / `priamryTotalSummary2` (MolSalesCard), `orgSalesCardMix` loop (over `[]`), `helpReportForm__sFdE4` | `display: none`; the help form had an ERP key in the page |
| Product | `drawer` (AntdDrawer: variant chips, MolWarehouse list, "View full product page") | `drawer.open` was never set anywhere; only the stock sheet opens |
| Product | `batch` query | Read by nothing visible |
| Product item | `freeBox__t8Clk`, `freeBox__a2G2J`, `combobox`, `button__hCebr`, `h3` (old layout: sliders, tabs, RichTable, CommonDataTable, Label2, DocDetialKpi, MolWarehouse, Modal) | `display: none` everywhere |
| Product item | `batch` query | Fed only the hidden old layout |
| Profile | `profileUpdate`, `salarySlip`, `employeeDetails`, `doc` queries | Read by nothing; `documents` reads `employeeDocuments`, which the page never defined (so the list was always empty — kept as is) |
| Login | in-page ERP `login` / `userToken` calls with it@'s key; help form's ERP key | Moved to `/api/auth/login` and `/api/auth/impersonate` (server key, caller checked) |
| Approval (`/approval`) | whole page | Nothing linked to it, ERP key in the page; redirects to `/secondary/approval` |
| Maintenance Mode global context | Studio settings | Firestore `appConfig/maintenance` (see `pages/api/maintenance.js`) |
| Survey (prod branch only) | `/survey/[campaign]` page | `main` has no survey code (`share/src/app/survey`); the UAT branch keeps it |
