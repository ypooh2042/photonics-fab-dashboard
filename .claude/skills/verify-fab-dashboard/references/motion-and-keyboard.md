# Motion, keyboard, dragging and drawing speed

Read this when the question is whether something moves, can be reached or worked from the keyboard, can be dragged, or draws fast enough.

- [`motion`: does anything move](#motion-does-anything-move)
- [`reach`: can a reader get to every destination](#reach-can-a-reader-get-to-every-destination)
- [`drag` and `press`](#drag-and-press)
- [`drag` used to drag the wrong row](#drag-used-to-drag-the-wrong-row)
- [Drawing speed needs GPU raster](#drawing-speed-needs-gpu-raster)

## `motion`: does anything move

`drive motion` answers the one question no screenshot can, which is whether
anything moves and whether two things move differently. It reports every element
under `.beta-root` whose resting cascade gives it a transition or an animation,
grouped and counted, with the properties and durations the browser resolved, and
it calls out any `transition` naming `all`, which is how a surface starts
animating things nobody chose. For each label it is given it then presses the
control with a real mousedown and samples the computed `transform` every frame
from inside the page, because a round trip through the driver takes longer than
the transition it would be trying to catch and can only ever report the end
state. The press reports the resting and pressed scale, the travel in pixels at
that element's own width, how long it took each way, and `framesInFlight`:
**zero frames in flight is a jump cut**, which is what this surface had before
any of it eased, and which reads in a still screenshot exactly like a transition.

A press is a real click, so the probe installs a capture listener on the document
that swallows it. Without that it would save the step, duplicate it and archive
the chip, and every press after the first would be measured on a page the probe
itself had changed. Check the side effect anyway, with `control-fab sql`.

Its `reduce` argument runs the whole thing with `prefers-reduced-motion: reduce`
emulated through Playwright's context, which is the only way to reach that media
query here for the same reason `colorScheme` is the only way to reach dark. A
page that honours it reports zero moving groups and a pressed scale of 1.

A press label is an accessible name, not the text `drive buttons` prints. The
admin catalog's 삭제 carries an `aria-label` of `<catalog> · <entry> · 삭제`, and
the bare text matches nothing. The catalog is in the name as well as the entry
because one chemical can sit in two catalogs, and two controls answering to one
name is a page nothing can drive.

## `reach`: can a reader get to every destination

`drive reach` answers whether a reader can see every destination in a region and
get to it with the keyboard. Both halves are here because no other verb sees
either.

A link scrolled out of an `overflow-x: auto` strip leaves the document's own
width correct, so `shot`'s `overflow` passes and the artifact shows a bar that
happens to end. It reports each link and button in the scope with its box width
beside the width that survives every scrolling ancestor intersected, because
reading the element's own box reports a link sitting 300px past the end of its
strip as a correct 120px wide. Measured in the nav at 400px before R7: four of
six destinations at zero shown width on `/layouts` and five of six in
English, with the document reporting no overflow at all. Its default scope is
`.global-nav`, which is the one bar.

The second half presses Tab from the top of the document and records what takes
focus, so a keyboard path is driven rather than asserted. Its sixth argument is
the accessible name of a control to open with Enter on the way past, which is
how a panel that only exists after a press gets walked: it then presses Escape,
reopens, and follows the first destination inside, reporting whether the panel
closed each time. A tray that opens only under a pointer looks identical in a
still image to one that opens under a key.

**`open-by-keyboard` is not a press-first argument, and reading the signature is
how a reader concludes otherwise.** It presses Enter once, during the walk, when
the walk reaches a stop of that name. It cannot build the region the walk is
supposed to cross. So this verb now takes the press-first run last as well, like
the eight measuring verbs, and until it did, a region that exists only after a
press could not be reached at all. Measured on chip 1's flow editor with `scope`
of `.flow-detail`: without it every run reported the two destinations of whatever
step a fresh load picks, and pressing `4 전자빔리소그래피 · 300 µC/cm² · 일반 노광` first gives six,
`슬롯 고르기` among them, which is the slot picker's own open control and the one
D138 says no keyboard walk could reach.

A press label is an accessible name, not text content. An icon button has no
text, and a walk that matched on text ran off the end of the page and pressed
whatever it landed on.

**And the `invoker` snapshot holds the element the walk matched, rather than
looking it up again.** It used to look it up with `[aria-label=…]`, which is the
one argument in this harness that failed only on correctly built controls: WCAG
2.5.3 wants the visible text inside the name, so a toggle labelled by its own
text carries no `aria-label` and that selector matched nothing. Looking it up by
name instead is not enough either, because a disclosure worth having says which
of the two things a press will do, so by the time the snapshot is taken it
answers to the other name. Measured on the flow editor's `스텝 추가`: the
selector form returned a TimeoutError, a name lookup after the press returned
nothing because the control now reads `스텝 추가 닫기`, and a mark put on the
focused element before the Enter returns `- button "스텝 추가 닫기" [expanded]`,
which is the state and the name a screen reader is given.

**`drive reach`'s keyboard half used to be blind to `<dialog>`.** It counted `[popover]:popover-open` and `details[open]` and nothing else, so a `showModal()` dialog reported `openPopovers: 0, openDetails: 0` and `afterEscape.open: 0`, which is indistinguishable from a tray that never opened. Both dialogs on this surface are modal, so neither the slot picker nor the layout picker had ever been proven with this verb. `opened` now also reports `openDialogs`, `state().open` counts dialogs too, and the invoker's `ariaSnapshot()` is bounded at 2 s because `showModal()` makes everything outside the dialog inert and the snapshot otherwise waited out its full default.

## `drag` and `press`

`drive drag` and `drive press` are the two halves of a handle. Nothing else in
this harness moves a pointer with the button down or reaches a control by Tab and
then types at it, and a drag handle that was only ever clicked is a handle whose
whole purpose is unproven.

`drag` presses one control, walks to the second in ten steps so a handler
tracking the pointer sees the rows in between, and releases. Its second argument
is either another handle's accessible name or `+120`/`-80`, a sideways travel in
pixels, which is the only way to say what a divider should do. It reports the
record list on both sides of the drop, the `data-drop` and `data-dragging`
attributes read while the button is still down, the shell's resolved
`grid-template-columns`, and the document's `scrollWidth` beside its
`clientWidth`.

Both fail the run themselves rather than leaving the verdict in the JSON. `drag`
exits 1 when the record order (or, for a sideways drag, the pane width) did not
change, and `press` exits 1 when the keys changed neither the records, the panes
nor the focused control's own name and `aria-expanded`. A gesture that was
swallowed by a handler that bailed logs nothing in `problems`, so without this
both verbs reported a page doing nothing as a pass. A deliberate no-op drop
therefore exits 1 as well.

`drag` exits 2 before it presses anything when a pointer at either end would
not land on the handle it was named. It hit-tests both points after the last
scroll and prints `misses` with what is there instead. That means the two
handles are not both in view at once, and no person could make that drag
without scrolling in the middle of it. [The wrong-row drag](#drag-used-to-drag-the-wrong-row) has what this used to
do instead.

`press` Tabs from the top of the document until the named control takes focus
and only then sends the keys, so what it proves is the path and not just the
handler. Keys are separated by spaces, never by commas, which is the separator
this harness already loses arguments to. It reports how many Tabs it took, what
held focus after each key, and that control's `aria-expanded`, which is how a
disclosure's two states are read without a screenshot.

Both reach a control by accessible name, and both compute that name the way a
browser does, with `aria-hidden` children removed. So does `drive buttons`'
`controls`, and `drive reach`'s target list. The raw text content is still
printed beside each of those, and the two differ wherever a hidden glyph is in
the markup: the flow editor's add button is `스텝 추가` to a role query and
`스텝 추가▴` to a text read. Match on the form without the hidden glyph.

## `drag` used to drag the wrong row

**`drive drag` USED TO DRAG THE WRONG ROW AND CALL IT A PASS.** It read the
grip's box and then scrolled the target into view, and on a list that scrolls
inside itself that scroll moves the grip. So the press landed on whatever row
had slid under the old coordinates. `moved` compares the list before and after,
so any row moving counted. Measured by u267 on 2026-12-16 on `/loadings`
with ten patterns, whose `.loading-scroll` caps at 224px: `패턴 순서 a` onto
`패턴 순서 j` picked up row e, the stored `pattern_list` moved layout 4 rather
than row a's layout 5, and the verb printed `moved: true` and exited 0. Read the
`indicator` field. Its `dragging: "true"` row is the one the page actually
picked up. The verb now reads both boxes after the last scroll and refuses when
a handle is not under the pointer. The page was never at fault: the same list,
dragged by hand-shaped Playwright gestures (press, small moves at about 60 Hz,
release) down, up, to the adjacent row and at three viewport sizes, moved the
right row and wrote the right order every time.

**The pattern list's handle is pointer events with `setPointerCapture`, and
Playwright's mouse reaches it.** `page.mouse` goes through Chromium's real input
pipeline, so `pointerdown`, `gotpointercapture`, the moves, `pointerup` and
`lostpointercapture` all fire on the grip, measured with capture listeners on
the window. A drag on this surface that writes nothing is a real finding or a
wrong name, not a synthetic-mouse limit. The handle names are lowercase,
`패턴 순서 a`, because the letters are. `패턴 순서 A` answers `no such handle`
and exits 2.

## Drawing speed needs GPU raster

**Headless Chrome rasters in software unless told otherwise, and the owner's
browser does not.** The owner reads this site in Chrome on Windows with GPU
raster. A drawing-performance change measured only in software raster shipped on
2026-12-16 at 60 fps on the wheel and was rejected within the hour because
dragging got far worse; the regression reproduced only under GPU raster (ANGLE
on Vulkan on this machine's integrated GPU), where the press alone cost 1.26 s.
Measure a rendering change under GPU raster, on every gesture it touches, and
count presented frames rather than `requestAnimationFrame` ticks.

**Playwright's `deviceScaleFactor` does not change what headless Chrome
rasters.** At 2, `window.devicePixelRatio` reads 2 and screenshots come back at
twice the size, but cc's own layer snapshot keeps the 1x device viewport and the
drawing layer is rastered at 1x. Only the launch flag
`--force-device-scale-factor`, with `viewport: null` and an explicit
`--window-size`, reaches the raster. Measured by u264 on 2026-12-16 against cc's
layer tree, not against `devicePixelRatio`.
