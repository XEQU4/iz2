# Logo and earlier screenshots

The current README screenshots and demo are in [../screenshots](../screenshots/README.md).
The PNG captures below are from 7 December 2026 and are kept for the
[archived README](../archive/2026-10-11/README-before.md).

## Earlier screenshots (7 December 2026)

Captured from the running IZ2 React workspace and API reference on 7 December
2026, with the current graphite design, shared cosmic background and IZ² logo.
These are browser captures, not generated mockups or edited application screens.

| File             | Screen                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `overview.png`   | Overview hero with the connection sphere                                                        |
| `graph.png`      | Group of three suppliers sharing one verified director; the director is selected                |
| `candidates.png` | Candidates for review: one shared address and one shared email, each between two suppliers      |
| `contracts.png`  | Contract list; a main contract with two amendments is expanded to its history and subject lines |
| `catalog.png`    | Company directory, nine fictional companies, group links and KATO-based locations               |
| `api.png`        | English API reference grouped by resource                                                       |

Overview is captured at 1440 × 650, the graph at 1440 × 1160 and the other screens
at 1440 × 1040. The graph and contract views are scrolled to the relevant section.
Captures contain only the browser viewport, with no browser chrome, desktop, image
compositing or changes to the interface for presentation. The images are stored
losslessly; palette reduction was rejected because it greyed the coloured accents.

All displayed entities, identifiers, contacts, dates and relationships come from
an isolated fictional fixture in a throwaway SQLite database. It contains no
working database records, user accounts, source credentials or real company
checks, and no registry, KGD or model request was made. Region and city names come
from real KATO classifier codes; everything else is invented. Screenshots show
saved template analyses and do not claim a model generated those results.

The fixture has nine companies (eight suppliers, one customer) and three people.
Under evidence graph 5 it forms two groups, one by a shared verified director and
one by a shared address and phone, and two review candidates (a shared address and
a shared email). Twenty-eight contract records form 24 contracts: three have
amendments, and every record has a read card with subject lines. One company is
placed by the address fallback. The dataset is not shipped as an installation
seed. The private capture scripts stay under ignored `artifacts/readme-20261207/`.

When updating the images, use fictional data, wait for fonts, records and heading
animations to finish, move the pointer off interactive elements and inspect the
saved image. Keep names, credentials and identifiers from the working database
out of these public assets. Capture the running interface; do not alter displayed
scores or counts for presentation.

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

`company.png` predates the IZ² logo; it remains referenced by the archived README
and is kept outside the current screenshot gallery.
