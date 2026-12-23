# JobMaker

모의 JobMaker (`/loadings`) is where a person rehearses one cassette of e-beam exposure: chips in windows, Jobs with a current and a dose, a pattern list, and patterns placed in Jobs. New surface, both cookies.

## Sub-features

- `pattern-lines` lets one drawing stand on several lines of 패턴 목록, each with its own 노광할 레이어. A line writes one set of layers and a Job has one dose, so 1/0 at one dose and 2/0 at another is two lines placed in two Jobs. The `+` popup always adds a line, a row marked `(선택됨)` included; the row's pen is what changes a line. `내 패턴 가져오기` chooses an upload and hands it back to the `+` popup, and only that popup's 확인 writes.
- `line-identity` is the number a line carries from the second on, in the pick (`line`) and in `loading_placements.pattern_line` (0075). The first line has none, so every list and placement stored before 0075 names it.
- `recommend` is the question 모의 JobMaker asks on the way in, from an e-beam step and from the page of a slot this person runs: `입력한 노광 정보로 추천 Job을 생성할까요?` with 생성, `생성하지 않고 열기` and 취소. The popup shows each Batch it would make (windows drawn, chips, Jobs), the exposures it left out and why, and 생성 makes them and opens the first. `생성하지 않고 열기` opens the builder as it stands, before the answer has come and after a failed one too. With no Job to make, the heading is `만들 수 있는 Job이 없습니다.` over the reasons and that press is the primary one; a slot nothing is booked into is not asked and opens at once. Nothing is written before 생성, and no existing Batch is touched. The Batch 생성 opens carries its own first-use card, which is [the guides'](./first-use-guides.md) business. The arranging rules are `lib/beta/recommended-loading.ts`.

## How to get to it (user POV)

`내 공정` → an e-beam step → `모의 JobMaker`, or a slot's page for the person running it, both through the popup above, or `/loadings` directly.

## Driving it

- Start from an account with a layout that draws two or more layers. Press `+`, `내 패턴 가져오기`, pick it, 확인: the inner popup closes, the upload is the chosen radio of the outer one and the list is still empty. Tick one layer, 확인: one row. Press `+` again, pick the row marked `(선택됨)`: one sentence says 확인 adds a line, and nothing is ticked. Tick another layer, 확인: rows `a` and `b`, each printing its layer.
- Select Job1 and press row `a`, select Job2 and press row `b`. Read back `SELECT pattern_line, job_id FROM loading_placements`: NULL and 2.
- Take row `a` out. The other row's placement keeps its pattern and becomes `a`; the first row's placement loses its letter. Adding the drawing again takes the free first line, so that placement resolves again.
- 모의 JobMaker on a step whose flow has a layout, a dose, a beam current and a chip size: one Batch, its chip in the largest window under the chip's height. Count the Job lines (`ol.recommend-list > li`), press 생성, and compare with `SELECT COUNT(*) FROM ebeam_jobs WHERE batch_id = ?`. Repeated doses of one layer stand edge to edge about the chip's centre in `loading_placements`.
- The same press on a chip whose prep names no size shows two boxes at 22. Type 32 in both and the answer moves to the 28 mm window. Type a dose and press at once: the popup has the new dose, because the button sends the pane's saves first.
- A slot needs its runner, so set `slots.in_charge_user_id` and book steps into it. More than four chips make a second Batch, and an aligned step sits in window B on a Job of its own with its marks.

## Gotchas

- **A stored Batch can open with an empty list and that is not the list's fault.** A pick naming a flow step that has since been deleted resolves to nothing. Look for the step before looking at the code.
- **The layout figure is a file.** An instance whose `data/layouts` was not filled answers 404 for it, and the console errors that follow are the instance's.
