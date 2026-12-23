# Fixtures: probes and scenes

Read this when no `drive` verb answers the question, when a screen needs data before it shows anything, or before writing a probe of your own. The scene each feature needs is named in its `../features/` file.

- [Writing a scene or a probe](#writing-a-scene-or-a-probe)
- [Fixtures that answer what no verb does](#fixtures-that-answer-what-no-verb-does)
- [Names, boxes, options and facts](#names-boxes-options-and-facts)
- [The pattern picker](#the-pattern-picker)
- [Pattern rows, Batches and chip marks](#pattern-rows-batches-and-chip-marks)
- [The region outline and the popup's fit](#the-region-outline-and-the-popups-fit)
- [Scenes that build one awkward case](#scenes-that-build-one-awkward-case)

## Writing a scene or a probe

**`api` exits 22 on a 4xx or 5xx, and it used to exit 0 on every status.** The body and the status still print, because a refusal's body is what says which field was wrong, but a scene under `set -e` now stops at the call that failed rather than carrying on. That silence cost a whole scene: `loading-seats-scene.sh` posted a dose the write schema had moved, took the 400, printed a table of empty dose cells, and left every booking through its window failing on `dose_missing` with nothing having reported anything. Measured on the real route, the bare key answers `{"error":{"code":"invalid_input","stepType":"ebeam_litho","issues":1}}` and 400, where the nested `exposures` form lands and the row reads back `{"exposures":[{"doseUcCm2":240}],"beamCurrentNa":2}`. **A scene that means to drive a refusal has to read the code it wants**, because it is no longer handed every code as success.

**curl marks httpOnly cookies with a `#HttpOnly_` domain prefix.** Both session cookies here are httpOnly, so a jar parser that drops every `#` line silently drops your whole session and you screenshot a logged-out page.

## Fixtures that answer what no verb does

Six probes live in `fixtures/` because the question each asks has no `drive`
verb, and separate units each wrote their own copy before they were put here.
Each takes `FAB_VERIFY_PLAYWRIGHT`, set as SKILL.md says, and a cookie jar.

## Names, boxes, options and facts

`ax-names.mjs <base> <path> <jar> [theme] [width] [press labels] [steps json]`
reports every form control's accessible **name and description** out of Chrome's
own `Accessibility.getFullAXTree`. That tree is what assistive technology is
handed, and `drive buttons`' own name walk cannot answer for it: the harness
collapses whitespace and joins a `<select>`'s options into the name where Chrome
does not. Its `steps` argument is an ordered list of `[control name, value]`
pairs applied after the presses, because a choice control's free-text box exists
only once its select has been moved to 기타(직접입력). Units 234, 307, 308 and
310 each needed this.

`field-boxes.mjs <base> <path> <jar> [theme] [width]` reports every `.field`
box's class list, the label's measured width and its control's width. A name diff
cannot see a class, so this is the other half of proving a form refactor moved no
pixel. Unit 310 ran both over 48 and 44 files to show its own change was a
no-op.

`select-options-probe.mjs <path> <select name> <picks> [row name] [jar]` reports
one select's whole option list, with each option's value, label, selected and
disabled, before any pick and again after each one. The picks are a
comma-separated run of option **values**, an empty member meaning the empty
option, because a value is an id and is in no label.

**It exists because an option can change its own name, and no reading of the
selected label can see that.** `drive form`'s `selects` gives the label a box
ended up holding, one option out of the list and only after a submit press;
`drive colors` concatenates the labels into one string, which hides which option
each one belongs to and whether it moved. Measured on a cleaning step holding a
published recipe: the empty option read `선택 안 함`, and picking it left that
same `<option value="">` reading `직접입력` and selected. Pair it with
`recipe-blank-scene.sh`, which builds one chip holding one cleaning step and one
published cleaning recipe, the smallest scene a recipe box can be driven on.

`fact-break.mjs <url> <selector> <jar|-> [theme] [widths] [press labels]` reports
which line each fact of a run sits on **and which line each separator's mark
sits on**. `widths` is comma-separated and swept inside one page, because a
plain separator strands its mark only at the widths where the fact in front of
it ends within the mark's own width of the line's end: one reading comes back 0
on a surface that is wrong at a width nobody measured, which unit 188 measured
on seven of nine surfaces at 400. A `-` for the jar reaches a bare `file://`
page, which is how two of this probe's own defects were found. `drive rows` gives an element's own height, and a run is one text
node holding every fact, so its height says the run wrapped and not whether it
wrapped inside a fact or in front of a mark. It finds `[space]?·[space]?`
whichever spelling the surface used, so one probe reads both sides of a change.

A line is a **band** of overlapping rects and not one rect, and a `<br>` ends a
fact. Both were wrong and each cost a measurement. `Range.getClientRects()`
returns one rect per text node the range crosses, and a run of mixed type sizes
puts its rects on different `top`s on one line because they share a baseline, so
a 329 by 18 `white-space: nowrap` row reported three marks beginning a line with
nothing on it able to wrap at any width. And a `<br>` leaves no trace in the flat
text, so two lines a component drew that way were concatenated and the stretch
read as a fact that breaks. Read `brokenFacts` knowing both are now handled.

## The pattern picker

`pattern-pick-probe.mjs <scene> <route> <index> [shot name] [jar]` drives the
`+` popup's radio group on `/loadings`, which no verb here can press at
all: `namedControl` queries `button` and `link` only, which
[the radio entry](finding-and-pressing.md#a-radio-cannot-be-pressed) records. Its scenes are `offer` (every row with its `value`, its text and
whether it is marked `(선택됨)`), `pick` (press the row at an index and report
which row ended up checked, exiting 1 when they differ) and `place` (confirm,
then report the pattern list and what the popup sent).

**Three more scenes drive the SECOND popup, and two popups of one class is why
nothing in them is addressed by class.** `내 패턴 가져오기` opens the uploads inside
the picker, so the import dialog is rendered INSIDE it and `dialog[open]` in
document order is the outer one then the inner one. `import` opens both and
reports the inner rows; `bring` presses the upload at an index, confirms, and
reports the pattern list, the wire, and what both popups offer when they are
opened again; `escape` presses Escape once and reports how many dialogs are left.

**`escape` EXISTS BECAUSE ONE PRESS CLOSED BOTH, AND NOTHING ELSE HERE COULD SEE
IT.** The browser keeps a modal stack and closes the top of it, which is the
whole bet a nested dialog makes. React breaks it: `close` does not bubble, but
React walks the fiber tree from the target upward for every event it hears at the
root, so the inner dialog's `close` reaches the outer dialog's `onClose` and the
picker's parent unmounts it. Measured on 2026-12-15 at unit 253,
`dialogsOpenAfterEscape` was 0 with `problems: ["0 dialogs open after one
Escape"]`, and 1 once `BuilderDialog` compared `event.target` against its own
element. A screenshot of the page behind two closed popups is indistinguishable
from a reader having pressed Escape twice.

**It reads the radio's `value`, and that attribute is why the one defect this
group can have is visible at all.** React's `key` never reaches the document and
a production bundle strips the duplicate-key warning, so a group whose rows
share an identity logs nothing and renders as a correct list; a reader only
finds it by pressing the third row and watching the first one light. Measured on
2026-12-15, master's rows carry no `value` and this probe reports `None` for
every one of them, where unit 251's carry `step:<id>` or `layout:<id>`.

**It also records the URL behind a failed resource, which the console line does
not carry.** This harness's one recorded exception is keyed on the URL and on
the database behind it, so a probe reporting the sentence alone cannot apply it.
Its `pick` scene also reports the layer tick list that pick offers, each row
with `disabled` and `locked`, and `FAB_PROBE_THEME=dark` runs it in dark.

## Pattern rows, Batches and chip marks

`pattern-row-edit-probe.mjs <route> <letter> '<steps json>' [jar]` presses the
pen on a 패턴 목록 row, or with `+layout:3` for the letter opens the `+` picker
and presses that radio, and then types into the region's four corners, which no
verb can: `fillFields` addresses `[name=…]` and the corners are named by
`aria-label` alone. After each step it reports the popup's ticks, corners,
refusal sentence and whether 확인 is on offer, then what went on the wire.
**Its press is forced**, because Playwright counts `aria-disabled` as not
enabled: measured at unit 286, an unforced press on a refused 확인 waited out
30 s and threw, on the one press the refusal path is about.
`FAB_PROBE_THEME` and `FAB_PROBE_WIDTH` set the theme and the width.
`pattern-row-edit-scene.sh` builds the row it drives, with layers and two
placements, the first of them carrying chip marks, and a legacy Batch whose
letters an edit must not move.

`jobmaker-facts-probe.mjs <route> <mm> <out dir> [add|keep]` reads what every
JobMaker row says was chosen. It adds a chip through 칩 추가 with `<mm>` typed into
`center_x (mm)`, reopens the chip's pen to report what the box reads back, then
prints each row's facts, its `.loading-line-sub` second line (a Job's markers, a
placement's chip marks) and the document's overflow, and shoots every row.
`keep` skips the add for a second theme or width. `jobmaker-facts-scene.sh`
builds its Batch: a Job with all four markers, a pattern narrowed to two layers
and a placement with chip marks. It needs an analyzer, so start one on a port of
your own and pass `GDS_ANALYZER_URL` to `start`; read `loading_chips.center_x_um`
back with `control-fab sql`, which holds micrometres.

`chip-marks-probe.mjs <jar> <prefix> <theme> <width> <mode> <route> [label] [index] [marks]`
sets a placement's chip marks the way a person does: a double click on the
placed pattern, the 칩 마크 boxes under the centre, 확인. Its modes are `edit`,
`clear`, `partial` (the arm alone, then 취소), `paste` (Ctrl+C, Ctrl+V), `preview`
(the dots and their on-screen size) and `row` (the 패턴 목록 row's controls and
grid). **A mark is addressed by label AND index**, because two placements of one
pattern in one Job carry the same accessible name, `a · Job1 · 배치 수정`;
measured at unit 288, index 0 is the lower placement id. Read the rows back
with `control-fab sql` on `loading_placements`' `chip_mark_` columns.

## The region outline and the popup's fit

`u287-region-outline-probe.mjs <route> <letter> '<steps json>' [jar]` drives the
same two popups and measures the region's dashed outline on their layout: each
edge's screen position beside where the drawing paints the typed corner, whether
the edges sit inside the figure's box, the stroke's resolved ink, and the ink off
the pixels, read with and without the outline, as a width and a dash and period
along the left edge. Its `zoom` step wheels in over that edge, re-aimed every two
notches, because the wheel holds only the point under the pointer: aimed 0.3 px
off the edge at rest, the edge ended about 19,000 px off-screen at the 100 nm
ceiling. Its `measure` also reports two drawing points' screen positions, which
is how a view held across a reframe is read. **The `+` picker's figure sits below
the popup's own fold in a window under 1166px wide**, so the probe scrolls it into
view first: measured at unit 287, before unit 289 moved the figure beside the
fields at 1440, a wheel at y 803 landed on the popup's edge, whose visible bottom
was 802, and zoomed nothing.

`u289-picker-fit-probe.mjs <route> <opener> '<steps json>' <shot|-> [jar]` reads
whether a layer popup fits its window, in the state a person is left in after
opening it and typing: the popup's box, its own `scrollHeight` against
`clientHeight`, each `.layer-pick-body` column, the drawing, the outline and 확인,
each judged against the popup's visible area. **`shot`'s `overflow` cannot see
this**, because the popup scrolls inside a document that does not: measured on
master at 1440 by 900, the picker held 1076 px of content in a 702 px popup with
the document at 1440 = 1440. Its opener is `+<radio value>` (bare `+` picks
nothing), `pen:<letter>` or `button:<name>`, so the pen's popup and the exposure
time calculator are read by the same ruler; `FAB_PROBE_WIDTH`, `FAB_PROBE_HEIGHT`
and `FAB_PROBE_THEME` set the window, and `FAB_PROBE_INJECT_CSS` measures a
candidate stylesheet before anything is built.

## Scenes that build one awkward case

`u253-two-run-scene.sh` puts ONE OPERATOR ON TWO E-BEAM RUNS, each holding a
different designer's chip, which is the smallest scene where a Batch's own slot
and the whole set of slots the operator runs give different answers. The live
database cannot show it: two e-beam slots carry bookings there and it is two
steps and one chip across both. Measured at unit 253, master offers both chips on
both Batches and the branch offers each run its own. It re-runs cleanly, dropping
the Batches, the bookings and the second run it made.

`long-owner-scene.sh` registers four 담당자 whose display names put a separator's
mark on the line boundary at 400px, which is what makes a line-leading `·`
reachable at all. The window is about 6px wide in the picker row's own font, so
it is solved for rather than guessed at.
