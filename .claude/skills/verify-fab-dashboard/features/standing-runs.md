# The standing runs

`/slots/timetables` is where the site admin says when the lab's four standing runs go out, stops or resumes the placement of each, and lays the next twelve weeks with `지금 배치하기`. The owner, 2026-12-28: `전자빔 공정의 정기 run 배치를 중단하면 규칙대로 배치하는게 아니라 담당자가 알아서 열도록 해야하는거지.` A stopped run is skipped by the button and by `npm run slots:place` alike, and its slots are opened by hand on `/slots`. A stop also closes the run's coming slots that nobody has reserved: `그래 함께 닫는 방향으로 가자.` New surface, both cookies, the admin office.

## Sub-features

- `office-only` answers 404 for the page and 403 for all three commands to everybody but the site admin. The 공정 운영 권한 alone is refused, and an admin without it is accepted.
- `stop-and-resume` sets one run's state through `POST /api/beta/slot-timetables/placement` with `{"timetable":"ebeam_window","placing":false}`. It is the state wanted and not a toggle, and only a change writes to `audit_log`, as `slot_timetable.placement_set`.
- `stop-closes-empties` closes, in the stop's own transaction, every slot the run placed that is open, on today or later, and holds no booking. A reserved one, a hand-opened one, a past one and another run's stay. The answer carries `closed`, and the `audit_log` row carries `closedSlotIds`. A second stop closes nothing and a restart opens nothing.
- `stop-asks-first` names the dates to be closed and counts the reserved slots that stay, with `중단하고 닫기` and `취소`. The switch keeps its name while the question is open, and pressing it again leaves the question like `취소` does. A run with nothing to close stops on the first press.
- `schedule-kept` leaves the schedule alone on a stop, and leaves the stop alone on a schedule save, from an old page too.
- `skipped-by-name` puts the stopped runs in the button's result after `중단됨`, and prints one `halted` line each in the CLI.
- `standing-slots` lists what a stopped run still has open and ahead, by the day each slot is on now, with its reservations and a link. These are the reserved ones, plus any whose reservation was withdrawn after the stop.
- `told-on-the-month` names the stopped runs in the sentence at the top of `/slots`, to grant holders and the admin only.

## How to get to it (user POV)

As the site admin, open 공정 슬롯 and press `정기 run 일정 고치기` at the end of the sentence under the heading. Each card has `정기 배치 중단` or `정기 배치 다시 시작`. After a restart, press `지금 배치하기` to put the slots on the calendar. It does not lay the closed occurrences again, each by its named day (`placed_for_date`); a slot that had been moved is closed on the day it was moved to, which is free.

## Driving it with control-fab

```
export FAB_VERIFY_PLAYWRIGHT=<repo>/.claude/skills/verify-fab-dashboard/playwright.mjs
.claude/skills/verify-fab-dashboard/fixtures/run-placement-scene.sh     # once, on a fresh start --build
control-fab shot /slots/timetables standing-runs light 1440
node .claude/skills/verify-fab-dashboard/fixtures/run-placement-probe.mjs <shots dir>
```

The scene leaves LP and the e-beam placing with nothing reserved, so either one's stop asks; PE stopped with nothing open; and dicing stopped with two slots left, one reserved and one emptied after the stop. It signs up `admin_rp`, `manager_rp` and `designer_rp`, and **the admin holds no grant**, which the other scenes' admins do.

The probe changes the scene, so take the pictures of the states first. It prints one `ok` or `FAIL` line per check and exits 1 on any failure.

## Gotchas

- **The switch's accessible name leads with the run**, as in `칩 다이싱 · 정기 배치 다시 시작`, because four of them stand on the page. `drive click` needs the whole name.
- **The sentence after a restart is the page's own state.** A reload loses it, so it is reached only by pressing the button, never by building data.
- **A stop spends the dates it closes.** Placing after a restart reports them as `이미 있던 슬롯` and the month stays empty on those days. Move the schedule, as the probe does, to see new slots.
- **Counting a stopped run's rows after a placement proves nothing** unless the schedule would have added some. The probe takes the e-beam weekly first, so the skipped weeks are real.
- **A build from before 0077 runs on the new schema and places a stopped run.** It never reads the column.
