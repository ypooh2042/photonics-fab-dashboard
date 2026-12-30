# Sharing a flow by link

A designer presses 공유 at the head of a flow's page and makes one read-only link to that flow. Whoever has the link passes the shared password and their own account, then reads the flow as it stands at that moment. The link works for thirty days and 공유 중단 shuts it at once. There is one link per flow, and a link that does not open says the same thing whatever the reason.

## Sub-features

- `share-make` makes the link, with the end of its thirty days beside it. What was typed and not yet saved is saved first.
- `share-again` shows the link the flow already has, with the same end.
- `share-copy` copies the address, and leaves it selected when the browser blocks the copy.
- `share-stop` shuts the link. Making another gives a new address and the old one stays shut.
- `share-doors` sends a visitor with no cookie to `/login`, then to `/signin`, then back to the link.
- `share-read` shows the flow with nothing to press: planned values, equipment, memos, progress, measured values, and the layout's name and picture.
- `share-closed` is the one page for an unknown, expired or stopped link and for a flow that was deleted.
- `share-mark` prints `공유 중` on the flow's row in 내 공정 while its link opens.

## How to get to it (user POV)

- 내 공정, a flow, then `공유` at the right of its head.
- The link itself, `/share/<token>`.

## Driving it with control-fab

Preconditions:

- `FAB_VERIFY_PORT` is exported and `control-fab start --build` has just made an empty instance.
- `services/gds-analyzer/venv/bin/python .claude/skills/verify-fab-dashboard/fixtures/make-exposure-layer-gds.py /tmp/fab-verify-$FAB_VERIFY_PORT/gds` has written the drawings. That interpreter is in the main checkout.

Steps:

- **Build the scene.** Run `fixtures/flow-share-scene.sh`. Its last lines are `1|링 공진기|5` and `2|빈 공정|0`. The accounts are `owner_fs`, `reader_fs` and `pending_fs`, the last one never approved.
- **Press everything.** Run `FAB_VERIFY_PLAYWRIGHT=<this skill>/playwright.mjs node fixtures/flow-share-probe.mjs <shot dir>`. It ends `all checks passed` and leaves twelve pictures at 1440 and 400.
- **Make one by hand.** `control-fab api POST /api/beta/flow-shares '{"type":"share","chipId":1}'` as the owner answers `{"share":{"token":...,"endsAt":...}}`. `"type":"stop"` answers `{"share":null}`.
- **See it run out.** The harness's own database may be written: `sqlite3 /tmp/fab-verify-$FAB_VERIFY_PORT/data/fab_dashboard.sqlite "UPDATE flow_shares SET created_at = datetime('now','-31 days'), expires_at = datetime('now','-1 days');"`. The link is then the closed page, the mark on 내 공정 is gone, and 공유 offers `링크 만들기`.
- **Read the trail.** `control-fab sql "SELECT action, after_json FROM audit_log WHERE action LIKE 'flow_share.%';"` has one row for each making and each stopping, and no token in any.

## Gotchas

- The probe changes the scene. Run it once per instance; a second run starts from a flow that already has a link.
- The space in `공유 중` is a no-break one, so a search for it with a plain space finds nothing.
- Both cookies are `sameSite: strict`. A link pressed on another website arrives without them and asks for the shared password again even in a browser that is signed in. Typing or pasting the address does not.
- The page's own scripts and styles carry the address as their referrer, because the browser asks for them before it reads the page's `no-referrer`. They go to this server only. The picture's request carries none.
- A flow's preview picture comes from the analyzer, so an instance with no analyzer shows the name and says there is no picture.
