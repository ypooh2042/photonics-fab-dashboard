# Reading colour, surface and outline

Read this when the question is what colour, contrast, border, outline or theme the browser actually painted.

- [`colors`: which declaration won](#colors-which-declaration-won)
- [`outline` and focus rings](#outline-and-focus-rings)
- [`surfaces`: what the eye gets](#surfaces-what-the-eye-gets)
- [Opacity and what `surfaces` cannot see](#opacity-and-what-surfaces-cannot-see)
- [The three theme states](#the-three-theme-states)

## `colors`: which declaration won

`drive colors` reports the text colour, the background colour, the resolved type and the `box-shadow` the browser resolved for each named selector, so a notice that only exists after a refusal or inside a dialog can be read, and so can the one shadow the design doc allows. Its click argument is a comma-separated run of buttons. By default it fills the fields just before the last one, which is the order a person works in for a form behind a 추가: open, type, submit. **`@fill` is a reserved label that says where the typing goes instead**, for an edit whose save comes after something else has closed: `pen,도포 단계 1 · 단계 수정,@fill,닫기,저장` types inside the stage dialog, closes it, then saves. Without the sentinel the split is second-to-last exactly as before, so every older recipe still means what it did. The report's `filledBefore` names the press the typing landed in front of, and `clicked` lists what was actually pressed, so the sentinel never appears there. A stylesheet diff cannot settle a cascade question, because it says what was declared rather than which declaration won. The `font` it reports is there for one measured bug: a class naming a token pair that has no rule of its own passes `tsc` and `eslint` and renders at the inherited size, and three classes on the beta surface shipped that way.

**Its `backgroundColor` is the element's own and is not what paints behind the text, and that is the trap behind D256.** It does not walk ancestors, so a line that sets no background of its own comes back transparent: measured on `/chips`, `.spine-peek` reports `rgba(0, 0, 0, 0)`, which is nowhere on screen. **Do not hand-combine it with `drive surfaces` to get a contrast ratio. `surfaces` already answers the whole question in one call**, because it walks the stack and reports the ink beside it: the same selector gives `ink: #1d1d1f`, `fill: #f5f5f7` and `inkRatio: 15.46`. Use `colors` for which declaration won and `surfaces` for what the eye gets.

## `outline` and focus rings

**`drive colors` is also the one verb that reads CSS `outline`, and until
2026-12-14 nothing here read it at all.** Its per-selector `outline` gives
`width`, `style`, `color` and `offset` as the browser resolved them. This verb
rather than `surfaces`, because an outline is a question about which declaration
won: `surfaces` answers what the eye gets against the backdrop, and a ring is
drawn OUTSIDE the element's own box, over whatever neighbour is there, which is
the one thing `surfaces` says it cannot see.

**THE NUMBER IS NOT ALWAYS CSS PIXELS AND THE REPORT SAYS WHICH IT IS.**
Chromium resolves `outline-width` and `outline-offset` for an SVG element in
that element's own user units. Measured on a bare page on 2026-12-14: a `<g>`
inside `viewBox="0 0 44 44"` laid out at 600 CSS px reports
`outlineWidth: "2px"` and paints a **27.3 CSS px** ring held **27 px** off the
shape, while a `<div>` on the same page with the same declaration reports and
paints 2. So the report carries `userUnitPx`, which is null on an HTML element
and 13.64 on that `<g>`, and `paintedPx` beside it. `getBoundingClientRect` does
not grow by the ring either, which is why no other verb here ever stumbled over
one.

**`@focus ` IS A RESERVED PREFIX ON A SELECTOR**, spelled like this verb's own
`@fill`. A focus ring is the state most worth reading and the one a resting
cascade never holds. The focus is programmatic and `focusVisible` is reported
beside the figures, because Chromium only treats a scripted focus as a keyboard
arrival once the document has seen a key; when that flag comes back false, drive
a real Tab with `drive press`.

**CSS `outline` ON AN SVG ELEMENT IS IN THAT ELEMENT'S OWN USER UNITS, AND NO
VERB HERE COULD SEE ONE UNTIL 2026-12-14.** The owner met a near-black band
about 27 CSS px wide around a selected pattern -- `패턴 선택했을 때 모양이 주변에
엄청 큰 검정 테두리 처럼 되는데` -- and every verb in this skill returned
`problems: []` on that page, because `drive audit`'s census called
`border-top-color` `outline` and nothing read the real property at all. The
reading is `drive colors`' own `outline`; the section above says what the
fields mean. Reproduced through the fixed verb against the rule as it stood
before `02cd322`, on `/loadings` at 1440: `.loading-mark` focused reports
`2px solid`, `outline-offset: 2px`, `userUnitPx: 13.67`, `paintedPx {width:
27.3, offset: 27.3}`, where `button.button-secondary-pill` focused on the same
page reports the same declaration as `userUnitPx: null, paintedPx {width: 2}`.
The outermost `<svg>` is in CSS pixels like any block, so `.loading-canvas`
reports `userUnitPx: null` too.

## `surfaces`: what the eye gets

`drive surfaces` answers the question a theme is made of, which is whether one
surface still stands off the one behind it. For each named selector it gives the
painted fill, the painted backdrop, each border that draws, and the text, every
one of them in CIE L*, with the separation between fill and backdrop as a signed
`deltaL`.

Three parts of that are load-bearing. **Painted**, because a fill that is
transparent or part-transparent shows the stack under it and that stack is what
the eye compares against: the frosted strip the bar replaced was a `color-mix`
at 80% and reading its declaration alone reported a colour that was nowhere on
screen, and the tiles' own tints still are. **L***, because
sRGB distance is not what an eye returns. The quiet capsule sits 5 sRGB units
off the canvas in light and 32 off it in dark, which sounds like a remap working
hard; in L* it is 1.7 and 14.4, and only the second pair says that one of them
is a button you cannot miss. **Signed**, because which way a surface steps is
half of what a theme decides, and a card lighter than its ground in light and
darker in dark is an inversion no unsigned figure can see.

Use it per pair rather than per page. A theme is right when each pair's
magnitude survives the remap, not when the hexes look plausible in a diff: on
this surface the rail, the selected step row, the notice and the utility card
all mirror within 0.4 of L*, and the two that did not were the only two that
looked wrong.

**A fill figure does not settle a pair on its own.** `.button-secondary-pill` is
`background: transparent`, so it measures 0.0 off the canvas while the quiet
capsule beside it measures 2.3, and the pill still outranks it: the ranking is
in its 1px Action Blue border at 58.8. Read `borders` beside `deltaL`, and when
the two disagree the border is usually the one the eye is answering.

`deltaL` is computed before rounding, but `fillL` and `backdropL` are printed
rounded, so subtracting two of those yourself re-creates the error the verb
avoids: the dark bar and the frosted strip print 14.8 and 5.5, whose difference
is 9.3, and the pair is 9.2 apart. Compare the element you care about against
its own backdrop and read `deltaL`, or accept a tenth of slack when you compare
two printed figures.

## Opacity and what `surfaces` cannot see

Two things it reports that are easy to skip. `matches` is how many elements the
selector hit, because it measures the first one and a class like
`.button-pearl-capsule` hits fifteen controls on the admin catalog. `opacity` is
the element's effective fade, multiplied down the tree, and it is folded into
the fill, the ink and every border. This stylesheet spends 0.45 on a disabled
capsule and 0.55 on the layout shelf's arrows and on a slot row with nothing
left to give.

**Folding it in is an order and not a multiplication, and getting the order
wrong cost two figures in opposite directions.** `opacity` makes an element and
its subtree one group: the group is drawn into a buffer where the element's own
background sits under its ink, and only then is the whole buffer faded onto what
lies outside. So a glyph is faded once, against the surface *outside* the fade,
not faded and then laid over a plate that carries the same fade again. Measured
on the shelf's arrow at 0.55 in light: the chevron read 2.25:1 against its own
plate where the rendered pixel at this verb's own device pixel ratio is 3.84:1,
and the 1px border read `#8a8a8e`, the colour the stylesheet declares, where the
pixel is `#bfbfc1`. A border never had the fade applied at all, because an
opaque colour composited over anything is itself. Both now read what the pixels
read.

**A figure for an element with no `opacity` anywhere above it does not move
under that fix**, which is what makes the rest of this skill's recorded numbers
still comparable. Measured across `.flow-card`, `.flow-split`, `.step-row` and
`.button-secondary-pill` in both themes, every fill, `deltaL`, ink and border is
identical on both sides of the change.

**What it still cannot see is a ground that is not an ancestor.** Every figure
here is walked up the tree, so `backdrop`, `deltaL`, `ratio` and `inkRatio`
describe the stack the element sits *inside*. An element that floats over a
neighbour is measured against the wrong thing, and `position` is printed beside
the figures to say when to suspect it. The shelf's arrow is the case: it is
`absolute` over the card beside it, so in dark this verb reports the canvas at
`#0a0a0a` and `deltaL: 0` while the pixels under it are the preview's white, and
its `inkRatio` of 6.26 is the ink over a ground that is nowhere on screen
against the 4.42 the pixels give. A hit test does not fix this and was tried:
measured on that page, `elementsFromPoint` in the middle of a card inside the
shelf's `overflow-x: hidden` scroller returns the scroller and not the card, so
the flag it would set has a false negative on the one shape it exists for.
`fixtures/shelf-arrow-ink.mjs` answers by pixel and is the instrument for this.

One more thing the ink figure is not. It is the stroke at full coverage, because
a declared colour is what the cascade holds, and a thin glyph is antialiased to
less than that. The gap closes with the device pixel ratio, and this verb opens
at 2, where measured the chevron's stroke does reach its declared white. A
reader at ratio 1 sees less: 3.08 rather than 3.84 on that arrow, which is the
figure the fixture gates on and the reason it defaults to ratio 1.

**`fixtures/shelf-arrow-ink.mjs` can now be read at this verb's own ratio, and
could not before.** It indexes a device-pixel grid by CSS-pixel coordinates, so
at any ratio but 1 it read somewhere else entirely: forced to 2, it reported an
ink-vs-plate of **1.00** in dark, which is a chevron the same colour as its
plate, and **37 failures** on a build that passes at ratio 1. That left no ratio
at which a pixel reading and a cascade reading were about the same rendering, and
the unit that fixed D135 wrote a second probe rather than use this one. A CSS
pixel is now read at the centre of the device block it covers, which at ratio 1
is that pixel itself: measured over five widths and both themes, the whole report
is byte-identical on both sides of the change, so every figure recorded here
still stands. `FAB_SHELF_DPR` moves it, default 1, and at 2 the same run gives
4.47 light and 5.25 dark with 0 failures. **Those two are this fixture's first
ratio-2 figures and are not the 3.84 and 4.42 above**, which came from a
hand-written probe on one width and one ground; do not read the pairs as
agreeing or disagreeing until somebody re-measures the older one.

## The three theme states

**The beta surface has three theme states and the `theme` argument reaches one of them.** `app/(beta)/layout.tsx` stamps `data-theme` on `.beta-root` from a `theme` cookie, and `design-system.css` picks between the two halves of every `light-dark()` token with `color-scheme`. No cookie means the page follows the reader's system, which is the state every `drive` verb's `theme` argument emulates through Playwright's `colorScheme`. **A reader who has pressed the control is a cookie, not a media query**, so drive that state by appending a line to a copy of the jar and passing the copy:

```
printf '127.0.0.1\tFALSE\t/\tFALSE\t1896283854\ttheme\tdark\n' >> "$FAB_VERIFY_DIR/jar-dark.txt"
```

The cookie wins over the argument, which is the control working. Prove both: a run that only ever sets `colorScheme` has not touched the control at all.
