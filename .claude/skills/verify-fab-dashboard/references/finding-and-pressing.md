# Finding a control and pressing it

Read this when a press misses, a name answers twice, or you need to know what name a control goes by. Typing into a form is in [forms-and-dialogs.md](forms-and-dialogs.md).

- [What `click` and the press-first run match](#what-click-and-the-press-first-run-match)
- [`buttons` and name collisions](#buttons-and-name-collisions)
- [How a control gets its name](#how-a-control-gets-its-name)
- [A stale name is why a press misses](#a-stale-name-is-why-a-press-misses)
- [A radio cannot be pressed](#a-radio-cannot-be-pressed)
- [A placement mark under another mark](#a-placement-mark-under-another-mark)

## What `click` and the press-first run match

**`drive click` presses a link as well as a button.** The pen beside a chip's can is an `<a>` carrying the same kind of name as the can, and a button-only query left it unreachable: D33 records it, and the failure was not a refusal naming the label, it was a 30 s wait and a stack trace. A name that answers for nothing now exits 2 at once and prints every name on the page beside the one it was given.

**So does every press-first run, and for a while only `click` did.** The comma-separated run that `shot`, `buttons`, `colors`, `audit`, `rows`, `frame`, `fields`, `motion`, `reach` and `surfaces` all take last used to be matched with `getByRole("button")` in nine of those ten, so D33's failure came back through each of them. Measured on `/chips`: `drive audit` given the pen's own name `칩 1 의뢰 · 공정 편집` spent 31 s and died in `locator.click: Timeout 30000ms exceeded` with a stack trace, where the same call now takes 3 s and lands on the chip (`.record` goes 3 to 1 and `dangerCount` 3 to 1, which is the page having changed). **A name that answers for nothing is recorded in `problems` and the run carries on**, rather than throwing, so what comes back is the state a fresh load picks with a sentence saying so.

**A press is given longer than the surface's autosave, which is the whole of why an edit now lands.** The wait after each press is `FAB_PRESS_SETTLE_MS`, default 1200. It was 600 everywhere, and `FlowEditor.tsx`'s `AUTOSAVE_AFTER_MS` is 800, so an edit a run made and screenshotted was thrown away with the browser; `pagehide`'s `sendBeacon` does not survive `browser.close()` either. Measured on chip 1's e-beam step through `drive colors` with the layer dialog open, ticking `exposureLayer1/0` and pressing 확인: the row stayed `{"exposures":[{"doseUcCm2":300}]}` at 600 and reads `{"exposures":[{"doseUcCm2":300,"layers":[{"layer":1,"datatype":0}]}]}` at 1200. Check the row with `control-fab sql` anyway; the screenshot was never the half that was missing.

## `buttons` and name collisions

**`drive buttons` reports a name collision as a group.** Beside `labels`, which is the text form and what a recipe counting a row's action set reads, it prints `controls`, one entry per visible button, link and `role="button"` with the accessible name beside the text content, and `collisions`, one entry per name that answers for more than one control with the element each match was. The text form cannot show this and never could: an icon control's text is `""`, so two cans sharing one `aria-label` print as two blanks, which reads as two nameless controls rather than as one name answering twice. Measured on `/chips` with two chips named `run A3`: `labels` is 20 empty strings and two bar labels, and `collisions` is `run A3 · 칩 삭제` twice on `button.icon-btn.action-danger` and `run A3 · 공정 편집` twice on `a.icon-btn`, which is D33's own figure. A name that answers twice is a page no verb in this skill can drive, because every one of them takes the first match.

**Its last argument is a run of controls to press first**, the same comma-separated one `shot`, `fields`, `motion`, `colors`, `audit`, `rows`, `frame`, `reach` and `surfaces` take, and this verb went without it the longest while needing it most. Both dialogs on this surface exist only after a press, so a name collision inside one could not be read at all: `collisions` is the verdict a row's naming is driven for, and a modal's rows were the one place it could not reach. Measured on the slot picker at unit 155, where two oxide windows of one day answered to one name and this verb reported an empty `collisions` for the page behind them.

**An icon button has no label in `drive buttons`' `labels`.** That field reads text content, so the password eye comes out as `""` there. Its name is in the same verb's `controls`, and `drive click`, `drive reveal` and `drive press` all match on that, which is where an icon button's name lives.

**A control whose name the stylesheet swaps prints as both of its names in `labels`.** The theme toggle in the bar holds a sun and a moon with a sentence beside each, and CSS hides the one that does not apply. `textContent` does not know about `display: none`, so `labels` gives `밝은 화면 · 어둡게어두운 화면 · 밝게`. The accessible name is the showing half alone, which is what `controls` and `drive reach` print and what `drive click` and `drive press` match on.

## How a control gets its name

**A BOX WRAPPED IN A `<label>` IS NAMED BY THE LABEL, AND THIS HARNESS USED TO
NAME IT BY ITS OWN CONTENTS.** A `<select>`'s contents are its options, so the
name walk joined every choice into the name of the box that offers them: measured
on `/slots/timetables`, the beam-current box came out as
`500 pA 1 nA 2 nA 5 nA 10 nA 20 nA` against the browser's own `빔 전류`, and it
now reads `빔 전류`. That box could not be pressed, filled or reported by the
name a reader is given, which is what D176 traced A6's living half to.

**The surface worked around it rather than this harness.**
`CustomQuantitiesField.tsx` carries an `aria-label` on its select whose comment
says it is there for this name walk. A control that needs an attribute so the
ruler can see it is the ruler's defect, and that attribute is now redundant
rather than load-bearing. `SlotForm.tsx`, `TimetableCard.tsx` and
`NoticeSection.tsx` are the three files whose selects have no such attribute and
were therefore the ones that were wrong.

A labelable control falls through to `title`, then to a placeholder, then to
nothing. **Nothing is the honest answer for an unnamed box**, and the options
never were one.

**The AX role of a file input is `button` in Chromium.** A probe that reads the
accessibility tree filtered by control roles therefore cannot see either of this
surface's two file boxes. Measured at unit 185 against
`Accessibility.getFullAXTree`.

## A stale name is why a press misses

**A `U+00A0` in an accessible name does NOT stop `drive` finding the control, and a debt row said it did.** `withUnit` binds a figure to its unit with a no-break space, so `180\u00a0분` reaches Chrome's accessibility tree with the raw byte, which is real and measured. What does not follow is the refusal: `playwright-core`'s `normalizeWhiteSpace` collapses `\s+`, and JavaScript's `\s` includes `U+00A0`, so `getByRole({ name, exact: true })` folds both the page's name and the label you passed before comparing. Measured on a bare page on 2026-11-27: a button named `180\u00a0분 창` answers to that spelling AND to `180 분 창`, one match each, while an absent name still misses. **What actually produces `no button or link answers to ...` is a STALE name.** A step row's accessible name changes as boxes fill, because the unanswered count and the save marker are inside it, so a press that reuses a name read before the edit misses and the run then measures whatever a fresh load selected. Two units hit that in one round. Read the name again after anything that changes the row.

## A radio cannot be pressed

**`namedControl` QUERIES `button` AND `link` ONLY, SO A RADIO CANNOT BE
PRESSED.** Every press-first argument in this harness goes through it. Measured on
`/loadings`, where `fixtures/ax-names.mjs` gives the Job radios their real
names: `drive buttons` with `Job2 · 편집할 Job으로 고르기` comes back with
`no button or link answers to Job2 · 편집할 Job으로 고르기, so what follows is
the state a fresh load picks` in `problems`. **A unit reported this as a silent
`problems: []` and that half is wrong**: the miss is recorded and the verb exits
1. What you lose is the state, not the warning.

## A placement mark under another mark

**`drive click` FINDS A PLACEMENT MARK AND CANNOT ALWAYS PRESS ONE, AND THE
INTERCEPTOR IS ANOTHER MARK.** A mark is `<g tabindex="0" role="button"
class="loading-mark">`, so the name lookup works. Measured on the unit 238
Batch at 1440: `drive click` on `a · Job1 · 배치 수정` died in `locator.click:
Timeout 30000ms exceeded`, naming `<rect x="-12" y="-20" width="40" height="40"
fill="transparent">` from the group `d · Job2 · 배치 수정` as what `intercepts
pointer events`. A 40 mm pattern's extent box lies over the whole window, and
`fill="transparent"` is painted for hit-testing where `fill="none"` is not. The
topmost mark does press, and `d · Job2 · 배치 수정` came back `problems: []`
exit 0 -- **which proves nothing either**, because opening a placement's
parameters is a double click.
