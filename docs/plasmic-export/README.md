# Plasmic Studio export (archive)

The app's pages were built in Plasmic Studio (project "Elbrit APP New",
`b6mXu8rXhi8fdDd6jwb8oh`) until December 2026. They are now plain Next.js pages
in `components/screens/` + `components/shell/`. This folder keeps Studio's
generated code so nothing designed there is lost.

| Folder | Studio version | Served on |
|---|---|---|
| `100.0.3-prod/` | 100.0.3 (`prod` tag) | app.elbrit.org until the switch |
| `100.2.0-uat/` | 100.2.0 (latest publish) | app-uat.elbrit.org until the switch |

Each holds `pages/` (route files), `components/plasmic/elbrit_app_new/`
(`Plasmic<Page>.jsx` = the page's full logic, `Plasmic<Page>.module.css` = its
CSS) and the dependency projects (antd5, tabs, react-aria, …; the Tabler icon
library is left out for size). Generated with `@plasmicapp/cli sync`
(blackbox scheme, JavaScript), not built or shipped: nothing imports it.

ERP keys, the Plasmic project tokens and the CMS token that Studio had written
into pages are replaced with `REDACTED_*`.

To port something from here, see `LEFT-OUT.md` for what each page did not
carry over and why.
