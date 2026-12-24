# Changelog

## 2.0.0 — 24 December 2026

The interface is new. Data, rules, scores, the database schema and existing API
addresses are the same; there are no migrations.

### Interface

- A new design: graphite with green by default, seven palettes, light and dark
  themes, larger type and fewer words on each screen. The space background is gone.
- Deepo, a robot detective, is the mascot, the logo and the tab icon.
- A public home page with a working example on invented data.
- Companies, people and contracts open in a panel beside their list. The address
  keeps the open record, and the full page is one press away.
- Living graphs: a map of groups on the Overview, previews on the group cards and
  curved links. Reduced motion is respected everywhere.
- The conclusion of a group lists its reasons, each with its strength, companies
  and what to check.
- The API reference, account pages, profile and About follow the same design.
- Phones: names stand under the nodes of a graph, lists have short rows, and
  filters fit the screen.

### API and operations

- `GET /api/v1/overview/contract-months/`: saved contracts by month.
- `scripts/preview.cmd` shows a branch and follows its new commits.
- `scripts/iz2.cmd` builds the frontend by itself when its files changed.
- A shared link shows a title and a cover picture.

### Security

- Django 6.0.11, sqlparse 0.6.1 and Vite 8.4.6.
- Protections checked again after the redesign; a sign-in link that broke the
  page is fixed.

## 1.1.1 — 11 December 2026

- The sidebar shows the release version from `frontend/package.json`;
  `pyproject.toml` mirrors it, and a test keeps the two in step.
- Kazakh glossary reviewed by a native speaker. Its terms are now used
  throughout the interface, the account emails and the labels of roles and
  procurement methods.
- Every Kazakh display heading accents its meaning word, as the Russian and
  English ones do. A test checks this for each page.
- Security patches: Django 6.0.8, certifi 2026.11.20, urllib3 2.8.0 and
  soupsieve 4.1.4.
- Docker images no longer include local research data, videos, drafts or
  caches: the image is 536 MB, down from 3.99 GB on the development laptop.
- README: a section on the interface in three languages, with Kazakh
  screenshots from the fictional lab.

## 1.1.0 — 10 December 2026

- Kazakh interface: EN/RU/KZ switch; dates and numbers in the Kazakh format,
  business dates still in Asia/Qyzylorda.
- Saved explanations are not translated into Kazakh: the KZ interface shows the
  Russian text with a «Түсіндірме орыс тілінде» note.
- Account email in Kazakh when KZ is chosen; without a choice, English and
  Russian as before.
- Score reasons, legal-form badges (ЖШС/ЖК in Kazakh) and procurement methods
  are translated in all three languages. Company names stay as stored.
- [Kazakh glossary](docs/I18N_KK_GLOSSARY.md) for review by a native speaker.

## 1.0.0 — 9 December 2026

Changes since `v0.1.0` (11 October 2026). This version is a thesis prototype for
reviewing supplier relationships. It does not detect collusion or establish legal
affiliation. Known limits are in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

### Design and brand

- New IZ² logo and favicons across the workspace, Django pages and documentation.
- One graphite design system for the whole workspace:
  - black and white with a single blue accent;
  - the Onest font and Lucide icons;
  - a star field and moon background, with reduced-motion support.
- Overview rebuilt as numbered sections: hero, directory totals, how it works,
  coverage and dates.
- Companies, People, Contracts and Relationship groups share the same
  directory layout, filters, cards and list/card views.
- Company and person profiles show the essentials first and keep details in
  tabs.
- Redesigned API reference in the workspace style.
- The phone layout is faster: one canvas for the star field, staggered
  animations, no forced layouts on load. The look stays the same.
- English/Russian switch throughout. Saved explanations show in the chosen
  language from parallel prepared texts. They are never machine-translated.

### Accounts: sign-in and registration

- Sign in with a username or an email address.
- Registration asks for a username, an email and one password, and signs you
  in at once.
- The email address is confirmed by link. Passwords are reset by mail.
- Mail is in the chosen language, or in both English and Russian. Links are
  built from `SITE_URL`.
- The profile page lists signed-in devices, with sign-out from all others.
- Saved graph layouts are stored per account, with ownership and revision
  checks.

### Security

- The admin now:
  - exists only at a private path;
  - answers only allowed addresses, and 404 everywhere else;
  - is reachable only through an SSH tunnel on servers.
- The local launcher opens the site to the network only on the recorded home
  Wi-Fi (gateway and router MAC).
- Saved records, API docs and readiness details need an account.
- Login and registration answers no longer reveal whether an account exists.
- Rate limits for sign-in, registration (per address and per network), email
  confirmation and password reset. They are atomic across processes in Redis.
- Forwarded client addresses are trusted only from the configured proxy.
- Cookies are explicitly HttpOnly and `SameSite=Lax`. Caddy adds
  `Permissions-Policy` and a minimal enforced Content Security Policy. A full
  policy runs in report-only mode.
- `djangorestframework` 3.18.2 fixes two unauthenticated denial-of-service
  advisories.
- Scheduled server backups with `deploy/backup.sh`.

### Data

- **Strict supplier groups.** Groups contain suppliers only. Two suppliers
  are linked by:
  - a shared verified director (or owner, when a source provides owners;
    the connected sources do not); or
  - at least two different shared contact types (address, phone, email).
- **Candidates for review.** A single shared contact is a weak signal. It is
  listed on its own page with no review priority and never forms a group.
- **Evidence strength.** Each company pair and group shows strong, medium or
  weak evidence and the reasons for it. Russian labels call it a signal
  (*признак*), not proof.
- **Amendments.** A main contract (`…/00`) and its amendments (`…/01`, `…/02`)
  form one contract family. It is counted once, at the amount after the latest
  amendment, and the full version history is shown. Main contracts known only
  through an amendment are now loaded too.
- **Subject lines.** Contract cards show the subject in Russian and Kazakh and
  each line item: KTRU code, quantity, unit price and amount.
- **KATO.** Region and settlement come from the official classifier code on the
  supplier card. Address text is used only as a marked fallback.
- **New checks:**
  - the goszakup register of unscrupulous participants (RNU);
  - KGD lists of unreliable taxpayers.

  An unavailable check is shown as not checked, never as clean.
- **Collection.**
  - Ambiguous registry records are retried.
  - Moves between goszakup hosts are followed.
  - The profile backlog drains without stopping discovery.
  - The status shows per-source result shares and drift warnings.
  - Background collection restarts after a reboot.
- A frozen model evaluation set and a blinded wording review for local
  explanation models.

### Relationship graph

- Rebuilt on D3 as a glowing ink-blue network. It stays responsive up to 500
  nodes, because layout is computed across animation frames.
- Canvas controls:
  - zoom and fit;
  - fullscreen;
  - PNG/SVG export;
  - label decluttering;
  - frozen positions and saved personal views.
- An optional supplier–customer contract layer.
- Small groups fit the canvas. Repeated evidence is grouped. Legend items no
  longer overlap in Firefox.
- Register-listed companies are marked from the saved analysis.

### Profiles

- **Company pages:**
  - contracts, people, groups and saved facts;
  - check statuses;
  - the registry card's update date.
- **Person pages:**
  - roles with observation windows (collection dates, not appointment dates),
    plus a role date only where a source gives one;
  - related suppliers and shared customers.
- A name alone never links two people or two companies.

### Operations and documentation

- A Windows launcher (`scripts\iz2.cmd`) for the site, background collection
  and phone access on the home network.
- An isolated lab with fictional data (`scripts\lab.cmd`).
- Data and source limitations: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).
- English and Russian READMEs with new screenshots and a demo video recorded
  on fictional data.
