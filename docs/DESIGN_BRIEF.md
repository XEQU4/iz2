# IZ2 design brief: Overview redesign

This brief directs the redesign of the React workspace home page (`frontend/src/pages/Home.tsx`,
route `/app/`). AGENTS.md still wins on any conflict.

**Polish of 6 December 2026 (current).** This note replaces the effects, headings and sky
described in the notes below; where they disagree, this note wins.

- Headings are plain text on one scale: page title 28px (`.page-title`), section title 20px
  (`.section-title`), body 14px, captions 12px. No kicker or numbered labels above blocks, no
  accent word, no per-letter animation (TechHeading, GlitchText and CountUp were removed).
- Spacing and radii use the tokens in `base.css`: `--space-1..7` (4-48px), `--text-xs..2xl`,
  `--radius-sm` (6px) and `--radius` for panels.
- The sky is a static, seeded star field with a faint twinkle while active. The moon,
  constellations, meteors, grain, parallax, AuroraAtmosphere, BorderBeam, HeroNetwork and the
  navigation focus frame were removed. The WebGL particles mount only after idle, with motion
  on and on capable devices.
- Glow stays on clickable cards and search only. Panels, forms and tools are plain surfaces.
- The "does not establish wrongdoing" disclaimer appears once per context (page header or
  score explanation), not on every block.
- Graph: nodes are sorted by ID and the force layout uses a fixed random seed, so a saved
  version opens with the same layout every time; the intro is a short fade in place. Lines are
  calm (no glow, glints, breathing halos or orbiting rings). The legend is one strip under the
  title; the canvas does not repeat the group summary counts.
- No framer-motion in the bundle; the remaining transitions are CSS on transform and opacity.

**Decision of 4 December 2026 (superseded where the note above differs).** After review, the ink-blue tint and the reduced effects
budget below were rejected. The Overview keeps the section structure `01`-`05`, but uses the
workspace's graphite palette over the shared page background, glass cards, and the existing
effects: AuroraAtmosphere, BorderBeam and the HeroNetwork illustration in the hero (a slowly
turning sphere of network nodes linked to aligned Companies / People / Contracts cards, with
pulses along the links; it replaced EvidenceSculpture), TechHeading letter hover on every
heading, the pointer spotlight on cards and border glow on group cards. Section labels
(`01 OVERVIEW`) sit above their content, which uses the full width. The shared sky has three
star depth layers, a graphite nebula, grain, a vignette, pointer and scroll parallax, and a
textured moon that scrolls away. Where the sections below disagree with this note, this note
wins.

**Colour rule (4 December 2026, third pass).** The interface is monochrome (graphite, black,
white) with one muted cool blue accent, `--accent-blue` (`#8aabd6`) in `base.css`, plus
`--accent-blue-soft` for fills. The accent is used only for:

- active states (current navigation item, current breadcrumb icon, motion switch when on);
- links on hover;
- keyboard focus outlines;
- the active "How it works" step and its scroll progress line;
- one accent word or phrase in a heading (the TechHeading `accent` prop).

Status colours (success, warning, danger) appear only in data: graph nodes, check results and
connection status. They are not used for decoration.

**Motion and sky (third pass).**

- Stars:
  - Most stars are crisp 1-2px points without blur.
  - A few bright stars have a small glow and a slow twinkle.
  - About 20% of the mid-tier stars twinkle faintly.
  - A meteor crosses roughly every 18-32 seconds.
  - The star canvas sits behind the moon.
- Moon:
  - It is shown whole, below the top bar (the hero leaves room for it).
  - It is lit from the upper left, with diffuse-lit relief, craters, maria and a soft terminator.
  - It drifts slowly (90s loop) and moves away with scroll.
- Hero sphere: it turns slowly (one turn per 80s). The near-neighbour lines fade with depth.
  Pulses run along the links to the Companies / People / Contracts cards, which stay fixed.
- TechHeading letter hover: glyphs appear and fade in 110-120ms.
- Totals: CountUp starts when the card enters the viewport.
- How it works: a thin line on the left fills as the list scrolls through the viewport
  (spring-smoothed; it follows the scroll directly under reduced motion).
- Group cards: a small hub-and-spokes mini-graph, sized by the company count, comes alive
  on hover. It brightens, turns slightly, and its links carry a flowing dash.

**Top bar (third pass).**

- Every control on the right is 40px high with a 10px radius, the same border and the same
  8px gap: search, languages, API status, icon buttons, Sign in and Sign up.
- Phones keep 44px touch targets.
- Breadcrumbs show the section root, a chevron separator, and the current page as a pill with
  its section icon. They are vertically centred with the controls.

All of the above stops under `prefers-reduced-motion` and the workspace motion switch.

## Goal

Make the Overview page feel atmospheric and alive, like a cinematic editorial landing page,
instead of a dry stack of equal grey cards. Mood comes from colour, light, scale and depth;
clarity of the data still comes first.

## Keep (from AGENTS.md)

- Cool graphite / black / white with one muted blue accent (see the colour rule above);
  semantic graph and status colours only in data.
- EN/RU interface: every new UI string needs a Russian entry in `frontend/src/i18n/`.
- `prefers-reduced-motion` support for every animation.
- Global CSS import order in `main.tsx`, Vite entry/chunk hashes.
- No dependency changes. Use the installed icons (`lucide-react`, see Icon set) and the
  fonts already installed (Onest, Space Grotesk, IBM Plex Mono). Check that every heading font
  renders Cyrillic; if one does not, use Onest for RU headings. Onest replaced Manrope on
  5 December 2026 because Manrope lacks Kazakh Ә Ғ Қ Ң Ұ; any new text font must cover the
  full Kazakh Cyrillic (Ә Ғ Қ Ң Ө Ұ Ү Һ І), since saved names use it.
- Existing honesty wording, e.g. "Connections guide review. They do not establish wrongdoing."
  Do not rewrite evidence/disclaimer text for style.

## Take from the Transform9 reference (structure only)

- Hairline dividers inside lists and steps (the cards themselves stay rounded glass surfaces).
- A mono label row above each section ("Overview", "How it works") with section numbers
  `01`, `02`, `03`.
- Large headings (TechHeading, with one muted blue accent word).
- A "How it works" block as a stacked list of large words: the active step bright, the rest
  dimmed, separated by hairlines. For IZ2: Sources → Saved evidence → Relationship groups → Review.
- Strict vertical rhythm: one spacing scale on an 8px grid, consistent section padding.

## Do not take

- Neon green, flat saturated blue gradient fills, pixel aesthetics, video.
- Stock photography. The atmosphere comes from light, colour and the network visual.
- Client logos, testimonials, people photos, outcome percentages ("80% faster"). IZ2 shows only
  numbers returned by the API.
- Wording that claims detection of fraud or collusion, or a trained AI score.

## Mood: atmospheric, not dry

The current page feels dry: UI-sized type everywhere, neutral grey boxes of equal weight, flat
lighting, no depth. The target mood is cinematic and atmospheric (dark editorial landing pages,
moody presentation decks). Achieve it with these levers, in priority order:

1. Graphite colour world (superseded the earlier ink-blue tint): the page is transparent over
   the shared background; surfaces use the `base.css` graphite tokens; white is the action colour.
2. Light: the hero's aurora light and grid, and the spotlight that follows the pointer.
3. Display typography. The hero headline is huge (clamp around 56-112px), tight line-height and
   tracking, mixing weights (light + bold) and one accent word. Section headings are large too.
   Body text stays calm and small: the contrast in scale is what creates drama.
4. Depth and overlap. The hero visual (the relationship network / EvidenceSculpture) is large,
   bleeds off the panel edge and overlaps the headline area; foreground, mid and background
   layers have different blur/opacity. Sections fade into each other with gradients instead of
   hard-edged boxes.
5. Smooth motion. Staggered fade-and-rise reveals on scroll (ease-out, 400-700ms), gentle spring
   on hover (translate 2-4px, glow brightens), slow ambient drift in the hero (20s+ loops). All of
   it disabled under prefers-reduced-motion.

## Effects

Keep AuroraAtmosphere, the hero grid, BorderBeam and HeroNetwork in the hero; TechHeading
on the hero and section headings; glow on the cards the surface glow rule below allows. Each
one already stops under reduced motion or the workspace motion switch.

## Surface glow rule (5 December 2026)

Glow means "this whole surface is clickable, or this is where you search". It is one
component, `BorderGlow` / `BorderGlowLink` (cursor spotlight plus border glow, the same
parameters everywhere), and it is never applied to content you only read.

- **Glow:** the search and filter block of a directory (`DirectoryPage` tools); Overview
  total cards (links); relationship group cards (links); directory cards in the "Cards"
  view; any new card that is one link or one action as a whole, or a new search block.
- **No glow:** tables (Companies, People, Contracts lists), Saved evidence, analysis,
  explanation and summary panels on the group page, and any other panel that holds text,
  numbers or several separate controls.
- **Explicit exceptions (Overview, 5 December 2026):** the "How it works" card and the two
  lower cards, "Evidence coverage" and "Latest contract dates", keep the glow although they
  are not single links: they are short, fixed-size showcase cards of the landing page, not
  long working lists. Do not extend these exceptions to other pages without a decision.
- **API reference (`/api/v1/docs/`, revised 5 December 2026):** the resource search field
  and the clickable rows glow: endpoint rows and schema rows are cards that open on click,
  so they take the workspace card glow (cursor spotlight and lit border on hover). Section
  headings, the Account access note and the content of an opened operation or schema do
  not glow. All glow is off under reduced motion and when animations are paused.
- **Rows** (table rows, evidence rows) only light their background on hover or keyboard
  focus: `rgba(225, 229, 235, 0.035)`, 0.2s, no transition under reduced motion. No
  spotlight, no border glow, no lift.
- The hero keeps its own effects (BorderBeam, HeroNetwork); they are not `BorderGlow`.
- Glow and spotlight stop under `prefers-reduced-motion` and the workspace motion switch.

## Target Overview structure

1. `01` Hero: label row + headline "See the connections. Find the context." (light + bold lines),
   one-line description, primary CTA "Explore relationships", secondary "Find a company".
2. `02` Totals: the four counts as four glass cards with the spotlight.
3. `03` How it works: the stacked four-step list described above, one short sentence per step.
4. `04` Relationship groups: top three groups, same data as now, border-glow cards.
5. `05` Coverage and latest contracts: two columns on desktop, stacked on mobile.

## States and accessibility

- Status is never colour-only: always icon or text.
- Text contrast at least WCAG AA (4.5:1 body, 3:1 large text and UI boundaries).
- Loading, empty and error states stay as they are functionally.
- Check widths 1440, 1024, 768 and 375, in both EN and RU (Russian strings are longer).

## Done means

`npm test -- --maxWorkers=2`, `npm run build`, `npm run format:check` and
`node tests/frontend_regressions.cjs` pass, and Home tests are updated only where the markup
intentionally changed.

## Shared form controls and the Relationship groups page

The Relationship groups page (`/app/clusters`) follows the Overview's language. Its parts:

- A display heading with one accent word.
- Numbered sections: `01` Search and filters, `02` Group list.
- Graphite glass cards and the muted blue accent.

Two shared controls live in `frontend/src/components/forms/`. Use them on other pages instead of
native `<select>` elements and ad hoc search forms.

- `Dropdown`: a select-only combobox following the WAI-ARIA APG pattern.
  - Focus stays on the button, which carries `aria-activedescendant`.
  - Keys: arrows, Home/End, PageUp/PageDown, Enter/Space, Escape, Tab and type-ahead.
  - An outside press closes the menu.
  - The menu opens with a short fade and rise. Under reduced motion it opens without animation.
- `SearchField`: one bordered field with an icon, a borderless input, a clear button and a
  submit button. Focus shows once, as a blue ring around the whole field.

Group cards show the following:

- Each relationship type as a coloured label, using the graph filter colours.
- A mini-graph drawn from the group's saved graph:
  - It is read with a GET once the card scrolls into view.
  - If the graph cannot be read, a dashed summary is drawn from the directory instead.
- Companies as chips, and compact priority and KGD rows.

Hover adds a spotlight, the border glow, a 4px lift and a mini-graph whose links flow. Cards
rise in turn as they scroll into view. All of this stops under reduced motion and the workspace
motion switch.

## Directory system: Companies, People, Contracts and detail pages

- `components/design/DirectoryPage.tsx` is the shared directory template: a mono
  kicker, a display heading with one accent phrase and letter hover, an optional
  lede, then numbered sections (01 search and filters, 02 the list) and a footnote.
  `DirectoryResultsHead` gives the list title with a counted pill, a status line
  and one side note; `Clamp` keeps long names to two lines with the full text as
  the tooltip. Styles live in `styles/directory-system.css` (`dir-*`).
- Filters use the shared `Dropdown` and `SearchField`; contract dates keep native
  date inputs styled to match. "Reset filters" and removable company chips appear
  only when something is filtered.
- Rows: staggered reveal (`tr.dir-row` with `--row`, off under reduced motion),
  hover light with a blue left rule on wide tables, mono BIN and numbers.
- Badges appear only when they tell rows apart. Company role badges show only for
  a mixed result set; on People, "Unverified identity" is always a neutral badge
  and "Identifier verified" appears only when the list mixes both.
- Status colours: unchecked, unavailable or not found is neutral grey; a clean
  result is green; a retained older result is amber; red only for a finding
  (a register or KGD list entry, arrears above zero).
- Detail pages (company, person) use the same type, glass panels, pill breadcrumb
  and section nav; headings are clamped to two lines. Eyebrows are mono labels
  without numbers, because those pages mix labelled and unlabelled panels. The
  person head carries no identity badge: the identity state is the first
  section's heading. Related-group cards are titled by their companies, with the
  connection reason underneath only when it differs.

### Iteration 2: living lists

- Display headings carry exactly one accent word (Companies "contract", People
  "people", Contracts "trail", Relationship groups "connection"; the Russian accent
  is the matching word form) and use `text-wrap: balance` so no word hangs alone.
- The list explanation next to "02" lives in an ⓘ tip (`InfoTip`); hidden tips take
  no space. Relationship groups now render through `DirectoryPage` with
  pixel-identical output.
- `components/design/DirectoryKit.tsx`: `Monogram` (initials on a hue derived from
  the name), `MiniBar` (value against the page maximum), `SortHeader` (`aria-sort`,
  turning arrow), `ViewToggle` + `useViewMode` (remembered list or cards),
  `ExpandToggle` + `Reveal` (row preview), `DirectorySkeleton` (shimmer) and
  `useHeldData` (previous results fade while the next set loads).
- `lib/names.ts` separates a stated legal form (ТОО, ИП, ГУ, КГП…) into a tag and
  drops quotation marks; the source name stays in the tooltip. When the remainder
  is not a name on its own (lower-case start), the full name stays and no tag is
  drawn.
- Rows show saved data, not decoration: companies get contract total and counts
  with a bar, a linked group count and red flags only for real findings (register,
  KGD list, arrears above zero); people get company and, when different, role
  counts; contracts get parties with legal-form tags and amounts with a bar.
  Previews read existing GET endpoints only when opened.
- Below 900px sortable headers give way to the ordering menu, and empty metric
  cells are dropped instead of showing a lone dash.
- The company list API gained read-only `contracts`, `related_group_count` and
  `findings`, plus `contract_total` ordering; people gained
  `role_context.role_count`. No stored data or migrations changed.

### Iteration 3: even rows

- Row actions (preview, open) are the same 32px bordered square, always
  visible and centred in the row; the old text "Open" links are gone.
- Rows have one height on desktop: names and secondary lines are single-line
  with an ellipsis and the full saved text in the tooltip; on phones a name
  may take two lines.
- A column or badge appears only when it distinguishes rows on the page
  (Groups only as a positive chip, the company-count chip on People only when
  some person has several companies).
- Display names drop quotation marks (including `,,` typed for „); monograms
  use letters only. Saved names, search and API values are unchanged.
- Companies: one-line location, "область" shortened to "обл.".
- Contracts: heading is supplier → customer (the saved titles name the
  procurement method, which becomes a small tag with the full title as
  tooltip), number in small mono, compact quiet date, 5px amount bar filled
  left to right with no minimum.
- People: capitals shown in title case (saved spelling in the tooltip), with
  "Director/Founder · company" from the read-only `roles` list added to
  `role_context.companies`.
- Hover: soft light and a 3px shift of the row content; previews open and
  close with a height animation. Both stop under reduced motion.

### Iteration 4: cards sized by content

- A card is head (name up to two lines, then one meta line), an optional body
  with useful facts, and a foot where the quiet meta sits on the same line as
  the preview/open actions. No empty blocks: missing parts are not rendered.
- People: role under the name; the first company in full in the body, group
  chip and "+N more companies" when present; region in the foot. In the list,
  a "Region and groups" column fills the space right of the name.
- Companies: contract total with bar, role badge, group chip and findings in
  the body; location in the foot.
- Contracts: supplier, then → customer; amount with bar and the method tag in
  the body; compact date, number and record details in the foot.
- The People projection adds read-only `role_context.related_group_count`
  (same rule as `clusters/?person_id`) and `companies[].region`.

## About page and shared footer

- About uses the Overview system: a hero panel with aurora light, border beam
  and the letter-reveal display heading (one accent word), then numbered
  sections labelled "02  PURPOSE" with Overview-sized headings, spotlight
  cards and reveal-on-scroll; reduced motion turns these off.
- The hero label sits on the left, so the background moon never covers it.
- Copy is short and says once, in Purpose, that review priority is not a
  probability of wrongdoing and a relationship alone does not establish a
  violation. Project links are one aligned list (repository, two emails,
  Telegram).
- One compact footer on every page: brand with a one-line description,
  Workspace, Project (GitHub, API docs, component credits, AITU) and Contact
  columns, then one line with the year, status, a short note and the data
  sources in small mono.
- The logo artwork is chosen only in `components/BrandMark.tsx`; the sidebar
  and footer both use `BrandLink`.

## Cluster detail and About refinements

- Cluster detail: the graph legend and Network insights share one overlay
  column that hugs its content (legend shows names; details are tooltips), so
  neither card overlaps or clips. The bar under the graph is one glass footer
  with a blue hover glow and a pill Clear action. The title accents the part
  after the relationship type.
- Every select in the React workspace uses the shared `Dropdown`
  (`components/forms/Dropdown.tsx`); no native `<select>` remains.
- Review cards use the Overview glass. Statements are numbered at one size with
  thin mono evidence links; "What to check next" sits under a hairline. Metrics
  are tiles (worded values such as "Not assessable" render as text), and saved
  facts, coverage and companies are bordered accordions with the blue glow.
  Saved evidence rows use compact pill actions.
- About: cards use `BorderGlow`; step cards are whole links that lift like
  Overview cards. Icons come from `components/icons/LineIcons.tsx` (24px grid,
  1.5px strokes, node motif) instead of the generic icon set. The record-to-review
  flow lights its nodes in turn and keeps straight connectors in both languages.
  "How to read" is plain text on the page background. Data sources are listed
  in the footer only (six sources, matching the ingestion parsers).

## Icon set

- Interface icons come from Lucide (`lucide-react`, ISC); `@radix-ui/react-icons`
  was removed. `LucideProvider` in `main.tsx` sets one stroke (1.75) and the
  default size (16); larger icons use 20 or 24, and CSS icon sizes follow the
  same 16/20/24 scale.
- Icons stand bare: no tile, border or glow (since 5 December 2026, hero cards
  included). They use `--icon-muted` at rest, white for the active sidebar
  item and `--icon-hover` (accent blue) when their card, row or link is hovered
  or focused (`styles/icon-tiles.css`). Transitions stop under reduced motion
  and `data-motion="off"`.
- Semantic choices: overview `LayoutDashboard`, groups `Network`, companies
  `Building2`, people `Users` (single person `User`), contracts `FileSignature`,
  about `Info`, search `Search`, external links `ArrowUpRight`, sign in `LogIn`,
  sign up `UserPlus`, repository `FolderGit2`.
- Preview page: `artifacts/icons-<date>/` (local, not committed).
