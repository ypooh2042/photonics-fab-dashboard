# Booking a step into a slot

A designer picks one of their flow steps, picks a slot an operator opened, and reads at once whether their layout meets that slot's requirements and whether the exposure fits the time the slot has left. A booking is refused when a rule fails or the estimate overruns, with the rule named and both numbers on screen. A booked step is operator-guaranteed, which the editor draws as a band down the run of booked steps and which is derived from the booking row on every load. **The slot's requirements are checked here and nowhere else.** Upload stays permissive, a layout that satisfies no slot is still a perfectly good layout, and a flow nobody books is bound by none of this.

## Sub-features

- `booking-preflight` answers the moment a slot is picked, before anything is committed. **From 87 "picked" means 확인 in the picker dialog and not every row a designer looks at.** Selecting a row inside the dialog expands its conditions and posts nothing; the panel, the preflight and the verdict only move when 확인 closes the dialog. A recipe that asserts a verdict after pressing a row will see none.
- `slot-picker-dialog` is where a designer chooses the window, and from 87 it is a native `<dialog>` rather than a run of cards down the panel. The list shows each window's date and 담당자 only; the row a designer selects expands to show the chip size, the beam current, the loading count, the remaining 가용시간, the operator's note and whether a layout has to satisfy anything. A window with no intake left for this request carries its reason on the row and is `aria-disabled`, never `disabled`, so **Playwright's actionability check reads it as not enabled and a plain `.click()` on it times out after 30 s**; dispatch the press from inside the page instead. Its scene is `fixtures/slot-picker-scene.sh`, on top of `commission-scene.sh`, which opens six windows and then spends four of them so the list has a row of every kind.
- `booking-requirements` checks the slot's requirement set against the layout's **measured** per-layer area and bounding box, and against nothing a person typed.
- `booking-estimate` prices an exposure from that measured area and the step's dose, and refuses a booking that exceeds the slot's remaining minutes.
- `exposure-doses` is the designer's own half of that price: how many doses the step writes and which of the layout's layers each one writes, as `exposures: [{doseUcCm2, layers?}]`. **A step names one dose per group of layers and not one dose per step.** Unit 98 gave each layer a dose of its own, unit D read the owner's `1개 dose에 여러 개 레이어를 지정하는 식으로 가야 함` as one dose per step and took the second dose away, and unit H put it back the way round the sentence means: `전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어 지정해주는 식으로`. One e-beam loading writes fine gratings at one dose and coarse pads at another, so the minutes are a sum over the groups of that group's area times that group's dose. **One layer may be in several groups and is written once at each** (`똑같은 레이어 여러 번 다른 도즈로 노광할 수 있도록`, unit 336), so a dose test is one step and its minutes carry every write; the card names such layers under the doses and the layer dialog says beside a row which other doses write it. **A group that states no layers writes every pattern layer, whatever the other groups name**, which is what every row written before the field means, and any number of groups may omit it. The card's + opens a dose on the first pattern layer no dose writes yet, and once every one is written, on the last dose's own layers. **The slot's requirement set wins and a choice may only narrow it**, so a designer naming layer 99 or layer 100 gets neither and cannot buy themselves the field blocks' 225 mm². **A choice can only hold the price down; a second dose can push it up.** Its scene is `fixtures/exposure-layer-scene.sh` on `fixtures/make-exposure-layer-gds.py`, which exists because every file `make-booking-gds.py` writes has one pattern layer and one layer cannot tell a choice from its absence, and its control is driven by `fixtures/exposure-group-probe.mjs`.
- `photolitho-exposure-layers` is the layer card on the other lithography, from unit D: 전자빔리소그래피와 마찬가지로 노광할 레이어를 선택할 수 있도록 함. **One dose per step there and the card is now its alone**, because 포토리소그래피의 경우 단일 dose만 선택되므로 여러 레이어를 선택할 수 있도록 하되 1개 도즈만이 단일 스텝에 적용되도록 함: one flood of light through one mask is one dose, so a photolitho step keeps its single `exposureMjCm2` in mJ/cm² outside the card and its flat `exposedLayers` list inside it. What it shares with the e-beam card is the layer rows and nothing else. Its boxes are `exposedLayer<n>` with no group prefix, and `fixtures/exposure-layer-probe.mjs` is its probe. No window runs a photolitho step, so its choice is a record of intent and prices nothing.
- `develop-time-beside-the-developer` puts `developS` in the same row as the developer's own catalog box, on both lithographies. 현상액 시간 조건은 현상액 오른쪽에 오게 하는게 맞음. The pairing is a table in `apps/web/lib/beta/flow-fields.ts` keyed on the catalog, not a case in a component, and the parameter pack drops whatever a catalog box has taken, so the field is drawn exactly once.
- `booking-step-type` allows only a step whose type the slot runs.
- `booking-double` refuses a second booking of one subject, in the column rather than only in code. From 0010 a subject is a standalone step or a commission, and the uniqueness sits on whichever column the row names.
- `booking-freeze` refuses a rewrite or a delete of a booked step, so a reservation cannot describe a recipe that is gone.
- `booking-band` draws one rule per block with one label per band, derived and never stored. 0010 replaced the run with the block and stopped two adjacent bookings merging into one rule, which said they were one promise when they were two.
- `slot-close-keeps-bookings` keeps a closed slot's bookings and refuses new ones; `slot-edit-keeps-bookings` refuses an edit that contradicts one. From 85 that is three facts and not two: the window's length, its step type, and the loading count the bookings were seated against.
- `booking-seats` is the second thing an e-beam window rations and has its own file, `features/loading-seats.md`. A window hands out minutes **and** seats, the two are independent ceilings, and one verdict can carry both refusals.

## How to get to it (user POV)

A designer signs in, uploads a GDS, makes a chip pointing at it and says the facility runs its electron beam, adds a commission and fills in a dose on its exposure member. From 0010 an e-beam window takes a commission and not a standalone step, so `features/commissions.md` owns that half and this file covers what the gate then checks. They open the chip at `/chips/<id>` and select the step in the rail. The detail pane's booking panel names the window they have chosen, or says they have chosen none, and 슬롯 고르기 opens the dialog that lists every open slot this subject can go into. They press a row to read its conditions and 확인 to settle on it. The verdict then lands under the panel, and if it is clear, one control books it.

## Driving it with control-fab

Preconditions:

- `control-fab doctor` reports `own password 200`.
- The analyzer answers: `curl -s http://127.0.0.1:8003/health` is `{"ok":true}`.
- The GDS fixtures exist. Build them with the analyzer's own interpreter, which is the one that has klayout:
  `services/gds-analyzer/venv/bin/python .claude/skills/verify-fab-dashboard/fixtures/make-booking-gds.py $FAB_VERIFY_DIR/gds`
  It prints each file's pattern and marker extent, area and centre, **per layer**, so every number this recipe asserts is known by construction. Nothing is copied out of `data/legacy/gds-uploads/`: those filenames carry real login ids and this repo is public.
- The scene exists. `.claude/skills/verify-fab-dashboard/fixtures/booking-scene.sh` builds it entirely through the real HTTP surface. Re-run it after every `control-fab start`, which rebuilds the database and takes the scene with it.

- **The preflight answers on selection.** `control-fab drive colors $BASE/chips/<id> '{"facts":".slot-facts","ok":".book-ok"}' "슬롯 고르기,<slot row name>,확인" - $JAR light`. The text carries `조건을 모두 만족합니다.`, `예상 노광 시간 21 분`, `남은 가용시간 180 분`, `측정 면적 1.480 mm²`, `노광 레이어 1` and, since D130, `도즈 300 µC/cm²`. `problems` is empty.

  **THE SLOT IS A DIALOG AND THIS LINE USED TO FILL A FIELD.** It read `'{"bookSlot":"1"}'`, which was the inline combobox the picker replaced, and the call now dies in `locator.evaluate: Timeout 30000ms exceeded ... waiting for locator('[name="bookSlot"]')` after 30 s, which reads like the panel having broken. The run is three presses instead: open the dialog, press the window's own row, press 확인. A row's accessible name is its facts spelt whole, `2026-12-11 · 담당자 없음` on the scene's roomy window.

  **ONCE A SLOT IS CHOSEN THE BUTTON IS `슬롯 다시 고르기`,** so a second pick on the same page load presses that name. The card says `고른 슬롯은 아직 예약되지 않았습니다.` until the booking lands, and only a booked card carries `data-booked="true"` and the green line.

  **AND IT HAS TO BE A COMMISSION.** Measured, `slotIntake("ebeam_litho")` is `commission`, and `BookingPanel` offers a loose exposure no e-beam window at all, so a self-run chip's panel reads `이 공정을 돌리는 열린 슬롯이 없습니다.` and there is no 슬롯 고르기 to press. `booking-scene.sh`'s chips add a bare `add_step`, so none of chips 1 to 7 can reach this verdict; use `add_commission` as `commission-scene.sh` does.

  **AT 860px AND UNDER THE PRESS RUN NEEDS THE RAIL STEP FIRST.** `design-system.css` shows one pane there and `.flow-detail` is `display: none` until a step is picked, so every control of the panel is out of the accessibility tree and all three presses report `no button or link answers to …`. Press the step in the rail, then the three above.
- **A refusal with one place to put it right carries a button.** `lib/beta/booking-fix.ts` decides which. On a window that states a loading count, a commission whose prep step states no thickness offers `칩 준비 스텝 열기`, and one with no prep before its exposure offers `칩 준비 스텝 추가`, which puts the step at position 1. A chip with no layout offers `레이아웃 고르기`, and a missing dose or layer read from the coat or the etch offers `노광 스텝 열기`. A full or closed slot offers nothing but `슬롯 다시 고르기` above it. The panel starts over after any of these, so pick the slot again.
- **The estimate is the measured area.** `1.480 mm²` on screen is `1480000` in `layers_json`, which is what the generator drew. Read them against each other:
  `control-fab sql "SELECT l.original_filename, j.value->>'layer', j.value->>'area_um2' FROM layouts l, json_each(l.layers_json) j;"`
  The marker layer is excluded from both the area and the layer count, so `fits.gds` reads `1.480 mm²` and `1`, not `1.520 mm²` and `2`.
- **Each requirement, one chip each.** Chip 2 is `too-wide.gds` and reads `패턴이 패턴 영역 안에 들어가야 합니다 / 조건 15 mm · 측정값 16.4 mm`. Chip 3 is `off-centre.gds` and reads `패턴 중심이 원점에 있어야 합니다 / 조건 0 mm · 측정값 2 mm`. Chip 4 is `no-markers.gds`, and only an aligned exposure is asked about marks since 0060: with its exposure step set to 정렬 노광 it reads `정렬 노광인데 99번 레이어에 정렬 마크가 없습니다 / 조건 1 · 측정값 0`, and left at 일반 노광 it reads no marker line at all. Chip 5 is `markers-inside.gds`, whose marks sit at 6.05 mm inside the pattern square; nothing measures where marks sit any more, because marks are made and placed differently by different people and an aligned step carries the centres its designer typed, so chip 5 reads only what its pattern breaks.
- **The marker rule is a count and nothing else.** Measured by u290 on 2026-12-18 on `commission-scene.sh`'s chip 3 (`breaks-everything.gds`, no layer 99): as 일반 노광 its preflight checks were `pattern_extent` and `pattern_centre` alone, and after `fixtures/u290-align-step-probe.mjs align` switched it to 정렬 노광 the same preflight led with `{"rule":"marker_layer","unit":"count","required":1,"measured":0,"satisfied":false}`. A second commissioned chip on the same file left at 일반 노광 showed the panel's warning without the 99 line, read with the probe's `verdict` scene in both themes.
- **The full-window refusal shows both numbers.** Book one exposure into slot 2, which is 30 minutes long, then preflight another. 30 minus the 21 the first one took leaves 9, so the block reads `필요 21 분 · 남은 시간 9 분` and the select's own option shows `9 분`.
- **Remaining minutes are the window's length minus the sum.** `control-fab sql "SELECT duration_minutes FROM slots WHERE id=2;"` and `control-fab sql "SELECT COALESCE(SUM(reserved_minutes),0) FROM bookings WHERE slot_id=2;"`. The length is the only figure there is, and a window gives out every minute it is open for.
- **The doses the designer named, six verdicts off one file.** Run
  `make-exposure-layer-gds.py <the instance's gds dir>` then
  `exposure-layer-scene.sh`. The layout
  measures 1.480, 5.920 and 0.820 mm² on layers 1/0, 2/0 and 3/0, with layer 3
  deliberately 16.4 mm wide, plus 36.000 mm² of markers on 99/0; the merged file
  adds 225.000 mm² of field blocks on 100/0. Six chips differ only in what their
  exposure step says. Preflight each commission into slot 1, which is 180
  minutes at 5 nA, with
  `control-fab api POST /api/beta/bookings '{"type":"preflight","subject":{"kind":"commission","commissionId":<n>},"slotId":1}'`
  or by driving the panel with `exposure-group-probe.mjs verdict`:
  chip 1 names one dose and no layers, reads `8.220 mm²`, `3`, `102 분` and a
  `requirements_unmet` **warning** on `pattern_extent` at
  `조건 15 mm · 측정값 16.4 mm`, which from `91ba15e` still offers 이 슬롯에 예약;
  chip 2 names one dose of 300 over 1/0 and 2/0 and reads `7.400 mm²`, `2`,
  `92 분` and clears, because the extent rule judges the chosen layers;
  chip 3 names **two** doses, 1200 over 1/0 and 300 over 2/0, and reads the same
  `7.400 mm²` and `2` with `146 분`;
  chip 4 names only 100/0 on the merged file and gets no reservation at all,
  refused by `no_exposed_layer`;
  chip 5 is chip 3 flattened to its hotter dose and reads `358 분`, refused by
  `over_capacity` at `필요 358 분 · 남은 가용시간 180 분`;
  chip 6 names 1200 over 1/0 and a second dose of 300 with no layers, which
  writes all three layers, 1/0 a second time: `9.700 mm²`, `4`, `173 분`, with the
  extent warning that layer 3 brings with it.
  **The three to read together are chips 2, 3 and 5.** Same file, same two
  layers, same area, same layer count: 92 minutes at one dose of 300, 358 at one
  dose of 1200, and 146 for the two of them in one step. No single dose over the
  whole area reaches 146, which is the whole content of several doses per step.
- **The arithmetic, by hand, on chip 3.** Charge is area times dose, summed over
  the groups: 1 480 000 µm² × 1200 µC/cm² = 1.776e9 and
  5 920 000 µm² × 300 µC/cm² = 1.776e9, which is 3.552e9 µm² µC/cm², and
  × 1e-8 = 35.52 µC. Time is charge over current, and slot 1 runs at
  5 nA = 0.005 µA, so the write takes 35.52 / 0.005 = 7104 s. Overhead is 120 s
  of calibration plus 30 s per dose that writes, because a dose is a Job (u343;
  it was per layer), 180 s for two. That is
  `calculatedSeconds` 7284 and `maxSeconds` 7104 × 1.2 + 180 = 8704.8, so
  `reservedMinutes` is ⌈8704.8 / 60⌉ = 146. The page answers exactly that.
  **If they disagree, the code is wrong and not the arithmetic.** Chip 1's
  single group is the same sum with one term: 8 220 000 × 300 × 1e-8 = 24.66 µC,
  4932 s of writing, 150 s of overhead for one dose, ⌈6068.4 / 60⌉ = 102.
- **The card is not in `drive buttons`.** Every control on it is an `AddButton`
  or an icon button, which is a glyph, so each prints as `""`; press one by its
  accessible name. They are `노광 도즈 · 도즈 추가` for a dose,
  `도즈 <n> · 도즈 빼기` to take one away and `도즈 <n> · 노광 레이어 고르기` for
  the pen that opens its layer dialog. **The group
  number is in every one of them**, because eight groups' worth of controls all
  answering to one name is a form nothing can drive.
- **The boxes are named per group too.** A group's dose is `doseUcCm2<n>`, which
  is what `drive fields` and every probe key on. The ticks inside the dialog are
  `exposureLayer<layer>/<datatype>`.
- **The rail summary joins the layers with ` + ` and the groups with ` · `, and
  that is load-bearing for this harness, not a style choice.** A rail row's
  accessible name carries the step's values, and every verb that takes a run of
  controls to press separates them with commas, so a summary joined with `, `
  makes the row unclickable: measured, a press on
  `2 전자빔리소그래피 · 300 · 1/0, 2/0` waited out its 30 s on
  `2 전자빔리소그래피 · 300 · 1/0`. **`drive.mjs` also truncates a computed name
  at 60 characters**, so a filled-in exposure's row cannot be clicked by exact
  name at all: match the row head by regex, as `exposure-group-probe.mjs` does,
  or use chip 8, whose exposure is its first step and is what a fresh load
  opens. Measured on the two-group card: the row is
  `2 전자빔리소그래피 · 1200 µC/cm² 1/0 · 300 µC/cm² 2/0 · 일반 노광`.
- **Autosave carries the card, and `fixtures/exposure-group-probe.mjs` is what
  drives it.** No scene of `autosave-probe.mjs` reaches these boxes, because
  that probe types into a field name written into it and these only exist after
  a glyph is pressed. Its `set` scene drives the card to a spec such as
  `1200:1/0;300:2/0`, adding and removing groups and layers and typing each dose
  key by key; `addgroup` presses the add once and types one dose; `delete`
  removes one group; `cap` presses the add until the control stops; `read`
  reports the card as it stands; `verdict` and `book` open the slot dialog.
  Measured, each counted at the network: adding a group and typing its dose is
  **one** write and deleting a group is **one** write, and the row reads back
  `{"exposures":[{"doseUcCm2":1200,"layers":[{"layer":1,"datatype":0}]},{"doseUcCm2":300,"layers":[{"layer":2,"datatype":0}]},{"doseUcCm2":600,"layers":[{"layer":3,"datatype":0}]}]}`
  and then without the third group again.
- **A group with no dose typed holds the save rather than posting it.** With no
  recipe to answer for the dose, the add glyph opens a group with an empty dose
  box, and the card then reads `도즈마다 값을 적어야 합니다.` with **zero** writes
  at the network until the dose is typed.
- **One layer in several doses is stored and priced once per dose.** Drive it
  with `exposure-group-probe.mjs set … "1200:1/0;300:1/0+2/0"`: `dialogs` shows
  every layer offered to both groups and `도즈 1에서도 노광` beside 1/0 in the
  second, and the card's line reads `여러 도즈로 노광하는 레이어: 1/0 (도즈 1, 도즈
  2)`.
- **The eighth group is the last.** `MAX_LIST_ENTRIES` is 8, so a `set_step`
  with nine groups answers 400 and one with eight answers 200. On a card already
  holding eight the add glyph is not offered at all, and that is the only thing
  that takes it away.
- **A booked exposure's doses are NOT frozen, and this entry used to say they
  were.** `assertStepUnbooked` covered them while a booking froze the figures it
  was priced from; `의뢰 슬롯을 예약하면 왜 파라미터 수정을 못하게 하는지
  모르겠음. 파라미터 수정은 가능하게 해야함` ended that. Book a commission into
  slot 1 and `set_step` a hotter dose: it answers `200`, the row holds the new
  groups, `bookings.reserved_minutes` does not move, and the panel grows the
  outgrown box the entry below describes. Measured on chip 3 after unit H:
  booked at `146 분`, dose raised from 1200 to 6000 on one of its two groups,
  panel reads `확보한 시간 146 분 · 지금 조건 430 분`.
- **A step with no dose.** Step 8 of chip 1 names no exposure group at all, which is a state U4 allows on purpose and is what a step nobody has costed holds. The block reads `노광량을 적지 않아 예상 시간을 낼 수 없습니다. 아래 스텝에 적어 주세요.` and names `스텝 8`. Fill the dose through the editor and the same pairing clears.
- **Double booking.** A booked step's panel offers no slot box at all, so drive the route: `control-fab api POST /api/beta/bookings '{"type":"book","subject":{"kind":"step","stepId":<booked>},"slotId":2}'` answers `{"error":{"code":"booking_refused","blocks":1}}` with `409`, and the row count for that step stays `1`.
- **A booked step is not frozen, and the panel says what an edit cost.** Every control in `.flow-detail-inner` stays enterable except a commissioned exposure's `빔 전류`, which the slot fixes. `set_step` on a booked step answers `200`. Raise the dose far enough and the booked panel grows a `.notice-warn.book-block` reading `예약한 뒤에 조건이 바뀌어서, 확보한 시간이 지금 조건에는 모자랍니다.` over `확보한 시간 21 분 · 지금 조건 536 분`, and `/slots/holdings/<id>` carries the same box for the operator. Put the value back and the box goes. Empty the dose and the box reads `지금 조건으로는 노광 시간을 계산할 수 없습니다.` instead. `bookings.reserved_minutes` never moves: only the facility moves a reservation. `fixtures/booked-edit-probe.mjs` drives all of it through the page, because `drive fields` cannot see whether a box is enterable and `page.fill` does not exercise the debounce.
- **The band is derived.** `control-fab drive frame` cannot see it; read the rows. Each `.step-row` carries `data-band` of `start`, `middle`, `end` or `only`, with the leading-edge rule at `rgb(43, 122, 75)` in light and `rgb(95, 189, 138)` in dark, and `.band-label` on the first row of each run only. Booking steps 4, 5 and 7 gives one run over 4 and 5 and a second over 7 alone, with step 6 unbanded between them. Cancel the booking and the band is gone on the next load, with no column on `flow_steps` having changed.
- **Closing keeps the bookings.** As the operator, `{"type":"close","slotId":1}` succeeds with three bookings in the slot and all three survive. The designer's band stays and the panel reads `슬롯은 닫혔고 예약은 그대로 남아 있습니다.`, and the closed slot leaves the select.
- **Editing may not contradict one.** The schedule is its own object and from 0023 it carries one number, so the cutting edit is the command `{"type":"edit","slotId":1,"stepType":"ebeam_litho","schedule":{"kind":"rationed","onDate":"<day>","durationMinutes":30},"beamCurrentNa":5,"operatorMemo":null,"requirementSet":"kanc_ebeam_v1"}`. Against the 63 minutes three exposures booked it answers `{"error":{"code":"slot_edit_breaks_bookings","durationMinutes":30,"bookedMinutes":63}}`. Changing the step type answers the same code. Moving the window succeeds, because a shifted session is a real thing and is what a slot's times are for. Edit takes the same shape as open on purpose, so an edit cannot reach a state opening could not.
- **An unbooked flow is bound by none of it.** Chip 6 is `breaks-everything.gds`, 40 mm wide and 9 mm off the origin with no markers. `control-fab api POST /api/beta/flows '{"type":"set_step",...}'` on its step succeeds, and `control-fab sql "SELECT COUNT(*) FROM bookings b LEFT JOIN flow_steps s ON s.id=b.flow_step_id LEFT JOIN commissions m ON m.id=b.commission_id WHERE COALESCE(s.chip_id, m.chip_id)=6;"` is `0`. This is the program's premise and not a corner case.

## Gotchas

- **A rail row's accessible name is not what `drive buttons` prints.** `drive buttons` reads text content and gives `4전자빔리소그래피 · 300 µC/cm² · 일반 노광`; the name `getByRole` matches is `4 전자빔리소그래피 · 300 µC/cm² · 일반 노광`, with a space after the position. A booked commission changes two handles. The band label goes on the first row of the run, behind that step's name, so the coating reads `2 레지스트 도포 · 슬롯 예약됨 · …`; and the exposure's row prints the slot's current, whatever the step stored, as in `3 전자빔리소그래피 · 300 µC/cm² · 5 nA · 일반 노광`. Every later command has to use the new names.
- **`drive colors` needs two click labels to read a verdict without committing.** It fills the fields *between* the openers and the last label, so a single label fills before the click rather than after. Passing the same step row twice selects it, then fills, then re-selects it, which is harmless because the panel's state is keyed on the step and survives.
- **That trick does not work at 400.** The first click flips `.flow-shell` to `data-pane="detail"`, which hides the rail, so the second press of the same rail label can never land. Drive that one case with a short Playwright script instead.
- **`drive colors` takes a width, but it is the eighth argument and was added late.** Without it the verb opened every page at the default width while still writing whatever `out` was called: a refusal shot named 400 came out byte-identical to the one named 1440, and only comparing the two file sizes said so.
- **`control-fab start` rebuilds the database.** Every rebuild to pick up a code change destroys the scene. Re-run `booking-scene.sh`.
- **`seed-admin` needs the account to exist first.** It installs the office on a user row; it does not create one. Sign the admin up through `/api/beta/account/signup` before calling it.
- **Filling a parameter box changes the rail label it is in.** The rail summarises a step's values, so filling a dose renames the row from `8 전자빔리소그래피 · 일반 노광` to `8 전자빔리소그래피 · 300 µC/cm² · 일반 노광`, and a later click on the old label times out. Since unit 173 the name carries the debt badge in front of that summary as well, so both spellings gain a `· <k> 칸 미입력` until every box the step owes is answered. Read the whole name off `drive buttons`.
- **The estimate is shown even when a rule failed.** That is deliberate, so a designer learns what the exposure would cost while they fix the layout, but it means a refused screen still carries a minutes figure and should not be read as a pass.
