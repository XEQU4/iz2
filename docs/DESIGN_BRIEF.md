# IZ2 design brief: Overview redesign

This brief directs the redesign of the React workspace home page (`frontend/src/pages/Home.tsx`,
route `/app/`). AGENTS.md still wins on any conflict.

**Decision of 4 December 2026.** After review, the ink-blue tint and the reduced effects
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

## Goal

Make the Overview page feel atmospheric and alive, like a cinematic editorial landing page,
instead of a dry stack of equal grey cards. Mood comes from colour, light, scale and depth;
clarity of the data still comes first.

## Keep (from AGENTS.md)

- Cool graphite / black / white with blue action accents; semantic graph and status colours.
- EN/RU interface: every new UI string needs a Russian entry in `frontend/src/i18n/`.
- `prefers-reduced-motion` support for every animation.
- Global CSS import order in `main.tsx`, Vite entry/chunk hashes.
- No dependency changes. Use the icons already installed (`@radix-ui/react-icons`) and the
  fonts already installed (Manrope, Space Grotesk, IBM Plex Mono). Check that every heading font
  renders Cyrillic; if one does not, use Manrope for RU headings.
- Existing honesty wording, e.g. "Connections guide review. They do not establish wrongdoing."
  Do not rewrite evidence/disclaimer text for style.

## Take from the Transform9 reference (structure only)

- Hairline dividers inside lists and steps (the cards themselves stay rounded glass surfaces).
- A mono label row above each section ("Overview", "How it works") with section numbers
  `01`, `02`, `03`.
- Large headings (TechHeading, no separate accent colour).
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
on the hero and section headings; the spotlight on totals, steps and coverage cards; border glow
on group cards. Each one already stops under reduced motion or the workspace motion switch.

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
