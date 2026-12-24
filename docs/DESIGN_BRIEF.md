# IZ2 design brief

The interface was redesigned in December 2026. This brief describes the result and is the
reference for new pages. The earlier graphite and space design is in the Git history.

## Look

- Minimal and calm: one clear heading, numbers without boxes, few cards, plain words.
  The frame of the workspace follows the structure of shadcn-admin; the feel is Apple's.
- One font, Onest. Pills for buttons, 20-24 px corners for cards.
- Seven palettes, each with a light and a dark version, live in
  `frontend/src/styles/tokens.css`. Graphite and green is the default. Components use the
  `--c-*` tokens only and never a fixed colour.
- `--c-danger`, `--c-warning`, `--c-success` and `--c-kind-*` carry meaning (check results,
  kinds of links) and stay the same in every palette. They are not decoration.
- Lists share `styles/lists.css`: a search field, one line of filter pills with their names
  inside, then rows without inner boxes. A row holds only what helps to find it. A press
  anywhere in it opens the record beside the list (`RecordPanel`, `?open=<id>`), with arrows
  for the neighbours; the full page is one link away, and Ctrl-click still opens it.
- Graphs look the same everywhere: companies are squares, a shared person is a filled circle,
  shared contacts are rings; links bow gently; strong ones are solid, weak ones dotted. No glow around anything.
- Record, group and account pages show one part at a time behind tabs (`Segmented`,
  `PageParts`). Rare actions sit in a menu (`Popover`), not in a row of buttons.
- Sign-in pages stand alone without the menu. The footer is one line.
- The API reference takes its colours from `static/css/palettes.css`; change it together with
  `tokens.css`. It uses Onest too: a code font only for samples and editors.
- No badges around plain facts: a count is a number, a method or a state is a word.
- Deepo, the robot detective, appears where he helps: greeting, search, empty results, 404.

## Motion

Movement answers the visitor or explains something; it is never a loop for its own sake.
The approved set, to be reused before anything new is invented:

| What | How | Where to copy it from |
| --- | --- | --- |
| Theme change | The new theme grows as a circle from its button | `lib/transition.ts`, `reveal` |
| Palette and language change | Short cross-fade of the page | `lib/transition.ts`, `fade` |
| Main buttons | Rise by 2 px, one light sweep, the arrow slides | `controls.css`, `.ui-button` |
| Icons in links and cards | A small springy turn and growth | `shell.css`, `.side-link` |
| Choices | The highlight slides to the picked item | `Segmented`, `LanguageMenu` |
| Menus and dialogs | Open from their button with a light spring; items follow one by one | `controls.css`, `menu-open` |
| Explaining steps | Small scenes that play in turn, pause under the pointer and show progress | `pages/landing/Pipeline.tsx` |
| Graphs | Nodes breathe, can be dragged, and pulses run along strong links; neighbours light up | `components/livegraph` |
| Charts | Bars grow one after another; the others dim under the pointer | `pages/home/MonthBars.tsx` |
| Side panel | Slides in from the right, its blocks follow; the list moves over | `components/design/RecordPanel` |
| Long pages | Parts of a section come in one by one, ticks and icons pop, the contents highlight slides | `pages/about.css`, `about-in` |
| Deepo | Follows the pointer, tips his hat, points, jumps, sleeps after ten seconds | `components/deepo` |

Timing: 0.15-0.25 s for colour, 0.3-0.45 s for movement. Easing is
`cubic-bezier(0.22, 1, 0.36, 1)`; `cubic-bezier(0.3, 1.5, 0.5, 1)` where a spring is wanted.

Rules:

- Everything stops with the Animations switch and with `prefers-reduced-motion`
  (`useMotionPreferences`, `html[data-motion]`), and pauses off screen.
- Animate `transform` and `opacity`. Hover effects sit inside `@media (hover: hover)`.
- Turning shapes are drawn on a canvas at twice the size (see `Deepo.tsx`): Firefox on
  Windows leaves stairs on slowly turning SVG edges.
- Optimisation makes the same look cheaper. Visible elements are not removed for metrics.

## Data and words

- Few words on the screen. A page says what it shows once; how to read it goes into an
  info button or a closed block, and the same caution is not repeated in every card.
- The same facts are always present as text: a graph or a chart is never the only source.
- A missing check is shown as missing, never as a zero or as "clean".
- A link is a reason to check, not proof of a violation. The priority is not a probability.
- New strings need Russian and Kazakh entries (`frontend/src/i18n/`, terms in
  [the glossary](I18N_KK_GLOSSARY.md)). Examples on public pages use invented data only.
- Phones keep 44 px touch targets and no horizontal scrolling.
