# Design review

Every other file here verifies that something works. This one asks whether it is
any good. A unit that changes what a person sees is not done until this file has
been run against it.

## Why it exists

This surface was built over one session with heavy verification. Eighty-seven
screenshots were taken. Five were looked at. Every aesthetic problem on the site
was found by the owner, not by the verification, and the verification was green
the whole time.

The reason is in the shape of the questions. Everything asked was a predicate.
Does the row exist, is the colour `rgb(156, 43, 36)`, does the page overflow at
400px, does the rail hold nineteen steps. Each one has a yes or a no, and a
report of yeses reads as success. "Does this look crude" has no yes or no, and
nothing in the loop asked it.

So the rule is that looking is a step, not a courtesy, and some of the questions
below have no right answer on purpose.

## The rule

**Somebody opens the screenshot and says what they see, before the unit passes.**
Not the file list, not `problems: []`, not the computed colour. The image.

That is the delegate first and the reviewer second, and the reviewer is the one
who did not write the diff. A report that says a screen was captured without
saying what was in it has skipped this step.

**The second reader is a step, not an option.** Measured on the night this file
was written: a reviewer cost about nine minutes and found a custom property that
inherited into every nested field, a track rule sitting outside its breakpoint
guard, a type that named widths for two controls which draw no box, and a wrong
number in a comment that had already shipped. **No gate in this repo could see
any of the four.** tsc, eslint, 489 tests and a browser run were all green
across every one.

Give the reviewer the diff and the images, not your conclusions, and report
what you rejected as well as what you took. On that same night a delegate
rejected five of seventeen comment findings and three of the reviewer's design
findings, each with a measurement, and was right to.

## Three tiers, and the unit fixes only two of them

`아직 사이트 기능 구현 단계인데 너무 디자인에 신경쓰기보단 일단 구현부터 하고
나중에 디자인은 한번에 고치는게 낫지 않아?`

The owner asked for the looking to continue and the fixing to stop. Both halves
are load-bearing. This file keeps earning its place: it has caught a dark mode
that never declared `color-scheme`, a statistic on screen that nothing computed,
and an animation lead-in that had walked a beam out of its own exposure windows.
None of those was aesthetic and no other gate saw any of them. What it also
produces is a pile of taste findings, and during feature work those are not
worth a round trip.

So every finding gets a tier, and the tier decides whether this unit fixes it or
writes it down.

**Tier 1, fixed in the unit.** Anything that changes what the page means or
whether it works. A process condition shown without its unit. A track rule
sitting outside its breakpoint guard. A custom property inheriting into every
nested field. A figure on screen that no code produces. These are bugs that
happen to be visible, and this file is the gate that catches them only because
it is the gate that looks. Three of the four findings in the nine-minute
measurement above were this tier.

Above the tiers and outside them: a finding that puts live data on a page that
should not have it stops the unit outright. One of the fabricated statistics was
also a leak. That is not a design verdict and it does not wait for a later pass.

**Tier 2, fixed in the unit.** A WCAG contrast failure, text or non-text. This
is accessibility rather than taste, so the owner's instruction does not reach
it, and it is cheap: the fix is a token edit and several batch into one.

**Tier 3, recorded and not fixed.** Hierarchy, ink weight, how many button
grammars a screen offers, how many controls carry danger in their fill, spacing
rhythm, which element holds the most visual weight. Append a row to
`docs/beta-design-debt.md` naming the screen, what is wrong, and how it was
measured. Then pass the unit.

**Why tier 3 waits, which is not laziness.** A page's hierarchy cannot be judged
before its neighbours exist. "Which element has the most visual weight" and "do
these two look like one product" are questions about a set of screens, and a
unit answering them from the one screen it just built is guessing at the answer
the finished surface will have. The later single pass decides with more
information, not less, and it makes one decision across the whole surface
instead of a run of separate decisions that then have to agree.

**And deferring is cheap here specifically, which is why this is safe.**
Measured on this tree: zero colour literals in all ninety-four `.tsx` files
under `app/(beta)`, zero in `step-glyph.css`, and every colour the surface
paints living as one of 105 custom properties in `app/(beta)/design-system.css`.
Counted on 2026-11-25, after the token round deleted the three dark tile tokens
nothing drew. The figure before that was 108 and the one before that was 94; this
line asks you to remeasure it and means it.
Those two figures read fifty and 94 until 2026-11-25. D174 caught them and
nobody moved them here. A deferred pile of taste findings is expensive when it
is spread through the components and cheap when it is a token table. This one is
a token table. Remeasure that before trusting it, because the day a component
carries its own hex is the day this paragraph stops being true.

The pattern asks for a quote ahead of the hex on the same line, which is the
cheapest way to say that a colour literal in a `.tsx` lives inside a string. The
bare pattern that stood here matched the task number `#160` in a `FieldBoxes.tsx`
comment and reported one hit on a tree with no colour literal in it. A tripwire
that cries once teaches the next reader to ignore it:

```
grep -rE "['\"\`][^'\"\`]*#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?\b|\brgba?\(" "apps/web/app/(beta)" --include=*.tsx | wc -l
```

None of this licenses skipping the looking. A unit that captured screenshots and
recorded nothing has not run this file, and tier 3 is not a verdict anybody
reaches without first naming what they saw.

## Open questions, which have no scripted answer

Ask these of every screen the unit touched. They are worth more than the counts
below, because the counts only catch what has already gone wrong once.

- **Name the three worst-looking things on this screen.** If you cannot name
  three, you did not look. Say what is wrong with each in a sentence a
  non-designer would agree with.
- **Which element has the most visual weight?** Now say which element matters
  most. When those are not the same element, that is the finding.
- **Read the screen as somebody who has never seen it.** What do they do first?
  Is the thing you want them to do the thing they would reach for?
- **Cover the text and look at the shapes alone.** Does the page still have a
  structure, or is it a stack of boxes?
- **Put this screen beside another one from the same site.** Do they look like
  one product?

## Counts that stand in for ugliness

These are measurable, so they go in the report as numbers. Each one is here
because it caught something real.

**Keep measuring every one of them, and send the numbers to the debt file rather
than to a fix.** Almost everything below is tier 3: a count of button grammars
or of danger fills or of bands above the fold is a statement about hierarchy, and
hierarchy is what the later single pass decides. Measuring stays in the unit
because a number nobody takes today is a number the later pass has to take from
scratch, with the screen already shipped and nobody left who remembers what it
was supposed to say. Fixing is what moves. The exceptions are the two that are
not about taste at all, the destructive-versus-benign question and the
surface-separation figures where a pair fails contrast, and those are tier 1 and
tier 2 respectively.

Most of them come out of `control-fab drive audit <url> <record selector|->
<jar> [theme] [width]`, with the per-record figures from `control-fab drive
rows` and the page-wide ones from `control-fab drive frame`. All three exist
because the first time these were taken they were counted off a screenshot by
hand, and a number somebody reads off an image is a number the next unit does
not take again. They do not answer the open questions above. Nothing can.

- **Controls that carry danger in their fill, per screen.** Not the count of
  destructive controls, which does not move when you fix this: the admin
  catalog had fifteen retires before and fifteen after, because every option
  still offers one. What moved was fifteen filled red pills to zero, the danger
  carried in the label instead. The R1 delegate caught this metric reporting no
  improvement on the page the whole unit was about, and they were right.

  **That page has since gone back to a fill, so read the sentence above as the
  metric's lesson and not as the page's state.** D226 found it on the surface and
  this paragraph was the half nobody moved. Read off the code on 2026-11-25: the
  catalog draws one `DeleteButton` per option, `DeleteButton` asks for
  `actionClass({ form: "glyph", tone: "danger" })`, and `.icon-btn.action-danger`
  at `design-system.css:3044` sets `background-color: var(--color-status-danger)`.
  The can is a filled red glyph cell, one per option, which is the shape this
  bullet says went to zero.
- **Distinct button grammars whose prominence differs, inside one viewport.**
  Not distinct shapes. On the catalog the shape count went 2 to 3 while the page
  got better, because before, the primary and the destructive pill were
  geometrically identical and collapsed into one tuple, so a page with no
  vocabulary at all scored well. The quiet capsule being a different shape from
  the primary pill is the information. The flow editor's five grammars meaning
  four different nothings is the case worth catching.
- **Does the destructive action look different from the benign one beside it?**
  `스텝 삭제` and `스텝 복제` were the same black rectangle. That is a defect
  rather than a matter of taste.
- **Page height divided by records shown.** The admin catalog was 5068px for
  sixteen options, because each option was rendered as a two-line block instead
  of a row. A list that reads as a stack of cards is the symptom.
- **The gap between a record's name and the control that acts on it.**
  `control-fab drive rows <url> <record selector> <jar> [theme] [width]` gives
  it, beside the record's own height, which the metric above cannot separate
  from the page's chrome. It is here because the metric above went 189px to
  156px on the catalog while every row still read as two disconnected columns:
  the control was right-aligned against a fixed column and the names are two
  words, so 363px of white sat between `IPA` and the button that retires it.
  A height that improves while the row still looks wrong is the case this
  catches.

  It reports the same gap twice, from the name and from the record's facts,
  because they differ by exactly what the record says. 1218px from the name and
  12px from the facts means the white is the record's own information and the
  control column is aligned. 1218px from both means the white is empty, which
  is the case worth arguing about.
- **Horizontal bands above the first piece of content.** The flow editor had
  four. Each one costs the reader a scan line before they reach anything.
  `drive frame` counts them and names each one, so the argument is about which
  band to delete rather than about how many there are. It measures a band
  against its own container, not the viewport, because a 340px rail header is
  still a strip the reader crosses.
- **Content width against viewport width at 1440.** The flow editor filled 1577
  of 2880 and left the rest white. Empty space is a choice; half a screen is an
  accident.

  This one has a direction it cannot read. Ink goes **down** when a unit sizes
  a box to its value, which is the improvement and not a regression: measured on
  the flow editor's detail pane, 772px of ink before and 480px after, because
  the boxes stopped being as wide as the column. Read it beside the slack
  figures above, and when the two disagree the slack is the one about the boxes.

  Measure the **ink**, not the column. `drive frame` gives the extent of every
  glyph and control under `main`, which is the only version of this number that
  cannot be gamed: the admin catalog's column went from 980px to 1392px and its
  ink did not move a pixel, because what was empty was the rows rather than the
  room. A container width that improves while the page still reads as a ribbon
  is the case this catches.
- **How many x positions one list's controls take.** One means the list has a
  vertical rhythm. One per record means a sawtooth, which is invisible to any
  measurement of a single row and unmissable in a screenshot: the admin
  catalog's sixteen options sat at a different x each while every row measured
  a correct 12px gap. `drive frame <url> <control selector>` groups the
  positions by the list each control is in and reports the worst, because a
  page of eight lists has eight right answers and no page-wide one.
- **Input width against the widest value it will hold.** A field for three
  digits of seconds was half the content column. `control-fab drive fields <url>
  <scope|-> <jar|-> [theme] [width] [samples json] [click labels]` gives it per
  box, as the slack in pixels and as how many times the value's own width the
  box takes.

  The samples are the caller's to supply, keyed by the control's `name`, and
  that is the point rather than a gap: nothing in a browser knows that `3600` is
  the longest number anybody will type into 식각 시간, and a measurement that
  guessed would be measuring its own guess. A select is the exception and needs
  no sample, because its widest value is its widest option.

  Read the per-box figures, not the page total. The total falls when a form
  loses a field and rises when it gains one, which says nothing about any box.
  Measured on the flow editor's etch step: eight boxes, 2183px of total slack
  before and 295px after, with the median box going from 297px of slack to 23px.

  Watch the direction. A box narrower than its widest value is the other
  failure and the one this measurement can create: `drive fields` reports it as
  a negative slack under `clipped`, and it caught one the same night it was
  written.
- **Distinct right edges of controls inside one form.** Proposed by a reviewer
  and not yet built. Sizing every box to its own value makes a form's right edge
  ragged, and that is the real cost of doing it: the flow editor went from one
  right edge to six and the slot form from one to four. No other count here sees
  it.
- **The separation between a surface and the one behind it, per theme.**
  `control-fab drive surfaces <url> '<selectors json>' <jar|-> [theme] [width]
  [click labels]`
  gives it as a signed CIE L* distance. It is here because a dark mode is a
  token remap and nothing in this repo could see whether a remap kept a pair's
  relationship. Two did not. The black bar stood 97.3 off the frosted strip in
  light and 5.5 in dark with no line between, so the two-zone header read as one
  96px slab; the quiet capsule sat 1.7 below the canvas in light and 14.4 above
  it in dark, which made the lightest cell of the action scale the heaviest
  thing on the admin roster.

  Read the magnitude and ignore the sign flip. A surface that is lighter than
  its ground in one theme is darker in the other and that is correct; the rail,
  the selected step row, the notice and the utility card all mirror within 0.4
  of L* here. A pair whose magnitude moves is the finding.

  Shoot both themes before trusting it. The number says a pair separates; only
  the image says whether the page is any good, and this file exists because
  those are different questions.
- **Destinations you cannot see, and destinations you cannot type your way to.**
  `control-fab drive reach <url> <scope|-> <jar|-> [theme] [width] [open-by-keyboard name]`
  gives both. It is here because the page-wide overflow check passes on this
  one: a strip with `overflow-x: auto` and `scrollbar-width: none` keeps the
  document exactly as wide as the window while holding links nobody can see or
  find. Measured in the nav at 400px: four of six destinations at zero shown
  width in Korean and five of six in English, across a screenshot that looked
  like a bar that simply ended.

  The keyboard half is pressed rather than asserted, because the two are
  different claims. Before R7 every one of those invisible links was still
  tabbable, since focus scrolls the strip, so the defect was a pointer defect
  and only a driven walk could say which it was.

- **Repeated empty-state strings.** Four identical "항목이 없습니다" boxes on one
  page means the page is nine copies of one section with no hierarchy.
- **What moves, and whether two things move differently.** A screenshot cannot
  show a transition, so this one is not optional reading and not inferable from
  the diff: a stylesheet says what was declared, and only the browser says which
  declaration won. `control-fab drive motion <url> <press labels|-> <jar> [theme]
  [width] [reduce]` gives it. Three numbers matter.

  The first is how many distinct things on the page move at all. Few and
  deliberate beats many and tasteful; six moving parts is harder to make feel
  considered than two.

  The second is `framesInFlight` on a press. Zero means a jump cut, which is a
  state change with nothing between the two states and is indistinguishable from
  a transition in any still image. This surface shipped with every button
  carrying `transform: scale(...)` on `:active` and no transition anywhere, so
  every press was a jump cut and every screenshot of it looked correct.

  The third is whether controls of different weight move differently. Before R5
  all three of R1's prominences pressed to exactly 0.97, which is R1 undone in
  the one moment the reader is touching the control. A press that is identical
  across a scale is a defect rather than a matter of taste.

  Run it again with `reduce`. A page that honours `prefers-reduced-motion`
  reports zero moving groups and a pressed scale of 1. Zeroing the durations is
  not enough on its own: a scale that arrives in one frame is still movement and
  is the harsher kind.

## What the report must contain

- The screenshot paths, and for each one a sentence saying what is in it.
- The answers to the open questions, in the delegate's own words.
- The counts above as numbers, with the screen each came from.
- **Two separate lists, headed `fixed` and `recorded`, with a tier on every
  finding.** Not one list of findings and one count of fixes. A report that says
  eighteen findings and eighteen fixes has either mis-tiered most of them or
  spent the unit's time on taste, and it cannot be read either way because the
  one number covers both. The `recorded` list names the rows it appended to
  `docs/beta-design-debt.md`.
- **The tier-3 count on its own.** The number of findings this unit deliberately
  did not fix is the figure that says whether the gate is holding. Zero over
  several units means somebody is fixing tier 3 quietly or is not looking.
- **Anything the delegate thinks is ugly but was not asked about.** This is the
  only part of the verification that is allowed to be an opinion, and it is the
  part most likely to be right. It goes in the report whatever its tier, and
  into the debt file if it is tier 3.

## What this file does not cover

It does not check that the design system was followed. That is a different
question, and its sources are `apps/web/app/(beta)/design-system.css`, which is
where every token and every class that may be named actually lives, and
`apps/web/lib/beta/design-system-classes.test.ts`, which is what fails when a
component names a class the stylesheet has no rule for. A screen can satisfy
both and still look bad, which is how this surface got here.

It also does not decide anything about the later single pass. This file tiers
findings and `docs/beta-design-debt.md` holds the tier-3 ones; when that pass
runs it reads the debt file, not this one.
