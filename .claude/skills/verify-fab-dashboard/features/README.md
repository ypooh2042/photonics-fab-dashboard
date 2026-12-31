# fab-dashboard verification map

This directory is the maintained source for verifying the user-facing behavior of fab-dashboard. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch with `<repo>/.claude/skills/verify-fab-dashboard/control-fab start`, or `start --build` when the working tree holds the change under test. From a git worktree `--build` is the only form that works, because there is no prior `.next` to serve.
- **Set `FAB_VERIFY_PORT` to a port nothing else holds, and set nothing else.** Several agents run against this repo at once; 8001 is the live site and 8002, 8003 and 8005 are in use. Check with `ss -ltnp` first. The instance then serves `http://127.0.0.1:$FAB_VERIFY_PORT` from `/tmp/fab-verify-$FAB_VERIFY_PORT/data/fab_dashboard.sqlite`, which `start` builds from `db/schema.sql` plus every migration. [One port, one directory](../references/harness-internals.md#one-port-one-directory) says why the directory follows the port rather than being overridden beside it.
- Run `check-repo-isolation` after every `start --build` and read its exit status. Nothing in the real repository may have a second name.
- Run `control-fab doctor` and require `own password 200` and `wrong pw 401`. Anything else means the instance is not isolated.
- The verification database starts empty. Every account a recipe needs, it creates.
- Never drive an instance this run did not start, and never drive port 8001, which is the live site.

## Driving conventions

- Start every recipe from the baseline unless its preconditions say otherwise.
- **The recipes below spell out `http://127.0.0.1:8099` and `/tmp/fab-verify/jar.txt`, which are the defaults and are wrong the moment you set a port.** Substitute your own, or export `BASE` and `JAR` from `harness-paths.sh` and read the commands with those in place of the literals. `control-fab shot` and `control-fab api` take a path rather than a URL and need no substitution; the `drive` verbs take a full URL and do.
- `control-fab login` before anything under `/`, then `control-fab account-login` for the account layer. Both cookies are required.
- Prefer exact button labels and route paths over CSS selectors or DOM position.
- Answer a colour question with `control-fab drive colors`, never from the stylesheet. The stylesheet says which declarations exist; only the browser says which one won.
- Treat every command as literal. Korean labels are the handles; keep them unchanged.
- Read state back with `control-fab sql`, never by trusting the response body alone.
- **Never gate on `sha256sum data/fab_dashboard.sqlite`.** The production server
  holds that file open in WAL mode, so a checkpoint rewrites its header without
  touching a row and the hash moves on its own. Measured tonight: the hash moved
  across a unit that wrote nothing, because deploying the previous unit had
  restarted the server. Use the content checksum instead, which is stable across
  reads where the file hash is not.

  ```
  sqlite3 "file:data/fab_dashboard.sqlite?mode=ro" .dump | sha256sum
  ```

  **Take your own baseline. Never accept one in a brief.** The whole-database
  figure is stable across reads and not across time, because the live server
  writes to this database on its own schedule, so a figure a unit is handed at
  the start of a night is stale by morning with nobody having touched the file.
  Two measurements of the same file hours apart are two different correct
  answers, and a unit that gates on somebody else's constant stops on a
  difference that means nothing.

  So the first command of any unit that will gate on this is the command below,
  run against the file as it is right then. Write the figure in your own report.
  A brief carrying a hex string is carrying a fact with an expiry date on it;
  measure, and if your figure disagrees with the brief's, yours is the newer
  one and the brief is the thing to correct.

  **And `audit_log` does not see everything.** Measured one night in November: the
  hash moved during a unit, with no new audit row and no
  server event. The cause was the owner signing in and adding four steps to his
  own chip through the site, which is the application working. A delegate
  stopped and escalated rather than applying a migration on top of a database it
  could not account for, which was right, and cost about twenty minutes.

  The lesson is that a whole-database hash answers "did any byte change", and
  the question this project actually has is "is the research data intact". Those
  differ every time somebody uses the site, so read a move as a question.

  **The old site's records are the one part that never moves.** Since 0076 they
  are `data/legacy/`, which no page and no script opens, so there a changed
  figure is a stop. Take both figures at the start of your own run:

  ```
  sqlite3 "file:data/legacy/old_site.sqlite?mode=ro" .dump | sha256sum
  ```

  **Pass `mode=ro`.** `sqlite3` creates the file on open, so a bare
  `sqlite3 data/whatever.sqlite` against a path with a typo in it leaves a new
  empty database in the live data directory. That has happened.

  So a moved hash is the start of a question, not a verdict. Ask what moved:

  ```
  sqlite3 "file:data/fab_dashboard.sqlite?mode=ro" \
    "SELECT * FROM audit_log WHERE created_at > '<when your run started, UTC>';"
  ```

  **Only the admin, account and timetable paths leave a row there, and this line
  used to claim every write did.** Measured 11-25 by import: `lib/beta/audit.ts`
  is imported by `accounts.ts`, `auth-flows.ts`, `admin-commands.ts`,
  `account-removal.ts`, `notices.ts` and `slot-timetable-commands.ts`, and by
  nothing else. So retiring an account, issuing a temporary password, granting a
  capability, naming a 담당자, editing the notices and editing a timetable all
  leave a trail. The timetable one is the newest and arrives through
  `recordTimetableAudit`, in the same transaction as its write, so the trail
  cannot record a change the write did not make. Since 0078 `flow-shares.ts` is
  one more: making and stopping a link leave `flow_share.created` and
  `flow_share.stopped`.

  **A designer's own writes to a flow leave none.** All eighteen commands in
  `lib/beta/flows.ts` write no audit row: making a chip, adding or deleting a
  step, editing parameters, marking progress, duplicating a flow, closing one.
  Nor does the booking path, which D127 in `docs/beta-design-debt.md` holds, nor
  the deferral path, which `./slot-deferral.md` holds.

  So an empty `audit_log` does **not** mean the application was idle. It means
  no admin, account or sharing path ran. The owner signing in and adding four steps to
  his own chip moves the hash and writes nothing here, which is the second
  measurement above. Read the table to find out which admin action ran, and read
  the row counts to find out whether anything else did.
- Cleanup removes the instance and its database. It never removes `/tmp/fab-verify-evidence/`.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof pairs a screenshot with the button-label set from `control-fab drive buttons`.
- API proof includes the request, the response body and the status code.
- Mutation proof includes a second read, either `control-fab sql` or a fresh page load.
- Every driver call returns a `problems` array. Report it, and treat a non-empty one as a failure.
- Report an unreachable path with the attempted command and the unmet precondition. Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each file starts with an H1 and one paragraph of user-visible behavior, then exactly four H2 sections in this order. `Sub-features`, `How to get to it (user POV)`, `Driving it with control-fab`, `Gotchas`.

## Features

- [Introduction video](./intro-video.md) covers the optional preview after signup and on home, playback from sign-in and the home heading, and the poster on phones. Its probe is `fixtures/intro-probe.mjs`.
- [Link preview](./link-preview.md) covers the title, description and picture a messenger shows under a pasted link, asked for without a cookie.
- [Account lifecycle](./account-lifecycle.md) covers signup, the name in each language, the password reveal toggle, the approval gate, login, and the forced password change.
- [Admin account management](./admin-accounts.md) covers approve, decline, suspend, reactivate, delete, temporary passwords and the process-operator capability. Decline and delete are two different operations; the file says why.
- [Layout upload](./beta-layouts.md) covers the designer's own GDS uploads on the new surface: the per-layer areas, the preview, the server-side size cap, the storage allowance, ownership, delete, and the record's ⁝ menu: the 노광 시간 계산 calculator that prices a write off those areas before any chip exists, the tone conversion, and 정렬 마크 추가, which writes a second layout with alignment marks drawn on 99/0. New surface, both cookies. Its calculator is driven by `fixtures/exposure-calc-probe.mjs` on the scene `fixtures/exposure-layer-scene.sh` builds, and the menu's keys and the marks dialog by `fixtures/u291-layout-tools-probe.mjs`.
- [Chip flows](./chip-flows.md) covers the designer's own chips, the + dialog and the split-pane flow editor: the progress spine and the delete on the listing row, the flow's tags as `#tag` pills and the listing's tag search, then add, reorder, duplicate, delete, the per-step parameters, the spin stages of one coat, the recommended flow a designer lays down on an empty rail, and the rail at nineteen steps. New surface, both cookies. Its recommended-flow scene is `fixtures/recipe-scene.sh`.
- [Sharing a flow by link](./flow-share.md) covers ⁝ → 링크 공유 at the head of a flow: the thirty-day read-only link, copying and stopping it, the two logins in front of it, the page it opens, and the one page for a link that does not open. New surface, both cookies. Its scene is `fixtures/flow-share-scene.sh` and its probe `fixtures/flow-share-probe.mjs`.
- [Flow files](./flow-files.md) covers ⁝ → JSON 받기 and + → 파일 입력, the guide and the example for an assistant, and making a new flow of a file: everything wrong with it at once, the preview of what would go in, and the refusal to make another plan than the one that was seen. New surface, both cookies. Its scene is `fixtures/flow-file-scene.sh` and its probe `fixtures/flow-file-probe.mjs`.
- [Booking a step into a slot](./bookings.md) covers the preflight a designer reads the moment they pick a slot, the slot's layout requirements checked at that boundary and nowhere else, the exposure estimate taken from the analyzer's measured per-layer area, the refusals with both numbers, and the operator-guaranteed band. New surface, both cookies. Its fixtures are built by `fixtures/make-booking-gds.py` and its scene by `fixtures/booking-scene.sh`.
- [The commission](./commissions.md) covers the question asked at chip creation, the body of three steps an e-beam slot takes, the warning an unslotted commission carries, and the rule that CVD and dicing slots stay open to every chip. From 0013 those two are dates rather than windows, so they ration nothing and a booking into one reserves no minutes. New surface, both cookies. From 42 there is no separate control that makes a commission and a badge beside the chip's name says which answer the chip holds. From 0029 a member's parameters are the designer's own again, because the condition library that used to write them is withdrawn. Its scenes are `fixtures/commission-scene.sh` and, for the add tray and the badge, `fixtures/recipe-scene.sh`.
- [JobMaker](./job-maker.md) covers the pattern list of a Batch: one drawing on several lines, each with its own layers, which is how two layers of one drawing run at two doses in two Jobs. New surface, both cookies.
- [The PDF downloads](./pdf-downloads.md) covers ⁝ → 플로우 PDF and the two Job PDF buttons: a flow with its steps and Jobs, every Batch saved for a slot with the requests no Batch places named on the first page, and the one Batch on the screen in 모의 JobMaker. New surface, both cookies. Its scene is `fixtures/flow-pdf-scene.mjs` and its probe `fixtures/flow-pdf-probe.mjs`.
- [The first-use guides](./first-use-guides.md) covers the popup that opens once per account on 내 공정, 내 레이아웃, 공정 슬롯 and 모의 JobMaker, and the ? beside each heading that opens it again. The harness hides them unless told otherwise. Its scene is `fixtures/feature-guide-scene.sh` and its probe `fixtures/feature-guide-probe.mjs`.
- [The seats one e-beam loading holds](./loading-seats.md) covers the second thing an e-beam window rations. A loading seats four chips, two of which take only a plain exposure, so a window refuses a commission it has no seat for and shows the ceiling beside what is already against it. It also covers the loading count a 공정 관리자 sets when they open the window, the null that rations nothing, and the edit that may not drop the count under what the window already holds. New surface, both cookies. Its scenes are `fixtures/commission-scene.sh` and `fixtures/loading-seats-scene.sh`, which types a dose onto every body's exposure because that is what a window prices.
- [Moving a broken run's commitments to the next one](./slot-deferral.md) covers 미루기 and the operator-side screen it needed: what a slot is holding, whose chip each commitment is, and the seat figures. The operator chooses which flows move and to which later slot, placed or opened by hand. Filled in turn, an oxide or dicing date's work moves in one go and an e-beam window's spills into the slot after when one fills; another beam current prices the minutes again. Pressing twice moves nothing twice, and the designer's own panel says which run their work came out of. New surface, both cookies, the 공정 관리자 grant for the gesture. `defer-anywhere-scene.sh` sets up both kinds of slot.
- [The standing runs](./standing-runs.md) covers `/slots/timetables`, which only the site admin may open: the schedule of each of the four runs, stopping and resuming one run's placement, what a stopped run leaves open, and `지금 배치하기`. Its scene is `fixtures/run-placement-scene.sh` and its probe `fixtures/run-placement-probe.mjs`.
- [The process catalog](./catalog-entries.md) covers the list the process manager publishes: add, rename, the delete that either erases a row or keeps it, the re-registration that brings a kept row back, the fields nine of the thirteen catalogs carry, split across a 공정 항목 관리 tab and a 공정 레시피 관리 tab, a resist's uploaded spin curve, and the two things that reach past the page, which are the developer pairing narrowing an exposure step and a film's fixed thickness reshaping the CVD form. New surface, both cookies, admin for every write. Its scene is `fixtures/catalog-scene.sh`.
- [The machine registry](./equipment.md) covers 공정 장비: the process tabs and their row of machine cards, a machine's page, add and edit through one dialog with its spec rows, the photo, the 사용법 PDF, delete, and the 사용 가능/사용 불가 status. New surface, both cookies, the 공정 운영 권한 or the admin office for every write. Its scene is `fixtures/equipment-scene.sh`, and `fixtures/u327-equipment-gallery-scene.sh` after it fills the tabs.
- [The process step reference](./process-steps.md) covers the eleven cards at `/steps`, the page each one opens, the catalog options that moved off the index onto the types that draw on them, and what a step of each kind records. New surface, both cookies, no admin. Its scene is `fixtures/catalog-scene.sh`.
- [Design review](./design-review.md) is the one file here that asks whether a
  screen is any good rather than whether it works. Run it against every unit
  that changes what a person sees. Its questions are deliberately not
  predicates, because a report of passing predicates is how this surface shipped
  eighty-seven screenshots and every design problem in them. **While the surface
  is still being built it records taste findings instead of fixing them**, in
  three tiers that file defines, with the tier-3 pile in
  `docs/beta-design-debt.md`. The looking does not get deferred; only the
  fixing does.

## Not yet mapped

These are user surfaces with no recipe yet. A run that touches them is exploratory, not verified.

- `./admin_account`, which is interactive and currently only reachable by hand.
