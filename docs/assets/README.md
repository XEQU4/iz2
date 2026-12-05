# README screenshots

Captured from the running IZ2 React workspace and Swagger reference on
11 October 2026. All four screens use the approved graphite and silver design,
shared cosmic background and the earlier transparent PNG logo (captured before the IZ² logo).
These are browser captures, not generated
mockups or edited application screens.

| File           | Screen                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------- |
| `overview.png` | Overview, six checked companies, three current verified people, 24 contracts and two groups |
| `graph.png`    | Three companies, one shared director and a shared address; the director is selected         |
| `catalog.png`  | Company directory, six fictional companies and saved-profile filters                        |
| `api.png`      | English API reference filtered to Companies, with its two GET endpoints visible             |

Overview is captured at 1440 × 650, the graph at 1440 × 1160, and the catalogue
and API at 1440 × 1040. The graph view is scrolled to show the complete explorer
and evidence panel. Captures contain only the browser viewport, with no browser
chrome, desktop, image compositing or changes to the interface for presentation.

All displayed entities, identifiers, contacts, dates and relationships come from
an isolated fictional fixture. It contains no working database records, user
accounts, source credentials or real company checks. Source labels illustrate
the interface; no live registry or KGD request was made. Screenshots show saved
template analyses and do not claim a model generated those results.

The fixture contains six companies and three people, with two groups: one formed
by a shared director and address, the other by a shared phone. The screenshot
dataset is not shipped as an installation seed. Private capture scripts and
verification reports stay under ignored `artifacts/readme/` and
`artifacts/noir-design/`.

When updating the images, use fictional data, wait for fonts, records and heading
animations to finish, and inspect the saved image. Keep names, credentials and
identifiers from the working database out of these public assets. Capture the
running interface; do not alter displayed scores or counts for presentation.

## Logo

The current logo is the IZ² artwork, used as delivered (not redrawn):

| File                     | Use                                                                         |
| ------------------------ | --------------------------------------------------------------------------- |
| `iz2-wordmark-dark.svg`  | Wordmark for dark backgrounds (light strokes); README in dark mode          |
| `iz2-wordmark-light.svg` | Wordmark for light backgrounds (dark strokes); README in light mode         |
| `iz2-mark-dark.svg`      | Square mark for dark backgrounds                                            |
| `iz2-mark-light.svg`     | Square mark for light backgrounds                                           |
| `iz2-mark.svg`           | Same as `iz2-mark-dark.svg`; keeps the name linked from the archived README |
| `iz2-avatar-1024.png`    | Social avatar (delivered at 1024 × 1024)                                    |

`frontend/src/assets/branding/` holds the canonical copies. React shows them
through `BrandMark` (wordmark in the sidebar and footer, square mark in the
mobile header). `static/images/` keeps byte-identical copies for the Django
templates (`/legacy/`, API docs), and `docs/assets/` for the README. Favicons
(`iz2-favicon.svg`, `favicon.ico`, `favicon-32.png`, `apple-touch-icon-180.png`)
are in `frontend/public/` and `static/images/`. `apps/api/test_static.py` checks
that the copies match and that the earlier raster logo is gone.

The screenshots above predate the IZ² logo and still show the earlier artwork.
`company.png` remains referenced by the archived README and is retained outside
the current screenshot gallery.
