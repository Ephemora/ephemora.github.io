# EPHEMØRA — Design Language (binding)

## The sentence
**Verify, not claim.** Every visual decision must either show the code, hold the
boundary, or preserve the record. If it does none of those, remove it.

## The Trio — one constitution, three voices
Exactly three type families are loaded (`src/app/layout.tsx`). Everything on the
site is set in one of their voices — no fourth family, no system-ui body text,
no additional display face. The `@theme` exposes only `--font-mono`; the other
two voices are named directly (`var(--font-caveat)`, `var(--font-newsreader)`).

| Voice | Family | Role | Where it speaks |
|---|---|---|---|
| The hand | **Caveat** 600 | display, wordmark, hand-drawn marks | h1/h2 headings, the wordmark (38 px, 32 px mobile), phase titles, hand notes (`whyNow`, `mapLabelName`, `inkInvite`) |
| The prose | **Newsreader** 400–600 | everything meant to be read | body copy (17 px home / 19 px product pages), leads, h3 and card-strong records, hero status lines, legal text |
| The instrument | **IBM Plex Mono** 400–600 | everything meant to be measured | kickers, labels, buttons, nav, inputs, stamps, readouts, the site footer |

Fallbacks follow the voice, not the browser: `cursive` behind the hand, `Georgia,
serif` behind the prose, `ui-monospace, monospace` behind the instrument.

**h3 is prose, not display.** Only h1/h2 (and hand notes) speak in Caveat; every
h3, card-strong and record headline below that level is Newsreader 500–600.
Caveat everywhere else would turn the whole page into handwriting.

## The metric scale — four tracking values, two floors
Tracking is not tuned per element; it is picked from the scale:

| Register | letter-spacing | Used by |
|---|---|---|
| Display (Caveat) | `0` | h1, h2, wordmark, footer wordmark |
| Prosa (Newsreader) | `0` | body, leads, h3, strong records |
| Mono sentence | `0.07em` | nav, buttons, links, inputs, captions, data values — lowercase mono that reads as text |
| Uppercase label | `0.16em` | kickers, tags, badges, legend, vertical rail — `text-transform: uppercase` |

No negative letter-spacing anywhere in the site CSS. Two size floors: labels sit
at **11 px minimum**, micro-meta (stamps, legal footnotes, code chips) may drop
to **10 px**. Nothing below that.

## Colour is evidence, not decoration
| Token | Meaning | Only used for |
|---|---|---|
| Wax `#ff796f` | the mark on dark paper | the Ø seal, product marks (`--page-mark`), focus rings in the diorama, the live accent set (Cell, Ember-lit states) |
| Ember `#e8543f` | the burning line / light edge | bright-sheet accents, pull highlights, the amber-lit fold edge family |
| Signal red `#c43c2d` | boundary / refusal / stop | the line the run cannot cross, a rejected claim, focus rings on paper sheets |
| Salvia `#97acc8` (Wada № 237) | structure | the How/Architecture rail, Enterprise's voice, slate step numbers |
| Sage `#5c7a52` / Glaucous `#b4cdc2` | confirmed / done | verified states, TRACE's record accent; soft green may carry text, the deep green only lines and large glyphs |
| Diorama navy `#04060a` + `#7dd3fc` | the instrument world | the 3D diorama only — documented exception; its data blue stays inside the instrument |
| Paper `#1a1915` / Carbon `#ede5d2` | the sheet / the ink | the dark paper world is the only theme — no light variant exists |

Cobalt/data blue `#2f6fe4` survives only where it marks a data source (download
counter edge, link underlines on the static download sheet). Never use red for a
decorative highlight, or a mark colour for a background wash. Colour carries
meaning; a decorative use spends trust.

## The seal — one Ø, one wax
One seal: the Ø, always wax `#ff796f` on dark paper. It is never recoloured per
product — the product accent speaks in text and lines, not in the seal. The
route-transition stage uses the instrument version: the Ø set in Plex Mono as a
stamp, not redrawn.

## The mark
One letterform: the Fraunces **Ø**, always in wax `#ff796f` on dark paper (ember
`#e8543f` on light) — the same glyph the brand pack draws, not a redrawn circle.
Everything else is ink: carbon on paper, paper on carbon.

`scripts/build-brand.py` is the source of truth. It draws paths out of the
Fraunces cut (wght 650, opsz 24, tracking −0.045 em) and writes
`public/brand/*.svg`, `public/brand/png/*` and `src/app/icon.svg`. There is no
`<text>` anywhere: an asset must never depend on a font the reader has installed.
Fraunces exists **only** inside these drawn SVGs — it is not served as a webfont,
and no CSS on the site references it. Regenerate with `npx next build`, then the
script; `scripts/export-brand-png.mjs` rebuilds the PNGs and the size proofs.

| Asset | Files | Minimum | Clear space |
|---|---|---|---|
| Wordmark | `ephemora-wordmark-on-{light,dark}.svg` | 80 px wide | ½ cap |
| Mark | `ephemora-mark-on-{light,dark}.svg` | 40 px | ¼ of the tile |
| Filled mark (app icon) | `ephemora-mark-filled-on-{light,dark}.svg` | 16 px | ¼ of the tile |
| Lockup, horizontal | `ephemora-lockup-horizontal-on-{light,dark}.svg` | 204 px wide | ½ cap |
| Lockup, stacked | `ephemora-lockup-stacked-on-{light,dark}.svg` | 152 px wide | ½ cap |

Nothing sits inside the clear space — no rule, no caption, no panel edge.

The minimums are measured, not chosen. Cap height is 0.1211 × wordmark width, so
80 px puts cap at 9.7 px and 66 px lets the serifs fill in. The glyph's slash is
0.0496 × cap and falls under one device pixel below a 40 px tile, which is why the
app-icon variant alone thickens it to 0.14 × ring. `scripts/measure-glyph.py`
reprints the numbers from the outline.

Never: recolour the Ø, stretch either axis, set the wordmark in a face other
than the drawn Fraunces outlines, or place any of it over the raw 3D scene
without a scrim.

The **live site wordmark** (header/footer) is the hand: Caveat 600, 38 px,
letter-spacing 0. That is a voice of the Trio, not a second brand — the drawn
SVG pack remains the canonical mark for icons, OG images and print.

## Rhythm — one container, four anchors
- **Container:** 1320 px on every page (home `.wrap`, product sheets, story and
  CTA bands). No 1280/1360 stragglers.
- **Breakpoint anchors:** 640 / 760 / 900 / 1200. Four is deliberate: 640 folds
  the phone, 760 is the tabletop band where plates stack, 900 opens the 12-column
  grid, 1200 caps the architecture rail at five columns. New breakpoints need a
  reason; nothing anchors between them.

## Card and arrow vocabulary
- **Plate:** a sheet on the desk — transparent background, 1 px rule border,
  pencil offset shadow (`--hp-shadow-plate`), light edge top-left. Lists that
  were once side-ruled (`marketItem`) use the same plate grammar: rule on top,
  padding below.
- **Node:** circles live only on the architecture rail (drawStroke diagrams) —
  never as decoration in text sections.
- **Arrows:** `↓` marks a same-page scroll anchor, `→` an internal page
  navigation, and `↗` an external service (including `mailto:`/`tel:`). `←`
  remains reserved for the back portal. Inline SVG is preferred for text-link
  arrows; a glyph must never contradict the link destination.

## Three motion tempi
1. **Paper moves heavy** — `ease-in-out`, 0.5–0.9 s. Sheets, panels, cards,
   route sheets, scroll reveals. Weight communicates material.
2. **Red moves fast and hard** — `snap`, 0.12–0.38 s. Boundary ticks, a
   rejected word, a stamp landing. Urgency only where a limit is enforced.
3. **Data moves in ticks** — discrete steps, no easing theatre. Gauges,
   counters, radar, numbered states. Precision over smoothness.

One orchestrated moment per view. Motion that answers an action is welcome;
ambient motion that merely exists is not. `prefers-reduced-motion` resolves the
final state without travel — including the phase-note fade (`phaseSwap`), which
TrustHomeScripts re-triggers via the hashed `styles.swap` class.

## CSS hygiene
The module stylesheets carry **one pass each** — no dead early layers, no
overridden base rules kept "for reference". Dead classes are removed the moment
their markup disappears. Every font decision names its voice: `var(--font-caveat)`,
`var(--font-newsreader)`, `var(--font-plex-mono)` or the `--font-mono` token —
`--font-sans`, `--font-display` and `--font-serif` deliberately do not exist as
tokens; a voice that is needed is named.

The static export does emit RSC payload files, but automatic Next `Link`
prefetches produced aborted requests on the GitHub Pages export. Internal
`Link` components therefore use `prefetch={false}`; click navigation and the
custom transition layer remain client-side. Canonical URLs use
`ephemora.github.io` exclusively through `src/lib/site.ts`.

## Copy
Active voice, plain nouns, sentence case. Name what a tool does and what it does
not do. No revolutionary / unbreakable / 100 % secure / trustless / unhackable.
A claim without a record stays a claim — label it as such.
