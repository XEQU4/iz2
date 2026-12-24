# Logo

The README screenshots and demo are in [../screenshots](../screenshots/README.md).

Deepo, the robot detective, is the logo, the avatar and the tab icon since the December 2026
redesign. The earlier IZ² artwork stays for older documents, with a green accent:

| File                     | Use                                                                         |
| ------------------------ | --------------------------------------------------------------------------- |
| `iz2-wordmark-dark.svg`  | Wordmark for dark backgrounds (light strokes)                               |
| `iz2-wordmark-light.svg` | Wordmark for light backgrounds (dark strokes)                               |
| `iz2-mark-dark.svg`      | Square mark for dark backgrounds                                            |
| `iz2-mark-light.svg`     | Square mark for light backgrounds                                           |
| `iz2-mark.svg`           | Same as `iz2-mark-dark.svg` |
| `iz2-avatar.svg`, `iz2-avatar-1024.png` | Avatar for the README, GitHub and social networks: Deepo with a raised collar |
| `iz2-cover-en.png`, `iz2-cover-ru.png` | 1280 × 640 cover: the GitHub social preview (English) and the picture of a shared link (Russian, also `static/images/iz2-cover.png`) |

`frontend/src/assets/branding/` holds the canonical copies. In the interface `BrandMark` draws
Deepo's face in the colours of the chosen palette, and `templates/api/deepo_mark.html` does so on
the API page: change both together. `static/images/` keeps byte-identical copies for the Django
templates (`/legacy/`, API docs), and `docs/assets/` for the README. Favicons
(`iz2-favicon.svg`, `favicon.ico`, `favicon-32.png`, `apple-touch-icon-180.png`)
are in `frontend/public/` and `static/images/`; they show a larger face without the monocle, so
it stays readable at 16 px. `apps/api/test_static.py` checks
that the copies match and that the earlier raster logo is gone.
