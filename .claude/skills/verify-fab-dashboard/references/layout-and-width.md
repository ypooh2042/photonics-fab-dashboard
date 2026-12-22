# Measuring layout, width and repetition

Read this when the question is how wide, how tall, how many, how far apart, or whether something is cut off.

- [`audit`: counts for a design review](#audit-counts-for-a-design-review)
- [`rows`: what one record costs](#rows-what-one-record-costs)
- [`fields`: is a box sized to its value](#fields-is-a-box-sized-to-its-value)
- [`frame`: ink, bands and control positions](#frame-ink-bands-and-control-positions)
- [Scopes and dialogs](#scopes-and-dialogs)
- [A pane that scrolls inside itself](#a-pane-that-scrolls-inside-itself)

## `audit`: counts for a design review

`drive audit` reports the counts `features/design-review.md` asks for, so nobody reads them off an image again. It gives the document's height and width against the viewport's, the height per record for a selector you name, every visible control whose resolved colour carries `--color-status-danger` with the class and whether the danger is in the fill, the **border** or the text, the distinct button geometries sharing the first viewport, and any sentence the page says more than once. The danger hue is read from the token in the running page rather than written in, because it remaps in dark mode. Geometry excludes colour on purpose: two tones of one prominence are one shape, and the question is how many shapes a screen has, not how many colours.

**That middle word was `outline` until 2026-12-14 and the field held
`border-top-color`.** Reading `border` there is right -- every ring on this
surface is drawn with `border` -- but the name said a property this harness could
not read at all, and an older note reading `danger 4개를 전부 outline+text로 셈`
is about the border. `drive colors` is where CSS `outline` is read.

**`repeatedNotices` reads a sentence whatever class carries it, and it used to read `.notice` alone.** That made it blind to the one page it was most needed on: the admin catalog's repeated empty state is a `<p class="meta">`, and measured on the seeded instance it stands there six times while this field returned `[]`. A blindness in the ruler is the worse half of that defect, because the page at least shows a reader the repetition. It now tallies the leaf text of every visible `.notice`, `.meta`, `.empty`, `.step-sum` and `[role="status"]`, and **carries the class list of each group out beside the count**, because a per-record fact line repeats once per record by design: on that page the two groups come back as `p.meta` × 6 and `p.record-facts.meta` × 2, and the class is what tells them apart. Read the class, not the count alone.

## `rows`: what one record costs

`drive rows` answers the one thing `audit` cannot, which is what a single record
costs and how far the control on it sits from the name it acts on. It gives the
record's own height, separated from the page's chrome, and the horizontal gap
from the last glyph of the record's name to the left edge of its
`.record-actions`, reported only when the two share a line. The gap is measured
over a `Range` across the name's contents rather than over its element, because
the element is a block filling its grid column and its own box ends where the
column does: measured that way a row with 363px of white between the name and
the button reports a 12px gap.

It takes the press-first run last as well, for the reason `buttons` does: the
slot picker's rows live inside a `showModal()` dialog, so the one verb that
says what a record costs reported `count: 0` on them and a row's width cost
could not be measured at all.

## `fields`: is a box sized to its value

`drive fields` answers the one the other three leave out, which is whether a box
is sized to what goes in it. For every visible input, select and textarea in a
scope it gives the box width, the width of the widest realistic value measured
in that box's own font, and the slack between them. The value comes from the
caller's samples JSON, keyed by the control's `name`, because only somebody who
knows the domain can say what the widest realistic value is. It subtracts the chrome and
the native widget from the box before comparing, 24px for a number spinner or a
date picker and 21px for a select's arrow, both measured: counting the arrow as
nothing reported 20px of slack on a requirement-set box whose longest option was
visibly cut off in the screenshot taken the same minute. A textarea reports
`linesAtWidest` rather than a slack, because it wraps and a width under the
value's is not a defect there.

**A SELECT WITH NO SAMPLE HAS NO SLACK, AND READING ONE WAS READING AN
ARTIFACT.** The box grows to its widest option, so `roomPx - valuePx` is
structurally nothing. Measured over the three catalog boxes on chip 1's e-beam
pane: 0, 0 and -1, which set the page's `slackPx.min` to -1 and put
`전자빔 리소그래피 레시피: -1` in `clipped` for a box that is exactly its own
longest choice. A unit read 10px of that noise as a width budget and left D243
standing on it. So `slackPx`, `timesValue`, `clipped` and the page's min, median
and max now skip an option-sized select, and the arithmetic is kept under
`optionFitPx` per field and `optionSizedSelects` per page: on that same pane the
three come back as `112px box, widest option 66px, fit -1` and two at `fit 0`,
while `slackPx` drops from `{min: -1, median: 0, max: 23}` to `{min: 23, median:
23, max: 23}` and `clipped` empties. **A figure near zero there is the box doing
its job and a figure tens of pixels negative is an author-set width cutting a
choice off**, which is the one real defect this arithmetic can find. To get a
true slack for a select, pass it a `samples` entry: then the value is the
domain's rather than the box's own contents.

Its last argument is a comma-separated run of buttons to press first, which is
how a flow editor step other than the one a fresh load selects gets measured.
`shot` takes the same argument last, for the same reason: without it the only
state any theme or width could be shot in was whatever a fresh load picks.

## `frame`: ink, bands and control positions

`drive frame` answers the two questions about a whole page that neither of the
others can. The first is how much of the window the content actually inks,
measured over a `Range` across every text node plus every control rather than
over the container, because a 980px column holding 212px of ink reports 980 by
any measurement of the box. The second is where a list's controls sit, grouped
by the list each one is in: a sawtooth is invisible per row and unmissable per
page, and a page of eight lists has eight right answers rather than one. It
also names the bands above the first piece of content, sized against each
band's own container so a 340px rail header counts. Its `scope` argument narrows
everything to one region, which is how the flow editor's detail pane is read
apart from the full-bleed header above it.

Its last argument is a comma-separated run of controls to press first, the same
one `shot`, `fields`, `motion`, `colors`, `audit` and `surfaces` take and the
one this verb went without. A region that only exists after a press could not be
measured at all: the flow editor's detail pane is whatever step a fresh load
picks, and the step with the most boxes on it was out of reach. Measured on a
five-step chip at 1440, the same three panes `drive fields` reports 2, 5 and 3
controls for: without the argument every run reported the first pane's 754px of
ink, and with it the dicing pane reports 480px and a 33% share.

**`drive frame`'s band count is guarded by tag, so wrapping a heading in a div makes the page's own title a band.** `drive.mjs`'s `PROSE` set drops `H1` through `P` from the band count, and its comment says why: counting them "made a page's own title a band". A `div` holding that `h1` is not in the set, so it passes the filter whole, and the title it wraps is back in the count by the one route the guard cannot see. Measured on `/chips` at 1440: `bandCount` went 1 to 2 across unit 57, where the second band is `div.list-head`, 1392 by 50, holding the page title and one 20px button. Nothing about the page got worse; it lost a bordered strip in the same change. **Read the band list, never the count alone**, and if the count moved, check whether a heading changed element rather than whether a strip appeared. The strip that actually left was never counted either: `firstContent` is the first record in document order, which was that strip, so it set `contentTop` instead of being measured against it. Its selector lists `.record` first and keeps `.record-row` and `.record-card` behind it, so the figure is the same element across the rename that retired those two names.

## Scopes and dialogs

**`drive fields` and `drive frame` are NOT blind to a `showModal()` dialog, and a
`count: 0` on one means the dialog is shut.** A unit reported the opposite and
its cause was wrong. Measured on a bare page: a modal dialog's own controls
report `offsetParent === "DIALOG"`, non-null, and pass `fields`' visibility
filter, all three of them. Measured in the app: a `.slot-pick-dialog` React has
not opened renders no `input`, `select` or `textarea` at all, so a scope on it
answers `count: 0` honestly. Open the dialog first and check `pressed` in the
output, which lists the labels the verb actually pressed; a label that matched
nothing is already in `problems`.

**A scope that matches nothing used to be measured as the whole page, in
silence.** Both verbs fell through to `main` and `fields` then reported
`scope: <the scope that missed>`, so the figures were the page's and the report
carried the scope's name. Fixed: the region is resolved in one place, the report
carries `usedScope` beside the `scope` that was asked for, a `missedScope` names
the selector that found nothing, and the miss is a failing `problems` entry, so
the verb exits 1. Measured both directions on `/chips/1`: a bogus scope
gives `missedScope` and exit 1, a real one gives `missedScope: null` and exit 0.

## A pane that scrolls inside itself

**`.flow-detail` SCROLLS INSIDE ITSELF, SO `shot`'s VERTICAL VERDICT PASSES ON A
PAGE WITH CONTENT BELOW THE FOLD.** That verdict compares the document's
`scrollHeight` against the body's, which is right for a page that scrolls and
blind to a pane that does. Measured on `/chips/6` at 1440 by 900: the
document gives `scrollHeight 900, clientHeight 900, bodyScrollHeight 900`, a
clean pass, while `div.flow-detail` holds 926 px of content in a 791 px box.
`fullPage` cannot grow past a document that does not scroll, so 135 px of the
step's pane is in no artifact. Scroll the pane, or measure it with `drive frame`
scoped to `.flow-detail`.
