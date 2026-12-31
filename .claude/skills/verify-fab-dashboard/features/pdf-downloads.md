# The PDF downloads

Three actions that each save one PDF the server makes. The owner of a flow saves the whole flow: a list of its steps, then each step's parameters, measured values and memo, then its saved e-beam Jobs. The 담당자 of an e-beam slot saves every Batch saved for that slot, opening with what has to be checked before anything is exposed and then the requests. Anybody in 모의 JobMaker saves the one Batch on the screen. New surface, both cookies.

## Sub-features

- `flow-pdf` is `GET /api/beta/flows/<id>/pdf?jobs=0|1`, for the flow's owner. The editor sends its unsaved edits first, because the document is made from the stored flow. `useFlowPdf.tsx` shares the status box below ⁝ with JSON. Start both downloads and check that the head and both buttons stay put.
- `flow-pdf-jobs` is the question whether to put the saved Jobs in, asked only where an e-beam step of the flow is in a saved Batch, with yes already chosen.
- `slot-jobs-pdf` is `GET /api/beta/slots/<id>/jobs-pdf`, for whoever may see the slot's requests. A slot with no Batch gives no document: the page has a sentence in the button's place, and the route answers `404`.
- `slot-checks` is the top of the first page, above the requests: how many things there are to check, by kind, and a list naming whose each is. `lib/beta/pdf/slot-checks.ts` says the kinds. Where the list runs over, the sentence ends with `목록은 다음 쪽으로 이어집니다.` `의뢰한 노광이 모두 아래 Batch에 놓여 있습니다.` is printed only where `lib/beta/pdf/unplaced-exposures.ts` finds nothing at all, so `확인 필요` also takes it away. A layer that lands wholly outside its window, or off every chip in it, answers no request, however much empty margin its loaded region has over them (`lib/beta/pdf/off-target.ts`); where the request is placed elsewhere too, only that Batch's own page warns of it.
- `written-layers` is which layers an exposure writes, by the slot's 규약 and the file as it is measured now. `전체 레이어` prints with them, `전체 레이어 (1/0, 2/0)`.
- `step-as-shown` is why a flow's PDF says 22 × 22 mm for a commissioned chip whose row says 20: a box the editor shuts prints what the editor shows, and one it hides prints nothing.
- `saving` is the 모의 JobMaker's button while a command is on its way: it says `저장 중...` and takes no press.
- `batch-pdf` is `GET /api/beta/ebeam-jobs/<id>/pdf`, for the Batch's owner or the 담당자 of its slot. A Batch tied to a slot still prints alone.
- `pdf-glyphs` is what happens to a character Pretendard does not draw: it prints as its code point, `[U+6F22]`, never as an empty box.

## How to get to it (user POV)

`내 공정` → a flow → ⁝ → `플로우 PDF` in the head, then `PDF 받기` if asked about Jobs. `공정 슬롯` → a slot the person runs → `슬롯 Job PDF` under the requests, beside `모의 JobMaker`. `모의 JobMaker` → `Batch PDF` on the Batch's own line.

## Driving it with control-fab

`fixtures/flow-pdf-scene.mjs` builds everything on a fresh `start --build`, in about 15 seconds, and prints the ids as its last line. `fixtures/flow-pdf-probe.mjs` presses every button in a browser with them, saves the PDFs under the names the site gave them, and takes each button's picture at 1440 and 400.

```
scene=$(node .claude/skills/verify-fab-dashboard/fixtures/flow-pdf-scene.mjs | tail -1)
node .claude/skills/verify-fab-dashboard/fixtures/flow-pdf-probe.mjs "$scene" <out dir>
pdftoppm -r 75 -png "<out dir>/<name>.pdf" /tmp/page
```

- **Open the pages as pictures.** A document can hold every value and still have a table running off the paper.
- The scene's slot has three requests and one Batch, so its first page names two of them as not placed: one dose of `의뢰 칩 가`, and all of `의뢰 칩 다`. Any other answer is a defect.
- The flow's memo holds two hanja on purpose. Read `[U+6F22][U+5B57]` on its third step.
- `control-fab account-login designer_u10 DesignPass_123`, then `control-fab api GET /api/beta/slots/<slot>/jobs-pdf` answers `404`: the designer does not run the slot.
- For the slot with no Batch, open the scene's `emptySlot` as `admin_u10`.
- For a failure, cut the route in the browser (`page.route("**/pdf", (route) => route.abort())`), as the probe does.

## Gotchas

- **`control-fab api` prints a PDF into the terminal.** Use `curl -b <jar> -o <file>` for the bytes.
- **A step's `아직 비어 있는 칸` line is the editor's own.** It names what the step's pane names, so the scene's prep step says `기판` although the head of the document states the flow's substrate.
- **The figure's proportions are the cassette's.** A chip drawn wider than its window is a chip that is wider than its window.
