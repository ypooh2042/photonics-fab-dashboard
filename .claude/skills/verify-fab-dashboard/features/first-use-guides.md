# The first-use guides

The first time an account opens 내 공정 (`/chips`), 내 레이아웃 (`/layouts`), 공정 슬롯 (`/slots`) or 모의 JobMaker (`/loadings`) in a browser, a popup of one to three cards says how to begin. Closing it any way is having read it, and the ? beside the heading opens it again at the first card. Detail pages, the home page and the sign-in pages have none. New surface, both cookies.

## Sub-features

- `once-per-account` keeps the reading in `localStorage` under `fab-guide-seen:<user id>:<feature>`, so two people on one PC each get their own first visit. Nothing is stored on the server.
- `no-record-no-popup` keeps the guide from opening by itself where the browser cannot store that it was read. The ? works there.
- `gives-way` keeps it from opening over another popup, or on somebody who has begun: a focus inside `<main>`, or something typed in a box, even before the script arrived. It does not come late: that visit goes without. One that opened by itself also closes when the same account reads it in another tab; one opened from the ? stays.
- `suggested-result` is 모의 JobMaker's other set, one card about reading the Job that 생성 has just made. It belongs to the one screen 생성 opened: a reload, a way back or another Batch puts the ? back to the two cards about making one. Both sets share one reading.

## How to get to it (user POV)

내 공정 has three cards, from planning a chip and generating the standard flow to marking progress and entering measurements. 내 레이아웃 has three. Read 레이아웃 디자인 규약 under the list heading before drawing, upload a layout to estimate exposure time, then use 정렬 마크 추가 for aligned exposure. Pick the new layout for the chip and enter the same coordinates on the e-beam step. 공정 슬롯 separates calendar details from the final booking press. 모의 JobMaker has two cards about rehearsing an exposure, or one about the suggested Job.

Open any of the four pages for the first time, or press the ? beside the heading. For the result card, open an e-beam step holding a layout, a dose and a beam current, press `모의 JobMaker`, then 생성.

## Driving it with control-fab

**The harness hides the guides**, so set `FAB_VERIFY_GUIDES=show` on every command about them. A new context has read nothing, so each `shot` or `drive` is a first visit again.

```
export FAB_VERIFY_PLAYWRIGHT=<repo>/.claude/skills/verify-fab-dashboard/playwright.mjs
.claude/skills/verify-fab-dashboard/fixtures/feature-guide-scene.sh      # on a fresh start --build
FAB_VERIFY_GUIDES=show control-fab shot /chips guide-1 light 1440
FAB_VERIFY_GUIDES=show control-fab shot /chips guide-2 light 1440 "다음"
for part in visits menu suggested barred slips sizes; do
  node .claude/skills/verify-fab-dashboard/fixtures/feature-guide-probe.mjs $part <shots dir>
done
```

The probe turns the guides on by itself, and its six parts can run side by side. `menu` is the ordinary way in, through the site's own links, and `slips` walks the five ways the review found to be interrupted or misled. Both `suggested` and `sizes` press 생성 in the same tab to reach the result card. The latter creates one Batch per viewport, language and theme in the disposable database. It checks the dialog height and forward button position against the first card, then captures each heading with the guide closed. For 내 레이아웃, check that the first card names the link below 내 레이아웃 목록 and the last shows P and Q on a new copy of the layout. The first and last cards in 내 공정 are 칩마다 공정 순서를 계획하세요 and 완료한 스텝과 실측값을 기록하세요.

## Gotchas

- **The key is spelled twice**, in `lib/beta/guide-seen.ts` and in `playwright.mjs`. `guide-seen.test.ts` runs the harness's own script and asks the product whether the guide is read, so it fails when they differ.
- **The popup is decided once, a frame after the page mounts.** A probe that asserts it is absent has to wait first, or it proves nothing.
