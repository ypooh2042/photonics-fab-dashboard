# The process catalog

The list the process manager publishes and the designer picks from, at
`/admin/catalog`. Fifteen catalogs across **three tabs**, each holding
entries the manager adds, renames and deletes, and nine of them carrying fields
beyond a name: a
substrate's stack, an etch recipe's rate and the gases and tool settings behind
it, a
film's fixed thickness, a cleaning solution's time and temperature, a resist's
spin curve as a picture, and a developer's pairing with the resists it develops.
Four of those reach past this page: the pairing narrows what an exposure step
offers, the fixed thickness changes the shape of the chemical vapour deposition
form, a cleaning solution's pair is copied onto the clean that names it, and
every entry a step names is one this page may not erase.

## The three tabs, and which catalog is on which

`CATALOG_ROLES` in `apps/web/lib/beta/step-registry.ts` says whether a catalog
is a recipe or a material, and the first two tabs render `catalogKeysOfRole`.
Nothing else decides those two, so their rows are read off that one record.

**The third tab is not in that record.** `단위 관리` holds one catalog and is
reached only by `?tab=unit`; the units list is a dictionary of symbols a
designer types rather than a role a step fills, so it sits outside the
recipe/material split that the other fourteen answer to.

| tab | URL | catalogs |
| --- | --- | --- |
| `공정 항목 관리` | `/admin/catalog` | 기판 · 세정 약품 · 레지스트 및 기타 보호제 · 현상액 · 박막 · 금속 · 슬러리 · 연마 패드 |
| `공정 레시피 관리` | `/admin/catalog?tab=recipe` | 세정 레시피 · 도포 레시피 · 전자빔 리소그래피 레시피 · 포토리소그래피 레시피 · 식각 레시피 · 증착 레시피 · 연마 레시피 |
| `단위 관리` | `/admin/catalog?tab=unit` | 단위 |

**The two 리소그래피 레시피 have no stages either, and unlike 식각 레시피 they
do name their own materials.** A recipe there picks the resist and the
developer itself, so the tab's own intro used to explain the tab by saying
`단계가 고르는 항목은 … 먼저 등록해야 합니다`, which is false for two of its
seven. The conclusion held and the reason did not; it now says `레시피가 이름
대는 항목`. Driven 11-24 on an empty published recipe.

**식각 레시피 is on the recipes tab and no step type names it as one.** An etch
step has no stages, so `recipeCatalogOf` and `stepTypeOfRecipe` both answer
nothing for `etch_chemistry`, and a recipe that grouped on either reader would
file the lab's oldest recipe under its materials. Measured: its label is
`betaCatalogEtchRecipe`, 식각 레시피.

The bare URL is the items tab, so every recipe below that names
`/admin/catalog` still drives the eight materials. A recipe that drives a
식각 레시피, a 세정 레시피, a 도포 레시피, a 증착 레시피 or a 연마 레시피 has to
append `?tab=recipe` or it will find no such section.

## Sub-features

- `catalog-add` registers a name in one catalog, with the fields that catalog
  carries. The same form is the only way back for a name that was deleted while
  a record held it.
- `catalog-edit` changes both names and everything else this entry carries, on
  the row the records point at. Same pen button as a chip or a layout, and the
  only way to correct anything once it is typed. It is one draft with one 저장
  and one 취소: the fields, a developer's pairing, a resist's curve points and
  a resist's picture all land on the one press and all go back on the other.
- `catalog-delete` does one of two things and says which. An entry nothing names
  is erased, name and row and stored picture. An entry a step or a condition
  names keeps its row and leaves the list, so the process history still reads.
  Behind a can that arms on the first press and runs on the second, with nobody
  typing anything. The server still refuses a command that does not carry the
  entry's own name.
- `catalog-revive` is the half that is easy to miss. Registering a name an
  archived entry holds brings that row back under its own id rather than making
  a second one, so the steps recorded before and after point at one material.
- `catalog-details` is the per-catalog field set: five on a substrate, seven on
  an etch recipe, one on a film, none on 현상액, 금속, 슬러리 or 연마 패드. The last of the etch
  recipe's seven is a list rather than a value: the gases, each with its own
  flow, added and removed inside the pen and capped at eight.
- `catalog-pairing` is which resists a developer develops, ticked inside that
  developer's pen. The collapsed row says which ones in a line of its own, and
  says the rule when nobody has stated one.
- `catalog-image` is a resist's spin curve as an uploaded picture, picked inside
  that resist's pen and served through `/api/beta/catalog-files/<id>` to anybody
  signed in. On this page neither the picture nor the drawn chart is on the row:
  a line of links under it, `스핀 커브 사진` and `스핀 커브 그래프`, opens each in a
  popup, and a resist with neither has no line.
- `catalog-narrowing` is what the pairing does to a designer: an e-beam or photo
  lithography step offers only the developers that go with the resist in force.
- `catalog-fixed-thickness` is what a film's fixed thickness does to a CVD step:
  the thickness box shows that value and will not take another.

## How to get to it (user POV)

The process manager is anybody with 공정 운영 권한, and the site admin. They sign
in and open `공정 항목 관리` in the bar, which is `/admin/catalog`; a plain
designer has no such entry and the URL sends them home. Under the page's own
heading sits a strip, `공정 항목 관리`, `공정 레시피 관리`, `단위 관리`, and the
one you are on carries `aria-current="page"`. The site admin's strip ends in
`계정 관리` and is named `관리자 메뉴`; an operator's has neither. Each catalog of the tab you are on is a section
with its name, the step types that draw on it, its entries, and a `+` beside the
heading. The `+` opens that catalog's form: the two names, then a box per field
this catalog carries, then the spin curve points for a resist. Each entry's row
carries a pen and a can, and a resist with a spin curve adds its line of links.

**Everything else is behind the pen**, which is where the rest of this file's
recipes changed. The pen holds the two names, the catalog's fields, and then
either the curve points and the picture (a resist) or a checkbox per resist (a
developer). Nothing in it writes until 저장, and 취소 puts all of it back.

The can leaves the row's controls in place and opens a warning under them with
`삭제 확인` and `취소` beside it. A second press on the can puts it away again,
and so does Escape anywhere in the row. After the confirm, the page says either
that the entry was deleted or that it was taken off the list with its records
kept and how many there are.

**The `+`, the pen and the can are 20px icon buttons with no text.** `drive
buttons` prints every one of them as `""`. Their accessible names are
`<catalog> · 추가`, `<catalog> · <entry> · 항목 수정` and
`<catalog> · <entry> · 삭제`, and the confirm and cancel inside the warning are
`<catalog> · <entry> · 삭제 확인` and `<catalog> · <entry> · 취소`.

The designer never opens this page. They see its effect at `/steps/<type>`,
which lists what they can pick with each entry's fields beside it, and in the
flow editor, where the material boxes offer what is on the list.

At the foot of each tab `수정 기록` opens the last 50 changes to that tab's
entries: when, who, what they did, and which boxes went from what to what.

## The `version` every change carries

A PATCH, a DELETE and an image upload each say which state of the entry they
were opened on, and the server refuses the ones that have been overtaken. The
page does this by itself. **A hand-driven call gets the value from one place:**

```
v=$(control-fab catalog-version <id>)
control-fab api PATCH  /api/beta/admin/catalog/<id> "{\"version\":\"$v\",\"label\":\"X\"}"
control-fab api DELETE /api/beta/admin/catalog/<id> "{\"version\":\"$v\",\"confirmName\":\"X\"}"
curl -s -b <jar> -X POST -F "file=@<path>" -F "version=$v" <base>/api/beta/admin/catalog/<id>/image
```

There is no API that answers it. The verb runs the site's own `entryVersion`
from the tree the instance was built from against the instance's database, so a
probe asks for it the same way, through `execFileSync(CF, ["catalog-version", id])`.

- **Read it right before the call.** Every change makes a new one, a picture
  included, so two calls in a row need two reads.
- **Without it** the answer is `409 stale_state`, which is what a window opened
  before the site was updated gets.
- **With an overtaken one** it is `409 catalog_entry_changed`. To drive that,
  take the version, change the entry, then send the version you took. Changing
  the entry and then changing it back overtakes it too, and so does taking it
  off the list and registering its name again. Only a save that changes nothing
  leaves the version as it was.

Two things beside it. **An erased entry's id is never given to the next one**,
nor a replaced picture's `fileId`, so read an id back and do not count from the
one before. And **an entry may only be pointed at what is on the list**: a
resist, a stage's material, a selectivity's mask or a developer's pairing that
is gone, archived or from another catalog answers `409
catalog_choice_unlisted`, unless this entry held it already.

## Driving it with control-fab

Substitute your own port and jar for the literals below. `$v` is the section above.

- **The scene.** `fixtures/commission-scene.sh` then `fixtures/catalog-scene.sh`
  leaves two resists, one developer and one etch entry, none of them carrying
  fields. Everything below adds to that. It fills four of the thirteen
  catalogs, so a run that has to see every section render needs one entry in
  each.
- **Add an entry with its fields, through the page.**
  `control-fab drive colors http://127.0.0.1:8099/admin/catalog '{"notice":".notice"}' "기판 · 추가,기판 · 추가" <out.png> /tmp/fab-verify/jar.txt light '{"label":"SOI 525/2/0.22","subMaterial":"Si","subThicknessUm":"525","lowerOxideThicknessUm":"2","topMaterial":"SiN"}'`.
  The page then carries the line `Sub 물질 Si · Sub 두께 (µm) 525 · …`, and
  `control-fab sql "SELECT details_json FROM step_catalog_options WHERE label='SOI 525/2/0.22';"`
  reads the object back.
- **A field from another catalog is refused.**
  `control-fab api POST /api/beta/admin/catalog '{"catalogKey":"film","label":"뭔가","details":{"etchRateNmPerMin":70}}'`
  answers `400 invalid_input`. The field has to be one some other catalog really
  has, or the case proves nothing about the per-catalog parse: `selectivity` was
  that field until unit E, and it is now a key no catalog names at all.
- **Delete, both outcomes.** Count first, because the count is what decides.
  **A materials value is a `{"kind":"listed","optionId":N}` object from unit 43
  on, so a query matching `json_each.value` against the id finds nothing and
  reports every entry as unreferenced.** Reach through `json_extract`:
  ```
  control-fab sql "SELECT o.id, o.label,
    (SELECT COUNT(*) FROM flow_steps, json_each(flow_steps.planned_materials)
       WHERE json_extract(json_each.value, '\$.optionId') = o.id) AS uses
    FROM step_catalog_options o ORDER BY o.id;"
  ```
  Then drive it, two presses and no fields:
  `control-fab drive colors <url> '{"said":".notice:not(.notice-error)"}' "레지스트 · PMMA A4 · 삭제,레지스트 · PMMA A4 · 삭제 확인" <out.png> <jar> light`.
  An entry with `uses` 0 leaves no row; one with `uses` above 0 reads back with
  `retired_at` set and `retired_by_user_id` naming the manager, and the notice
  says the count.
- **The delete the server refuses.** `control-fab api DELETE /api/beta/admin/catalog/<id> '{}'`
  and `'{"confirmed":true}'` answer `400 invalid_input`, because the body does
  not parse without `confirmName`. With `$v` beside it, `"confirmName":"wrong"`,
  the sentence the box used to ask for, and a **neighbouring entry's name** each
  answer `400 confirmation_name_mismatch`. Either of this row's own two stored names is
  accepted, so an entry carrying `피라냐` and `Piranha` goes with either.
- **The refusal a person can actually reach**, which is somebody else's change
  landing while a form is open. Load the page, press the can or open the pen,
  change the entry from another session, then press `삭제 확인` or 저장. The entry
  keeps the other person's change and `그 사이 다른 사람이 이 항목을 고치거나
  지워서 반영하지 않았습니다` lands **inside that row**. What was typed stays in
  the pen, and pressing 저장 again is refused again: only closing the pen and
  opening it takes the new state.
- **Revive.** Register the same name again through `추가`. The notice says it is
  being offered again, and `SELECT id, created_at` shows the original id and the
  original `created_at`, not a new row.
- **Edit.** `control-fab drive colors <url> '{"x":".record-list"}' "현상액 · ZED-N50 · 항목 수정,현상액 · ZED-N50 · 저장" <out.png> <jar> light '{"renameLabel":"ZED-N50 (희석)","renameLabelEn":"ZED-N50 diluted"}'`.
  The conditions that name it still carry its id. The same form holds the
  catalog's own fields, so `'{"renameLabel":"SiN_DH","fixedThicknessNm":"300"}'` on an
  etch recipe writes the new figure and an emptied box clears that value.
- **Pair a developer with a resist.** The ticks are in the pen and the save is
  one press, so the drive opens the pen, ticks, and saves:
  `control-fab drive colors <url> '{"x":".record-list"}' "현상액 · ZED-N50 · 항목 수정,현상액 · ZED-N50 · 저장" <out.png> <jar> light '{"resist_1":"true"}'`,
  then `control-fab sql "SELECT * FROM developer_resists;"`. The checkbox's name
  is `<catalog> · <developer> · <resist>`, unchanged.
- **The 취소 that has to put it back.** The same drive ending in `취소` instead
  of `저장` must leave `developer_resists` exactly as it was. This is the whole
  reason the pairing is a draft rather than a write per tick, so it is the case
  worth driving every time this form changes.
- **Upload a spin curve, and edit its points.** Both are in the pen and both
  ride the one save:
  `control-fab drive colors <url> '{"photo":".figure-dialog .spin-curve-photo"}' "레지스트 및 기타 보호제 · ZEP520A · 항목 수정,@fill,레지스트 및 기타 보호제 · ZEP520A · 저장,레지스트 및 기타 보호제 · ZEP520A · 스핀 커브 사진" <out.png> <jar> light '{"spinCurve":"1000, 520\n4000, 300","file":"/abs/path/curve.png"}'`.
  The photo is only on the page inside the popup, so the run ends by pressing
  the link. Every name carries the catalog's full name, and the save is named
  after the entry too; a bare `저장` matches nothing.
  The points box opens holding the stored curve, so a save that did not touch it
  stores the same curve back. Then read the headers back:
  `curl -s -D - -o /tmp/served.png -b <jar> http://127.0.0.1:8099/api/beta/catalog-files/1`
  must answer `200`, `content-type: image/png`, `x-content-type-options: nosniff`,
  and the bytes must hash to the file you sent. Without the jar it is `401`.
- **The upload refusals.** An SVG named `.svg`, an SVG named `.png` and a 5 MB
  PNG each go in with
  `curl -s -b <jar> -X POST -F "file=@<path>" -F "version=$v" http://127.0.0.1:8099/api/beta/admin/catalog/1/image`
  and answer `400 catalog_image_unreadable`, `400 catalog_image_unreadable` and
  `413 catalog_image_too_large`. The entry is named by the path and the form
  carries the file and the version.
- **Add and remove a resist's selectivity.** From unit E the etch recipe carries
  a list of per-resist selectivities where it used to carry one scalar, added one
  resist at a time: 모든 레지스트에 대한 정보를 적도록 하진 말고, +버튼 눌러서
  레지스트 추가해서. The card sits above the gases and its boxes are named by
  position, `selectivityResist<n>` (a `ChoiceField`, so set it by option value,
  which is the resist's option id) and `selectivityRatio<n>`.

  `control-fab drive colors <url> '[".flow-card"]' "식각 레시피 · <recipe> · 항목 수정,레지스트별 선택비 · 레지스트 추가,식각 레시피 · <recipe> · 저장" <out.png> <jar> light '{"selectivityResist1":"<resist id>","selectivityRatio1":"0.5"}'`
  then read `details_json` back: the entry stores as
  `{"resist":{"kind":"listed","optionId":<id>},"ratio":0.5}`. The removal is
  `레지스트 빼기 <n>` and writes nothing until 저장; emptying the list takes the
  `selectivities` key off the row rather than storing `[]`, which is `withParam`'s
  rule and what the etch step reads as no information.

  The + opens the row on 기타 with nothing typed, which is the one state
  `ChoiceField` has for "the free box is open", so saving without choosing is
  refused **in the browser** with `레지스트를 고르지 않은 줄이 있습니다`. Naming
  one resist on two rows is refused the same way, with
  `같은 레지스트가 두 줄에 있습니다`, and `detailsWriteSchema` refuses both on the
  server. At eight rows the add button is disabled.

  The collapsed row names the resist rather than its id, through the pen's own
  resolver: `레지스트별 선택비 ZEP520A 0.5`. A row naming a resist the lab no
  longer offers shows `이름을 찾을 수 없음` in its box rather than a blank select.

- **Add and remove a gas.** The list is in the pen and the boxes are named by
  position, so a drive that presses 가스 추가 once fills the row it just made:
  `control-fab drive colors <url> '{"card":".flow-card"}' "식각 레시피 · <recipe> · 항목 수정,가스 추가,저장" <out.png> <jar> light '{"gas3":"CF4","flow3":"12"}'`,
  then read `details_json` back. The removal is `가스 빼기 <n>` and writes
  nothing until 저장. At eight gases the 가스 추가 button is disabled, which is
  the cap `MAX_LIST_ENTRIES` sets and `detailsWriteSchema` refuses past.
  Pressing 가스 추가 and saving without typing a name is refused **in the
  browser**: the notice says `이름이 비어 있는 가스가 있습니다` and `problems`
  stays empty, because no request is sent. The spin curve box behaves the same
  way, and both are read before either form submits.
- **The picture is sent last, and both refusals have to be driven.** An upload
  REPLACES: `storeCatalogImage` unlinks the previous file's bytes. So the order
  is what decides whether a refusal destroys anything, and both directions are
  worth a recipe.
  - *Refused PATCH.* Drive the pen with a `renameLabel` another listed entry
    already holds and a `file` staged. The notice says
    `같은 이름의 항목이 이미 제공되고 있습니다`, and `SELECT sha256 FROM
    catalog_files` must be **byte-identical to before the drive**. Under the
    old ordering it was not: the new picture had already replaced the old one.
  - *Refused upload.* Same pen, a valid `renameLabelEn` and a 5 MB `file`. The
    entry saves, the pen closes, the error says `이미지가 너무 큽니다` and the
    message beside it says `항목은 저장했지만 이미지는 받지 못했습니다`. The
    stored picture is unchanged.
  - Both log the server's status as a console error, so `problems` is not empty
    on these two drives and that is the refusal working.
- **A pairing with a resist that has left the list is carried, not dropped.**
  Pair a developer, make the resist referenced so a delete archives it, then
  drive the pen and save with nothing changed but a name. It must succeed:
  the pairing has no checkbox, so the draft carries the id and the server
  accepts an id it already holds while still refusing one newly stated. The
  collapsed row and the pen both say `목록에서 내려간 레지스트와의 짝 <n>`.
  Before this, that developer could never be saved again at all.
- **The office boundary.** Signed in as a designer without 공정 운영 권한, the same upload and
  `control-fab api PATCH /api/beta/admin/catalog/3 '{"label":"ZED-N50","resistIds":[2]}'`
  both answer `403` before the version is looked at, and `GET /api/beta/catalog-files/1` answers `200`. There is
  no longer a `PUT .../resists`; the pairing rides the entry's own PATCH.
- **The narrowing.** On a chip whose steps are not a commission, read the
  developer box as its options rather than its value:
  `control-fab drive colors http://127.0.0.1:8099/chips/2 '{"dev":"select[name=material_developer]"}' "<step row name>" <out.png> <jar> light`,
  whose `colors.dev.text` is the concatenated option labels. **From unit 43 it
  ends with `기타(직접입력)` and begins with `선택 안 함`**, so an assertion that
  compares the whole string has two more members than it used to; what the
  narrowing changes is the developers between them. With no resist in
  force it holds every developer; with the coating step above it naming one it
  holds only that resist's; with the step naming one of its own it holds that
  one's instead. A developer already chosen that stops pairing stays in the box
  with ` · 이 레지스트와 짝이 아님` after it, and the save stores it.
- **The fixed thickness.** `… '{"material_film":"<fixed film id>"}'` with the
  rail row's own name as the last click, which is the press that flushes the
  autosave now that the step has no save button; `features/chip-flows.md` says
  why the row goes in the click run twice. Then
  `control-fab sql "SELECT planned_params FROM flow_steps WHERE chip_id=2 AND step_type='cvd';"`
  reads `{"thicknessNm":220}` without anybody having typed it. With a film that
  fixes nothing, the same drive filling `thicknessNm` stores what was typed.

## Gotchas

- **The bar's `공정 항목 관리` and the strip's `공정 항목 관리` are two links with
  one accessible name and one href.** `drive press` and `drive click` take the
  bar's, at Tab 6, because it comes first. Both land on the items tab, so the
  navigation is proven either way, but a recipe that means the strip's own link
  has to reach it by position: it is Tab 11 on both tabs, with the recipes tab's
  link at Tab 12. `drive reach .catalog-tabs` prints both with their hrefs and
  their shown widths without pressing either. The two landmarks are what keeps
  this unambiguous for a reader: the bar is `betaNavLabel` and the strip is
  `betaCatalogTabsLabel`.
- **A recipe's stage names a material that is on the other tab**, and the row
  still resolves it. The page reads `offeredOptions` across every catalog and
  passes all of them to each section, which is what the split had to keep.
  Measured on the recipes tab: `도포 단계 ZEP520A 4000` and `연마 단계 실리카
  슬러리 A 10um 패드`, with the resist, the slurry and the pad all published on
  the items tab.
- **A commission member's materials are read-only**, so the flow editor on a
  commissioned chip refuses to set a resist and Playwright reports `element is
  not enabled` after thirty seconds. Drive the narrowing on a chip whose steps
  are the designer's own; in the commission scene that is chip 2.
- **A rail row's accessible name is not its text content.** `4 전자빔리소그래피 ·
  300 µC/cm² · 100 s · 일반 노광` has a space after the position that the row's text content does
  not. Read the name from `drive reach` or `drive press`, which compute it the
  way the browser does, and never from `drive buttons`.
- **A step row's name changes as the step is filled in**, because the rail
  summary is part of it. Re-read the names between drives rather than reusing a
  label from the run before.
- **Nobody types a phrase here any more.** A recipe that fills `confirmPhrase`
  is reading a stale copy of this file. Retiring an account still does;
  `lib/beta/confirm-phrase.ts` holds both halves and says which is which.
- **An entry with no fields and no picture leaves about 1250px between its name
  and its controls** at 1440, and the figure went up by about 33px when the
  labelled 삭제 became a 20px can. The name column is `minmax(0, 1fr)`, so every
  pixel taken off the control column lands in this gap. That is the list's
  shared control column rather than a defect in the row; `drive rows` reports it
  as `nameToControlPx` with a null `factsToControlPx`.
- **The pairing checkbox no longer loses focus when it is ticked.** It used to,
  because each tick wrote on its own and disabled itself while the request was
  in flight, and `drive press` reported `focus: null` after the `Space`. A tick
  only edits the draft now, so focus stays on the box.
- **A `.layer-row` does not resolve the field width tokens.** The rule that
  gives a packed box its token as a flex basis is scoped to `.field-pack`, so a
  field inside a layer row falls back to its input's own intrinsic width, which
  is 259px. Measured in the pen at 1440 before `.gas-row` was added: a 176px and
  a 104px box each took 259px inside a 384px row, and each gas was 146px tall
  instead of 69px. The metal layers card on the flow editor had this too,
  hidden by an 820px pane, and it is gone: a deposition's stages are
  `.recipe-stage`, which resolves the tokens, measured at 176px and 104px by
  `drive fields`. An exposure's layer rows and this page's own selectivity rows
  are what still carry it.
- **A hand-driven PATCH stores the whole entry, so it clears what it omits.**
  `control-fab api PATCH /api/beta/admin/catalog/<id> "{\"version\":\"$v\",\"label\":\"X\"}"` against a
  resist writes `spin_curve_json = NULL`, because the pen's contract is that an
  empty box is a cleared value and the route cannot tell an empty box from an
  absent field. Send `spinCurve` with every PATCH against a resist, or use the
  page. The same holds for `details` and for a developer's `resistIds`.
- **The file input is 1px and the button beside it is a `<label>`.** `drive
  fields` reports the input as `boxPx: 1` with `className: "file-input"`, which
  is the clip that hides Chromium's own 파일 선택 widget. A recipe looking for a
  420px file control is reading a stale copy of this file.

## A cleaning solution's defaults, which a clean starts at

`fixtures/cleaning-start-probe.mjs` drives the one behaviour neither
`autosave-probe.mjs` nor `drive form` can reach, which is a `<select>` whose
change writes two other controls in the same edit. Three phases, each on its own
cleaning step so the row read back afterwards is that phase's own answer.

```
FAB_VERIFY_PORT=8098 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
  node .claude/skills/verify-fab-dashboard/fixtures/cleaning-start-probe.mjs \
    repick /chips/1 "3 표면 세정 · <k> 칸 미입력 · 값 없음" 1 2
```

`<k>` is the step's debt badge, which unit 173 put into the rail row's own
name. It is a count of this scene's own empty boxes rather than a constant, so
read the name off `drive buttons` instead of substituting a number here.

The last two arguments are option ids, because a select is set by option value
and no label carries one. Read the row back with `control-fab sql`, the way
`autosave-probe.mjs` says.

- **One pick is one write.** Measured at the network, so a beacon would count.
  The pick writes the solution and both numbers in a single `set_step`, because
  `setMaterial` makes one `edit` call rather than three; three would post once
  anyway and leave the draft wrong, each computing its next state from the same
  render's `draft`.
- **A pick fills in what the solution sets and leaves what it does not.**
  Measured on one step at 1440: piranha put 60 and 90 in, typing `70` over the
  time left `{"durationMin":70,"temperatureC":90}`, and then picking NMP, which
  names only a temperature, left `{"durationMin":70,"temperatureC":85}`. A
  solution carrying nothing writes no number at all and the row keeps `{}`.
- **The line above the boxes is the only thing that says a figure is a
  default.** There is no per-box badge, deliberately. After the edit above the
  boxes read 70 and 90 while the line still read `세정 시간 (분) 60 · 온도
  (°C) 90`, which is the comparison a badge cannot offer once it has gone quiet.
  A solution that sets nothing gets the other sentence instead.
- **The two boxes hold every figure a clean can legally carry.** Measured at
  1440 with `drive fields`: both are 104px with 54px of room, and the widest
  legal duration `1440` measures 38px. The one-pixel shortfall in
  `--field-digits` that a six-character value hits is out of reach here, because
  the schema caps the duration at 1440 and the temperature at 1500.
- **No admin page code was written for either box.** `CatalogSection` draws
  `FieldBoxes` over `detailFieldsOf(catalogKey)` in both its add form and its
  pen, and `describeDetails` puts the pair on the listing row, so a field added
  to `lib/beta/catalog-details.ts` is a box and a line on this page already.
