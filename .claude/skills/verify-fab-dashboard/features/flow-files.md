# Flow files

A designer takes a flow out as a JSON file, has an assistant edit it with the guide beside it, and puts the file back in as a new flow. The owner: `사용자가 자신의 AI 등으로 커스터마이징 하기 쉽게 하려고`. Nothing goes in differently from what the file says without being on the screen first, and a name that could mean two things is asked about and not chosen. New surface, both cookies.

## Sub-features

- `file-download` is ⁝ → `JSON 받기` on `/chips/<id>`. It waits for the editor to save, asks `GET /api/beta/flows/file/<id>` for `{text, notices}` and saves the text. The file holds what the screen shows, so a figure in a hidden box is left out and nothing is said of it. A machine no spelling picks out is left out and named in a dialog. A typed name is always written `{"typed": "…"}`, so it stays one if a list gets the name later; a withdrawn material keeps its plain name and comes back typed, with a notice. A thickness the list fixes is written as the screen has it, whatever the row holds. `useFlowFileDownload.tsx` reports progress in the editor’s persistent status region below ⁝.
- `file-guide` is `설명서 받기` and `예시 받기` in the dialog. The guide is Markdown made from the lists of that moment. The example names nothing on a list, taking a number where somebody has registered its name, so it always goes in.
- `file-check` is `POST /api/beta/flows/file/check`, which writes nothing. It answers either every problem in the file, each with its place, its path and what was written, or a preview.
- `file-problems` is the refused half. Two entries under one name list the spellings that mean one each. A box the page would not show is refused with the answer it waits for, a stage's as well as a step's. A material the recipe fills in is held to what the step's box offers, like one the file writes, and is refused under the recipe with both names. A layer named twice in a dose, the field block, and a number the site cannot keep as written are refused. A picked file that is not UTF-8 is refused in the browser, before the check. `오류 복사` copies all of it for the assistant.
- `file-preview` is the accepted half. Changes to what was written come first and are never cut short, and only the unlisted names stop at a limit, with a count of the rest. A step says which boxes its recipe filled (`레시피에서 채운 칸`) and which the list fixes (`목록이 정한 값`), and a `null` in one of those is answered with the figure. An etch says what the editor will fill its empty boxes in with (`비워 둔 칸에 편집기가 채울 값`), the listed hard bake of its resist and the thickness of the coat above, for a box left out and one written `null` alike. The row is made without them and holds them after the first save of that step. A typed name reads `직접 입력` here and `목록에 없음` on every other page. A dose without `layers` reads `전체 레이어`, as does a photo step without `exposedLayers`, and is pointed out when the step has another dose.
- `file-layout` offers the layouts as they were at the check. The layers a dose names and the chosen layout does not draw are listed above the steps, and the warning follows the choice. It stops nothing.
- `file-create` is `create_chip_from_file` with `fingerprint`, the plan and everything the preview showed of it, names in both languages with the rest and the boxes a notice names by their keys. Anything else is a 409 `flow_file_changed` and makes nothing; the dialog asks again, says `검사한 뒤 목록이 바뀌어 내용이 달라졌습니다`, and keeps the name and the layout chosen in it. A command without a fingerprint is a 400.

## How to get to it (user POV)

Open 내 공정 and press + beside the heading, then `파일 입력` in the dialog. `양식으로 돌아가기` returns to the manual draft. Pick a file, drop it anywhere on the dialog, or paste the text and press `검사`. Errors appear above the input. The preview puts what to check first, then 플로우 이름, the layouts and the steps, and `공정 플로우 추가` makes the flow and opens it. To get a file out, open a flow and choose ⁝ → `JSON 받기`.

## Driving it with control-fab

```
export FAB_VERIFY_PLAYWRIGHT=<repo>/.claude/skills/verify-fab-dashboard/playwright.mjs
<repo>/services/gds-analyzer/venv/bin/python \
  .claude/skills/verify-fab-dashboard/fixtures/make-booking-gds.py /tmp/fab-verify-<port>/gds
.claude/skills/verify-fab-dashboard/fixtures/flow-file-scene.sh     # once, on a fresh start --build
node .claude/skills/verify-fab-dashboard/fixtures/flow-file-probe.mjs 1440 <shots dir>
node .claude/skills/verify-fab-dashboard/fixtures/flow-file-probe.mjs 400 <shots dir>
control-fab api POST /api/beta/flows/file/check '{"text":"{}"}'
```

The scene signs in `admin_ff`, who also owns the flows, because the probe corrects a recipe between the check and the press. Each run adds five minutes to that recipe, renames the solution in it, and makes two flows. It prints one `ok` or `FAIL` line per check and exits 1 on any failure.

## Gotchas

- **Two machines cannot share a name and a place**, which the registry's own index refuses. The machine no name picks out needs a third one whose name is the first one's name and place together, as the scene has it.
- **A stale preview puts a 409 in the console.** The browser writes that line itself. Anything else there is a failure.
- **`GET /api/beta/flows/file/<id>` is JSON around the file, not the file.** Put its `text` back in, not the whole answer.
- **The preview's figures hold a no-break space before the unit.** A text match typed with a plain space finds nothing.
- **An old download can be refused now.** One made before hidden boxes were left out still holds them, and the problems name each.
