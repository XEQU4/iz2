# Screenshots and demo

The desktop captures that show the sidebar, with release 1.1.1 at its foot,
were taken on 11 December 2026. The API reference and the phone captures date
from 9 December 2026, except `mobile-group-kk.webp`, also from 11 December. All
come from the running workspace in the isolated lab
(`scripts\lab.cmd`, port 8800). The lab is a separate Compose project with its
own database, filled by `scripts/lab_seed.py` with fictional records. It holds
no working records, personal data, source credentials or real company checks.

## Data shown

**All data on these images is fictional.**

- Every company, person, address, email and contract is invented. Names are
  marked as examples: companies such as ТОО «Демо Строй», ТОО «Пример Логистик»
  and ИП «Пример», people such as «Иванов Демо Иванович».
- Contract and lot numbers start with `ДЕМО-`, and emails use the reserved
  `example.invalid` domain.
- BINs are placeholders (`0000000880xx`).
- Only the region and city names come from real KATO classifier codes.

The fixture has nine companies and three people. It forms two groups (a shared
verified director; a shared address and phone) and two review candidates.
Three contracts have amendments. Role start dates are part of the fixture;
real sources give no appointment dates (see [Limitations](../LIMITATIONS.md)).
One group (shared director) shows a saved explanation composed by a local
`qwen3:4b` model through Ollama in the lab. It is an example run on the
fictional data. As in the working system, the model only chose and ordered
prepared evidence-bound statements. The other group keeps its labelled
template.

The signed-in account in the top bar is a lab-only demo account. Captures are
the browser viewport only: 1440 × 900 for desktop, and 390 × 844 or 430 × 932
for phones. The page footer, which carries contact details, is not in any capture.

## Files

| File | Screen |
| --- | --- |
| `overview-en.webp`, `overview-ru.webp`, `overview-kk.webp` | Overview hero |
| `groups-en.webp`, `groups-ru.webp` | Relationship groups with filters |
| `group-graph-en.webp`, `group-graph-ru.webp`, `group-graph-kk.webp` | Group page: the graph, the group summary and the start of the saved explanation |
| `group-explanation-en.webp`, `group-explanation-ru.webp` | Review priority and the model-composed explanation (example) |
| `candidates-en.webp`, `candidates-ru.webp` | Candidates for review (weak signals) |
| `contracts-en.webp`, `contracts-ru.webp` | Contract list; a main contract with two amendments is expanded |
| `company-en.webp`, `company-ru.webp` | Company profile |
| `person-en.webp`, `person-ru.webp` | Person profile |
| `register-en.webp`, `register-ru.webp` | Sign-up form |
| `login-ru.webp` | Sign-in form |
| `api-docs-en.webp` | API reference (English only) |
| `mobile-overview-en.webp` | Overview on a phone |
| `mobile-group-en.webp`, `mobile-group-kk.webp` | Group graph on a phone (390 px) after Fit |
| `mobile-graph-ru.webp` | Graph of the shared-contact group on a phone (430 px), Russian |
| `mobile-company-ru.webp` | Company profile on a phone |
| `../demo/iz2-demo.mp4` | 60-second walkthrough: overview, groups, group, graph, explanation, company, person |
| `../demo/iz2-graph.gif` | 11-second excerpt of the graph from the same recording (10 fps) |

## How they were made

- Screenshots were taken with headless Chromium and saved as WebP, quality 86.
- The video is a Chrome DevTools screencast of a scripted walkthrough. It was
  encoded with ffmpeg as H.264 at 30 fps, sped up 1.08×. The GIF is cut from
  the same video.
- Nothing on screen was edited, and no scores, counts or labels were changed
  for presentation.
- The date fields of the contract filters follow the browser locale, so the
  capture was scrolled past them.
- On 11 December 2026 the lab's contract methods and subject types were updated
  to the Russian source text that `scripts/lab_seed.py` now writes. This replaced
  the English values of the 9 December seed, and the captures show it.

To update them:

1. Start the lab and sign in with a lab-only account.
2. Wait for fonts, data and heading animations to finish.
3. Move the pointer away from interactive elements.
4. Check each saved image.

Never capture the working database.

Earlier screenshots (7 December 2026) remain in [../assets](../assets/README.md)
for the archived README.
