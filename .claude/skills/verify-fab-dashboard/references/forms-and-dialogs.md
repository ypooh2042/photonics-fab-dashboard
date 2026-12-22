# Driving forms, uploads and dialogs

Read this when the task types, picks, uploads or saves, or when you cannot find where a form lives. How a name is matched is in [finding-and-pressing.md](finding-and-pressing.md).

- [`form` and `reveal`](#form-and-reveal)
- [Typing inside a dialog the save closes](#typing-inside-a-dialog-the-save-closes)
- [`upload`](#upload)
- [A box with no `name`](#a-box-with-no-name)
- [Where the forms and tables are](#where-the-forms-and-tables-are)

## `form` and `reveal`

`drive form` fills controls by name and clicks the submit button, so a signup is proven through the page rather than through the route behind it. A `<select>` is set by option value, a checkbox by `true` or `false`, a file input by a path on this machine, and a radio by the value of the member to check, because `page.fill` throws on all four. The radio arm is the one that made a whole form undrivable rather than one box: the new-chip form asks 의뢰 여부 as a group, so until it existed no verb here could complete that form at all, and the result's `selects` reports what every select on the page ended up holding and which option label that renders as. Its last argument, `reveal`, clicks every password toggle first, and its `inputTypes` then says whether the submit put them back. `drive reveal` drives one password field's eye and reports the input's type, its rendered masking, the focused element, the caret and the URL on each side of the click. Its last argument presses a button first, for a box that lives behind one rather than on the page.

## Typing inside a dialog the save closes

**An edit inside a dialog the save closes needs `drive colors`' `@fill`.** The
fill used to be fixed at second-to-last, which is right for a form behind a 추가
and wrong when the dialog's own 닫기 comes between the typing and the save: a run
of `pen,도포 단계 1 · 단계 수정,닫기,저장` filled after 닫기 had shut the dialog
and sat out 30 s on a box that was no longer there, so a unit that needed it
wrote its own probe. `fixtures/fill-point.sh` proves both arms and needs no
instance.

## `upload`

`drive upload` attaches a real file to a real file input and presses the form's
submit, which is the one thing `drive form` cannot do: `page.fill` throws on a
file input. It is how a layout gets into a scene at all, and
`fixtures/exposure-layer-scene.sh` depends on it. **A form that uploads on the
input's own change event has no submit to press**: pass `-` for the label there.
An unconditional click waited 30 s for a control that does not exist and failed
the scene after the upload it was trying to trigger had already happened, which
is measured in `drive.mjs`.

**`/layouts` is one of those, and the input is named `file` rather than
`gds`.** Picking the file IS the gesture there: `LayoutUpload.tsx` has no
`<form>` and no `type="submit"` at all, and its own docblock records why,
carrying the owner's instruction that deleted the button. Using the old
`[name="gds"]` costs 30 s and a sentence that reads like a defect in the branch:
`page.setInputFiles: Timeout 30000ms exceeded ... waiting for
locator('[name="gds"]')`. `fixtures/commission-scene.sh` has the live form, so
copy the call from there.

**This paragraph used to say that page carries a submit button again, named
`레이아웃 · 올리기`.** It does not. That string is the file input's own
`aria-label`, composed from two dictionary keys, so a run that waited for a
button by that name waited for something that was never a button. Unit 206 found
it while measuring `drive upload`, and `drive.mjs` now waits for the input's
`disabled` to clear when a scope has no submit. I confirmed it on 2026-12-14 by
reading the component: zero `<form>`, zero `type="submit"`, the name on line 99.
`/maintain-verification-skill` owns this skill; I fixed the one false sentence
rather than leaving a measured falsehood in a verification doc, since the cost
falls on the next delegate.

## A box with no `name`

**NO `<select>` ON `/loadings` CARRIES A `name`, AND THAT, NOT THE MODAL,
IS WHY ITS BOXES CANNOT BE DRIVEN.** `fillFields` addresses a control as
`[name="…"]`. Measured with the pattern preview open: the four selects on that
page report `name: null` and are named by `aria-label` alone (`Batch`,
`cassette`, `Window` inside the dialog and `Window` on the page behind it), so
`drive colors` given `{"Window":"B"}` died in `locator.evaluate: Timeout
30000ms exceeded ... waiting for locator('[name="Window"]')`. A unit read this
as `showModal()` hiding the box from the harness; the dialog is open and its
control is reachable, and `page.locator(".pattern-preview-dialog
select").selectOption("B")` moves it from a probe. **Two of the four answer to
one `aria-label`**, so a name-based driver could not tell them apart either.

## Where the forms and tables are

**`/slots` holds no slot form.** Press the date button
(`YYYY-MM-DD · <process>`) to open the day panel, and the form is behind
`YYYY-MM-DD · 공정 슬롯 열기` inside it. The submit is `공정 슬롯 열기`.

**And since D231 the day panel holds no pen either.** The card ends at the seat
figures, and `<process> · YYYY-MM-DD · 상세 정보` goes to `/slots/<slot id>`,
where the pen, the can, the deferral, the commission list and the Job builder
all are. The pen there is still `<process> · YYYY-MM-DD · 수정` and its submit is
`<process> · YYYY-MM-DD · 저장`. `?slot=` is gone with the pen; a link that wants
one slot asks for the path. Measured by u212 on 2026-12-14.

**`/slots` opens on the day you ask for, so no procedure needs a month-stepping prelude.** `slots/page.tsx` reads a `?day=YYYY-MM-DD` parameter and `SlotMonth` opens `monthKeyOf(openDate ?? today)`, so `GET /slots?day=2026-12-09` lands on December with that day selected. D163 recorded the opposite and was written before the parameter existed. What is still missing is an initial month pulled from the slots themselves, which is D207's remaining half and is in the app rather than here.

**`etch_chemistry` is not on `/admin/catalog`.** Its role is `recipe`, so it
is on `?tab=recipe`, and its pen answers to `식각 레시피 · <entry> · 항목 수정`
rather than to anything naming 식각 약품.

**The timetable table is `slot_timetable_schedules` and its key column is
`timetable_key`.** There is no `slot_timetables` and no `step_type` on it.
