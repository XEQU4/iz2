# Logo

The README screenshots and demo are in [../screenshots](../screenshots/README.md).

The current logo is the IZ² artwork, used as delivered (not redrawn):

| File                     | Use                                                                         |
| ------------------------ | --------------------------------------------------------------------------- |
| `iz2-wordmark-dark.svg`  | Wordmark for dark backgrounds (light strokes); README in dark mode          |
| `iz2-wordmark-light.svg` | Wordmark for light backgrounds (dark strokes); README in light mode         |
| `iz2-mark-dark.svg`      | Square mark for dark backgrounds                                            |
| `iz2-mark-light.svg`     | Square mark for light backgrounds                                           |
| `iz2-mark.svg`           | Same as `iz2-mark-dark.svg`                                                 |
| `iz2-avatar-1024.png`    | Social avatar (delivered at 1024 × 1024)                                    |

`frontend/src/assets/branding/` holds the canonical copies. React shows them
through `BrandMark` (wordmark in the sidebar and footer, square mark in the
mobile header). `static/images/` keeps byte-identical copies for the Django
templates (`/legacy/`, API docs), and `docs/assets/` for the README. Favicons
(`iz2-favicon.svg`, `favicon.ico`, `favicon-32.png`, `apple-touch-icon-180.png`)
are in `frontend/public/` and `static/images/`. `apps/api/test_static.py` checks
that the copies match and that the earlier raster logo is gone.

