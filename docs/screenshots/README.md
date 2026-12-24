# Screenshots and demo

All captures and the recording are from 24 December 2026, after the redesign. They come
from the running workspace in headless Chromium on a throwaway SQLite database. It holds
no working records, personal data, source credentials or real company checks.

## Data shown

**All data on these images is fictional.** Companies such as ТОО «Демо Инжиниринг» and people
such as «Демо Персона 01» are invented and marked as examples. Contract numbers start with
`ДЕМО-`, emails use the reserved `example.invalid` domain, BINs are placeholders
(`0000008800xx`). City names are real, the region is «Демо область».

The set has 66 companies, 37 people and 332 contracts in 12 groups and one review candidate.
It has no saved KGD or register checks, so checks read "Not checked", and no model ran:
conclusions are the labelled template. The signed-in accounts exist only there.

## Files

| File | Screen |
| --- | --- |
| `overview-en.webp`, `overview-ru.webp`, `overview-kk.webp` | Overview |
| `groups-en.webp`, `groups-ru.webp` | Relationship groups with filters |
| `group-graph-en.webp`, `group-graph-ru.webp`, `group-graph-kk.webp` | Group page: the graph and the group summary |
| `group-explanation-en.webp`, `group-explanation-ru.webp` | The conclusion: reasons and what to check |
| `candidates-en.webp`, `candidates-ru.webp` | Candidates for review (weak signals) |
| `contracts-en.webp`, `contracts-ru.webp` | Contract list with a record in the side panel |
| `company-en.webp`, `company-ru.webp` | Company profile |
| `company-panel-en.webp`, `company-panel-ru.webp` | Company list with a record in the side panel |
| `landing-en.webp`, `landing-ru.webp` | Home page |
| `person-en.webp`, `person-ru.webp` | Person profile |
| `register-en.webp`, `register-ru.webp` | Sign-up form |
| `login-ru.webp` | Sign-in form |
| `api-docs-en.webp` | API reference (English only) |
| `mobile-overview-en.webp` | Overview on a phone |
| `mobile-group-en.webp`, `mobile-group-kk.webp` | Group graph on a phone (390 px) after Fit |
| `mobile-graph-ru.webp` | Graph of the shared-contact group on a phone (430 px), Russian |
| `mobile-company-ru.webp` | Company profile on a phone |
| `../demo/iz2-demo.mp4` | 57-second walkthrough in Russian: home page, overview, groups, group, companies, contracts |
| `../demo/iz2-graph.gif` | Excerpt of the graph from the same recording (12 fps) |

## How they were made

- Screenshots are WebP, quality 88: 1440 × 900 for desktop, 390 × 844 or 430 × 932 for phones.
- The video is a Chrome DevTools screencast of a scripted walkthrough, encoded with ffmpeg as
  H.264 at 30 fps and sped up 1.15×. The drawn pointer marks the scripted mouse.
- Nothing on screen was edited, and no scores, counts or labels were changed.

To update them:

1. Start the site on a fictional database, such as the lab (`scripts\lab.cmd`), and sign in
   with an account that exists only there.
2. Wait for fonts, data and heading animations to finish.
3. Move the pointer away from interactive elements.
4. Check each saved image.

Never capture the working database.
