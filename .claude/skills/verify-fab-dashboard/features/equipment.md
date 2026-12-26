# The machine registry

`/equipment` is a tab per process group in the order `EQUIPMENT_GROUPS`
gives (lib/beta/equipment-groups.ts), measurement last, and the open tab's
machines as a row of cards (u327, below). A group with no machine has no tab.
`/equipment/<id>` is one machine: 사진 beside the facts, which are 공정,
보유 기관 and 상태, then one fact per catalog its 공정 lists (slice 2b,
below), 식각 가능 물질 on an etch machine, 대응 가능 사이즈 and 대응 가능 기판
(0069, below) and 증착 방식 on a metal deposition machine. Then 스펙 and 정보,
then 식각 실측 on an etch machine (u323, below), then 사용 이력 (slice 3, below). The h1's line ends with the `공정 장비 알아보는 법`
button, right of the `+`, which opens a popup of four registry links (0069, below). Every signed-in account reads both. Every write is for a holder of 공정 운영 권한 or the site admin, and the page
offers a control only when the route would accept it.

## Preconditions

- `control-fab start --build` on your own port, then
  `fixtures/equipment-scene.sh`. It signs up an admin (id 1), an operator (id 2,
  granted through `/api/beta/admin/accounts/2/command`) and a designer (id 3),
  and leaves the jar signed in as the operator.
- A photo is any PNG, JPEG or WebP under 4 MiB on this machine. The cap and the
  sniffing are the catalog picture's (lib/beta/catalog-files.ts).

## Driving it

- **Add.** The + beside the h1 is named `공정 장비 · 장비 추가`. Each spec row is
  added with `스펙 · 추가`, and its boxes are named `specItem<n>`,
  `specValue<n>` and `specMain<n>` (카드에 표시, a checkbox). A saved machine
  opens its own 공정's tab. The other boxes are `group`, `name`, `institution` and `info`.
  `drive colors` fills before the last press:

  ```
  control-fab drive colors $BASE/equipment '[".state-badge"]' \
    "공정 장비 · 장비 추가,스펙 · 추가,저장" - $JAR light \
    '{"group":"measurement","name":"Alpha-Step","institution":"Fab B","specItem1":"측정 범위","specValue1":"최대 1 mm"}'
  control-fab sql "SELECT group_key, name, institution, spec_json, created_by_user_id FROM equipment"
  ```

  A row with one half filled answers `스펙의 항목과 값을 모두 입력하세요.` in the
  dialog and writes nothing. The same machine again (same group, name and
  institution, case aside) answers `equipment_exists`. Both refusals print their
  4xx in `problems` as a console line; that line is the refusal being driven.
- **Edit.** The pen on the detail page is `<name> · 수정` and opens the same
  dialog, prefilled.
- **Photo.** Picking the file is the upload: `drive upload <detail url> file
  <path> - <out> $JAR`. The + is `<name> · 사진 올리기`, or `· 사진 바꾸기` once
  there is one; the can beside it is `<name> · 사진 삭제`. Read back
  `equipment_photos` and `ls $DIR/data/equipment/`: a replacement leaves exactly
  one file.
- **사용법 PDF (u328, 0072).** One per machine, on the facts' line under 상태:
  the size, a download glyph named `<name> · 사용법 PDF 내려받기`, and for an
  editor the same + and can as the photo's, on an input named `manual`. A
  reader sees no line where there is no manual, and the cards never mention it.
  The route is `/api/beta/equipment/<id>/manual`; GET is an attachment for any
  account, under the uploaded name. Not a PDF answers
  `equipment_manual_unreadable` (400), over 64 MiB
  `equipment_manual_too_large` (413). The bytes are `m<id>-<sha16>.pdf` beside
  the photos. After both scenes, `fixtures/u328-equipment-manual-probe.mjs
  [shot dir]` drives all of it with a generated 40 MB file and exits 1 on any
  miss.
- **Status.** `<name> · 상태 변경` opens a dialog; the radio is `status`
  (`available` or `unavailable`) and the reason box is `reason`, which appears
  only for 사용 불가:

  ```
  control-fab drive colors $BASE/equipment/1 '[".state-badge"]' \
    "ICP-RIE · 상태 변경,저장" - $JAR light '{"status":"unavailable","reason":"RF 매칭 불량"}'
  control-fab sql "SELECT status, status_reason, status_changed_by_user_id, status_changed_at FROM equipment WHERE id=1"
  ```

  Back to `available` clears the reason and keeps the changer and the time.
- **Delete.** `<name> · 삭제` shows a warning about permanent removal of
  machine details, the photo and the PDF manual. `<name> · 삭제 확인` deletes and
  returns to the list with the machine's tab open. The photo and manual rows cascade and their files are unlinked.
  A machine any flow step names, as its 장비 or as its 측정 장비, is refused
  with `equipment_in_use` (409): the
  page reads `공정 플로우에서 쓰는 장비는 삭제할 수 없습니다.` and the row stays.
  Measured at u306 on a step born holding the lab's only e-beam machine.
- **Moving a used machine.** Saving the edit dialog with another 공정 for a
  machine a flow step names (either column) is refused with
  `equipment_group_in_use` (409),
  `공정 플로우에서 쓰는 장비는 다른 공정으로 옮길 수 없습니다.`, and the group
  stays. A rename within the same 공정 still saves. Without this the step would
  hold a machine its own save then refuses, and its autosave would fail.
- **A designer.** `control-fab account-login designer_u305 DesignPass_123`.
  `drive buttons` on the list shows the tabs, the machine links and no +; on a detail page
  it shows only `공정 장비로 돌아가기`. A direct `control-fab api POST
  /api/beta/equipment ...` answers `403 forbidden`. `GET
  /api/beta/equipment/<id>/photo` answers 200 with the sniffed type.

## What each shot proves

- The list at 1440 light and dark and at 400: tabs in registry order, the
  사용 불가 badge in the danger tone with its reason under it, `overflow` equal.
- A detail at 1440 light and dark and at 400: the photo beside the facts at
  1440 and above them at 400, the 스펙 table, 정보 with its line breaks, and
  사용 불가 with its reason on a separate line above the changer and time. At 400 the time wraps whole
  (`.equipment-when`).
- The add and edit dialog: a spec row is one line at 1440 in the 42rem dialog.
- The status dialog in both themes.

## The tabs and the cards (u327)

`fixtures/u327-equipment-gallery-scene.sh`, after `equipment-scene.sh`, fills
every tab and puts seven machines in 식각: a landscape photo, a portrait one, one
사용 불가, one with nothing filled in. `fixtures/u327-equipment-gallery-probe.mjs
<shot dir>` then checks everything below and exits 1 on a miss.

- **The tabs.** `nav.equipment-tabs` (공정별 장비), one link per group to
  `?tab=<group key>`, named `식각 7`, `aria-current="page"` on the open one. An
  absent, unknown or empty key opens the first. All nine are on screen at every
  width: one row at 1440, two at 768, three at 400.
- **The card.** Photo cropped to 8 by 5, or the pictogram over 사진 없음, then the
  name, institution, badges, the reason when 사용 불가, 증착 가능 금속 on a metal
  deposition machine or 식각 가능 물질 on an etch machine (u330), 대응 가능 사이즈,
  대응 가능 기판 (지정 안 함), then the spec rows marked 카드에 표시. The name is
  the only link and its `::after` covers the card, so a press anywhere opens the
  machine.
- **What it works on (u330).** `worksOnFacts` words 증착 가능 금속 (the `metal`
  links, a retired one included, never a deposition recipe) and 식각 가능 물질 for
  the card and the machine's page alike, 지정 안 함 where nobody ticked any.
  `fixtures/u330-works-on-probe.mjs [shot dir]`, after `equipment-scene.sh`
  alone, adds its machines, ticks a metal and a material in the dialog, reads
  them off the cards and exits 1 on any miss.
- **The arrows.** `공정 장비 · 이전` and `공정 장비 · 다음`, from `useStripPlace`,
  which 내 레이아웃 also uses. Each exists while its direction travels. Unlike
  that shelf, a wheel and a finger move this row.
- **카드에 표시.** `specMain<n>`, at most four. An unticked box is disabled once
  four are ticked, and a new row starts ticked while fewer are. A fifth sent to
  the route answers `invalid_input` naming `spec` (400). A row stored before the
  box existed reads as unticked, so an older machine's card shows no spec row
  until somebody ticks one.
- **The photo's cache.** `GET .../photo?v=<version>` answers `private,
  max-age=31536000, immutable` for the stored photo's version and `private,
  no-store` for any other address.

## On a flow step (slice 2a)

A step whose type is a group in `EQUIPMENT_GROUPS` gets a 장비 box first in its
pane: a `<select>` named `equipment`, 선택 안 함 plus every machine of that group
as `이름 · 보유 기관`, with `· 사용 불가` on a machine that is. 표면 세정, 레지스트
도포 and 칩 준비 draw no box. Picking a 사용 불가 machine saves and puts
`사용 불가 · <사유>` under the box in `.fact-warn`.

- **Prefill.** A step is born holding its group's only machine, available or
  not, through `add_step`, `add_commission` and `generate_flow`. 기타 공정 never
  prefills. Read back `SELECT step_type, equipment_id FROM flow_steps`.
- **Pick.** `drive colors <base>/chips/<id> '{"warn":".fact-warn"}'
  "<etch row>,<another row>" - <jar> light '{"equipment":"<id>"}' 1440`. The
  second label is another row on purpose: the box's change adds the unsaved
  marker to the etch row's name, so naming it twice misses, and pressing any row
  flushes the edit. `{"equipment":""}` is 선택 안 함.
- **Where the name shows.** The rail row's summary and the slot holdings page's
  step facts lead with the machine's name.

## What a machine can run (slice 2b, 0064)

`equipment_capabilities` links a machine to catalog options, and
`equipment.deposition_method` is 증착 방식. Which catalogs a group lists is
`lists` in lib/beta/equipment-groups.ts: e-beam `ebeam_recipe`, etch
`etch_chemistry` (its films became 식각 가능 물질 at 0069, below), CVD `film`, photo `photo_recipe`, metal
`deposition_recipe` and `metal`, CMP `polish_recipe`, the rest none. A recipe
link pins the recipe to the machine (a recipe nobody links is generic); a
material link is a material the machine supports (to the fit check, none linked
is no restriction). With nothing linked a recipe catalog reads `없음`
(`전용 레시피 · 없음`), a film catalog `제한 없음` and the metals `지정 안 함`.

- **The detail page.** One `dt`/`dd` per listed catalog: `전용 레시피` for the
  recipe catalog, `증착 가능 금속` for the metals, the catalog label otherwise,
  and the linked names, or the words above with none.
  A metal machine adds `증착 방식`, its label or `지정 안 함`.
- **The dialog.** One group of ticks per listed catalog under its caption, each
  box named `capability<option id>` and filled with `"true"`; a metal machine
  adds the `method` select (`""`, `ebeam`, `sputter`). The ticks appear once
  `group` is set, so fill `group` first:

  ```
  control-fab drive colors $BASE/equipment '[".state-badge"]' \
    "공정 장비 · 장비 추가,저장" - $JAR light \
    '{"group":"etch","name":"RIE A","institution":"Fab A","capability3":"true"}'
  control-fab sql "SELECT equipment_id, option_id FROM equipment_capabilities"
  ```

  A save sends only the selected group's catalogs, so a move drops the old
  group's links. The route refuses a link outside the group's catalogs, a
  missing option, a newly linked retired option and a method on a non-metal
  machine, each `invalid_input` (400) naming `capabilities` or `method`. A
  retired option already linked has no box and stays linked.
- **The pane.** Under the 장비 box, one `.fact-warn` line per mismatch
  (lib/beta/equipment-fit.ts): `이 장비 전용 레시피가 아닙니다`,
  `이 장비가 지원하지 않는 <catalog>: <name>`,
  `증착 방식이 다릅니다: 장비 <x> · 레시피 <y>`. A machine that would mismatch
  says `· 맞지 않음` on its option. Nothing refuses the save.
- **An etch machine's 식각 가능 물질 are checked against the step's 식각 대상
  막 and never its hard mask (0069).** The etch step's materials `film` box is
  its hard mask; what it removes is the parameter `targetFilm`, the
  `param_targetFilm` select drawn right after `material_etch_chemistry`. It
  offers the names a machine's own ticks do, plus any an etch machine holds
  beyond them (`etchTargetMaterials`, lib/beta/etch-target-film.ts), then
  `기타(직접입력)`, whose free box is `param_targetFilm_typed`. **Pick it by label**:
  a material's option value is a negative place on the list. The row stores the
  name, `{"kind":"typed","text":"Si3N4"}`, with no 목록에 없음 mark anywhere it is
  read; a stored `SiN` shows as `Si3N4`. An older `listed` film shows its label
  and saves back unchanged. `mismatchesOf` compares the name with the machine's
  materials by `etchesTarget` (lib/beta/equipment-facts.ts): the target as a
  whole or any one of its words must be a listed material by `sameMaterial`
  (NFKC, spaces dropped, case folded, `SiN` is `Si3N4`), so `LP SiO2 500nm` fits
  `SiO2` and `Si` does not. A miss reads `이 장비가 지원하지 않는 식각 대상 막:
  <name>` and the machine's option says `· 맞지 않음`. Picking an etch recipe
  fills an empty `targetFilm` from the recipe's 식각 대상 (`etches`), under the
  list's name for it. The machine's 사용 이력 names the target after the recipe
  (`CF4 SiN etch · Si3N4`).
- **Sole-candidate fill.** Picking a recipe pinned to exactly one machine of the
  group fills an empty 장비 box; a picked machine is never replaced. Measured at
  u307: `material_etch_chemistry` 3 on an empty etch step saved `equipment_id` 1.

## A finished flow is each machine's 사용 이력 (slice 3, 0065)

`flow_steps.measured_equipment_id` names the measurement machine a step's
실측값 were read off. History is derived, never stored: `usageOf` in
lib/beta/equipment-usage.ts reads every step naming the machine in either
column whose chip has `completed_at`, newest first, dated
`COALESCE(flow_steps.completed_at, chips.completed_at)` as a lab day.

- **측정 장비.** Under a step's 실측 boxes, a `<select>` named
  `measuredEquipment`: 선택 안 함 plus every `measurement` machine, `· 사용 불가`
  on one that is, no prefill. Drawn only where the step offers 실측 boxes and
  they are open, or where the step already names a measuring machine (so one
  recorded on 칩 준비 or 전자빔 before u321 took their boxes away can still be
  cleared). A non-measurement id is refused `invalid_input` naming
  `measuredEquipmentId` (400), measured at u308.
- **The closing popup.** Pressing a dot that fills the spine or 완료 처리
  under a held one (listing), or 공정 최종 완료 on the chip page, asks up to two questions in one
  `.slot-pick-dialog`. First `미입력 항목 확인`
  over `ol.completion-owed`, one item per step with an empty parameter, the
  same boxes as the rail's `칸 미입력` on the chip page, with 실측값 입력으로
  (다음 단계로 for equipment alone) and 나중에 하기. Then `측정한 실측값이 있으면 입력해 주세요.` with one
  `fieldset.completion-step` per step that has something to enter: a select
  named `equipment_<stepId>` where the step names no 장비 and its group holds a
  machine, opened at the one machine the step's choices fit (2b's check) or at
  선택 안 함; the empty 실측 boxes, named as on the pane; and
  `measuredEquipment` where the step names no 측정 장비. The last press is
  공정 최종 완료. A question with nothing in it is skipped, so a flow with
  nothing to enter closes from the first; with neither, the listing asks
  `공정을 최종 완료 처리할까요?` and the chip page closes on the press.
  `set_chip_completion` carries `fills: [{stepId, equipmentId?, actualParams?,
  measuredEquipmentId?}]`, `actualParams` being the step's whole measurement,
  written with the stamp. A fill over a stored machine or figure, another
  chip's step, a wrong-group machine or a figure out of range refuses the whole
  press, stamp included, and the popup stays up with what was typed.
- **The detail page.** `사용 이력` after the facts: one `.record` per use, the
  day as its name, `chip · owner · step` as its facts, then a `.step-sum` line
  of the machine's picks (recipe, film, metals, method on a metal machine) and
  one of `실측: ...`. An etch on its etcher adds `etchResultLine`'s line
  (`식각률 … · 레지스트 식각률 … · 선택비 …`, `≥` and `full etch` on a full
  etch). Every use with a step 메모 ends with `p.step-sum.equipment-usage-note`
  reading `메모 · <note>`, wrapped and never clipped. A measuring use has no
  picks line and no etch line. Empty reads `아직 사용 이력이 없습니다.` The chip
  is plain text.
- **Driving it.** Seed the machines through `/api/beta/equipment` (two etch,
  one pinning an `etch_chemistry` option; one e-beam; one SEM; two saws so the
  dicing step is born empty), sign in as the designer, then
  `fixtures/u308-equipment-history-probe.mjs <chip> <recipe id> <SEM id> <saw id> <shot dir>`.
  Measured at u308: e-beam prefilled 1, etch filled 2 by the pinned recipe,
  `measured_equipment_id` 4 and `{"durationS":182}` (the probe now types
  strip 후 단차 instead, since 식각 시간 is no longer a measured box), the dialog listing
  `3. 칩 다이싱` at 선택 안 함, and after 공정 최종 완료 the dicing step holding
  the picked saw and `chips.completed_at` stamped. 완료 되돌리기 empties every
  machine's 사용 이력 again.

## Who may run it and what it takes (0069, 0071)

`equipment.direct_use` (default 1), `equipment_sample_sizes` (`piece`, `4in`,
`6in`, `8in`, `12in`, any of them together), `equipment_substrates` (`glass`,
`sapphire`, `silicon`) and `equipment_etch_materials` (names, NOCASE). The
0069 migration sets `direct_use = 0` for institution `NNFC` and `L2K plus`, matched
exactly as stored, and drops every etch machine's film links.

- **The badges.** Beside the status, on the list and in `dd.equipment-status`:
  `span.state-badge[data-tone="ok"]` 사용 가능 or `[data-tone="danger"]` 사용
  불가, then `[data-tone="primary"]` 직접사용 가능 beside 사용 가능 on a
  direct-use machine. Nothing follows 사용 가능 on one that is not, or 사용 불가
  on any machine. Every `.state-badge` washes its own ink in at 10%
  (`color-mix` over `currentColor`), the flow head's 완료 included.
- **The dialog.** `directUse` (checkbox, `"true"`/`"false"`),
  `sampleSize:<size>` and `substrate:<kind>` checkboxes, and on an etch
  machine `etchMaterial:<name>` checkboxes offering the active substrates'
  `subMaterial`, `topMaterial` and SiO2 for a nonzero lower oxide, distinct by
  the fold, plus any name the machine already holds. Fill `group` first.

  ```
  control-fab drive colors $BASE/equipment/1 '[".state-badge"]' \
    "RIE A · 수정,저장" - $JAR light \
    '{"directUse":"false","sampleSize:piece":"true","sampleSize:8in":"true","substrate:glass":"true","substrate:silicon":"true","etchMaterial:Si":"true"}'
  control-fab sql "SELECT direct_use FROM equipment WHERE id=1"
  control-fab sql "SELECT * FROM equipment_sample_sizes; SELECT * FROM equipment_substrates; SELECT * FROM equipment_etch_materials"
  ```

  A material on a non-etch machine, or one longer than 60, answers
  `invalid_input` naming `etchMaterials`.
- **The detail page.** `식각 가능 물질` (names or 지정 안 함) on an etch machine,
  `대응 가능 사이즈` and `대응 가능 기판` as the labels or 지정 안 함.
- **The guide.** `공정 장비 알아보는 법` is a `button.text-link`; its popup holds
  four `a[target=_blank]` links: NNFC 보유장비 및 담당자, KANC 장비안내, 모아팹,
  ZEUS (국가연구시설장비 종합정보시스템), closed by `닫기`.
- **The layout rules link.** Under the heading on `/layouts`, `레이아웃 디자인
  규약` goes to `/slots/notices#layout-rules`, where
  `LayoutRulesDisclosure` opens itself and scrolls into view (`aria-expanded`
  reads `true`). The page draws no disclosure when the stored rules are empty.

## An etcher's 식각 실측 and the fit (u323)

`measuredEtches` in lib/beta/etch-records.ts reads every etch step with a
`stepHeightBeforeStripNm` or `stepHeightAfterStripNm` in `actual_params`, open
flows included, with its whole flow, through `etchMeasurementsOf`.
`etchFitGroupsOf` (lib/beta/etch-fit.ts) groups them by recipe and the film the
etch went into. With a 식각 대상 막 named, that is the nearest earlier CVD film
that is not the hard mask and whose name holds the material, else the
substrate's top layer when it is that material, else the name alone. An older
`listed` target finds the CVD of the same id. With none named, it is the nearest
earlier CVD film that is not the hard mask. The mask is the same stored answer,
or the same name word for word when either box was typed: `PE SiO2` typed is the
`PE SiO2` listed, and `LP SiO2 500nm` is another film. Failing those, it is the
substrate's top layer. The top layer is keyed by the substrate itself (a chip with no 칩 준비 step reads `chips.substrate`). Unknown film is
its own group.

- **The section.** Only on an etch machine with at least one measured etch:
  `h2` 식각 실측, a `.meta` note on what the fit leaves out, then per group an
  `h3` `<recipe> · <film>` (`<substrate> 최상층 (<topMaterial>)` for a
  substrate's layer, `막 모름` for none), `.equipment-etch-fit` lines
  `피팅 <r> nm/min[, 지연 <t0> s] (n=<k>) · 레시피 값 <v>` and
  `선택비 (<resist>) 피팅 <s> (n=<k>) · 레시피 값 <v>`, then a 13-column
  `table.equipment-etch-table` inside `.step-desc-scroll`. At 400px scroll
  to the end in both themes. The date stays at the left, opaque over the
  moving text. Columns 7–12 align right with tabular figures. 비고 reads
  `full etch`, `마스크 소진` or `계산 불가`; those rows stay out of the fit unless
  a person puts them in (u332, below).
- **The graph (u329).** Between a group's fit lines and its table, wherever a
  record has a time and a depth: `.etch-fit-graph`, depth (nm) against etch time (s) from 0,
  drawn on the server out of lib/beta/etch-fit-chart.ts. Filled points are in
  the fit; a record left out of it that has a time and a depth is
  `.etch-fit-left-out`, hollow, and only then is there a legend. The line runs
  from t0 to the last filled point and carries the rate, with the delay under it
  where it rounds to a second or more (u334); with nothing fitted
  (u332) there are points and axes and no line. Every point's `<title>`
  is `<flow> · <day> · <t> s · <depth> nm`. After `equipment-scene.sh`,
  `fixtures/u329-etch-fit-probe.mjs [shot dir]` seeds three groups, checks what
  the browser drew and exits 1 on a miss.
- **Choosing what the fit uses (u332, 0073).** For a reader who may edit
  equipment, `.etch-fit-press` lays a button over every point, named
  `<title> · 피팅에 쓴 기록` or `· 피팅에서 뺀 기록`. A press opens
  `.etch-fit-picked` under the plot: every record within 12px of the pressed
  mark, each with a checkbox `etchFit<step id>` 피팅에 넣기 that saves on the
  press. The same point again, or 닫기, closes it. The route is `POST
  /api/beta/flow-steps/<id>/etch-fit` `{included}`: 403 without the right, 400
  on a step that is not an etch or has no time and depth, 404 on no step. The
  row is `etch_fit_choices`, one per decided step. `isInFit` (etch-fit.ts) puts
  a choice above the automatic judgement; a full etch or cleared mask put in
  joins the rate and never the selectivity. 비고 adds `피팅 제외` or `피팅 포함`.
  After `equipment-scene.sh`, `fixtures/u332-etch-fit-choice-probe.mjs [shot
  dir]` drives all of it, the flow editor's 예상 식각 깊이 included, and exits 1
  on a miss.
- **The time for a depth (u335).** Under each graph with a fitted line, for
  every reader: `input[name="targetDepthNm"]` 목표 깊이 (nm), and an `output`
  reading `식각 시간 <t> s`, t = t0 + 60·depth / r in whole seconds. Outside the
  times of the records in the fit a line under it says so. Nothing is stored.
  The u332 probe types a depth and checks it follows the fit.
- **The fit.** Rate over kept records: depth = r·(t − t0) by least squares when
  they span two or more times, else Σ A·t / Σ t² (t0 = 0); a negative t0 or a
  non-positive slope refits through the origin. Selectivity per mask material:
  Σ A / Σ consumed over eroded, uncleared masks.
- **The prediction.** The flow editor gets `labEtchFits()` from every machine;
  `fitFor` matches the selected etch's recipe and film, and with a fit of
  n ≥ 1 the 예상 식각 깊이 card prints `<depth> · 실측 피팅 <n>건` and
  `r × (t − t0) / 60 = d`, else `레시피 값`. The consumed-mask line names the
  selectivity and its source. `PREDICT_FROM_FIT` in etch-fit.ts is the switch.
- **Driving it.** Seed an etch machine, an etch recipe with a rate and a ZEP
  selectivity, a listed substrate with `topMaterial`/`topThicknessNm`, then
  flows through `/api/beta/flows/command` with partial and full etches, and
  shoot `/equipment/<id>` at 1440 and 400. The table scrolls in its box:
  `scrollWidth == clientWidth` on the document.
