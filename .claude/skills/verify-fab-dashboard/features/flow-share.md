# Sharing a flow by link

A designer chooses ⁝ → 링크 공유 at the head of a flow's page and makes one read-only link to that flow. Whoever has the link passes the shared password and their own account, then reads the flow as it stands at that moment. The link works for thirty days and 공유 중단 shuts it at once. There is one link per flow, and a link that does not open says the same thing whatever the reason.

## Sub-features

- `share-make` makes the link, with the end of its thirty days beside it. What was typed and not yet saved is saved first.
- `share-again` shows the link the flow already has, with the same end. Every opening reads it from the server, and shows no address while it does or when it cannot. `useFlowShare.tsx` stays mounted as the menu closes and reopens.
- `share-copy` copies the address, and leaves it selected when the browser blocks the copy.
- `share-stop` shuts the link. Making another gives a new address and the old one stays shut. It stops only the link the popup shows.
- `share-stale` is a tab left open. Its stop does not reach a link made since, and says so; its presses do not reach a flow that took a deleted one's number.
- `share-doors` sends a visitor with no cookie to `/login`, then to `/signin`, then back to the link.
- `share-read` shows the flow with nothing to press: planned values, equipment, memos, progress, measured values, and the layout's name and picture.
- `share-closed` is the one page for an unknown, expired or stopped link, for a flow that was deleted, and for one whose owner's account was deleted. A suspended owner's link stays open.
- `share-mark` prints `공유 중` on the flow's row in 내 공정 while its link opens.

## How to get to it (user POV)

- 내 공정, a flow, then ⁝ → `링크 공유` at the right of its head.
- The link itself, `/share/<token>`.

## Driving it with control-fab

Preconditions:

- `FAB_VERIFY_PORT` is exported and `control-fab start --build` has just made an empty instance.
- `services/gds-analyzer/venv/bin/python .claude/skills/verify-fab-dashboard/fixtures/make-exposure-layer-gds.py /tmp/fab-verify-$FAB_VERIFY_PORT/gds` has written the drawings. That interpreter is in the main checkout.

Steps:

- **Build the scene.** Run `fixtures/flow-share-scene.sh`. Its last lines are `1|링 공진기|5` and `2|빈 공정|0`. The accounts are `owner_fs`, `reader_fs` and `pending_fs`, the last one never approved.
- **Press everything.** Run `FAB_VERIFY_PLAYWRIGHT=<this skill>/playwright.mjs node fixtures/flow-share-probe.mjs <shot dir>`. It ends `all checks passed` and leaves sixteen pictures at 1440 and 400.
- **Make one by hand.** Every command says which flow the page showed: `control-fab sql "SELECT created_at FROM chips WHERE id = 1;"`, then `control-fab api POST /api/beta/flow-shares '{"type":"share","chipId":1,"createdAt":"<that>"}'` as the owner answers `{"share":{"token":...,"endsAt":...}}`. `"type":"read"` answers the same and writes nothing. `"type":"stop"` also takes `"token"` and answers `{"share":null}`, or `409 stale_state` when another link is live. A wrong `createdAt` is `404 not_found`.
- **See it run out.** The harness's own database may be written: `sqlite3 /tmp/fab-verify-$FAB_VERIFY_PORT/data/fab_dashboard.sqlite "UPDATE flow_shares SET created_at = datetime('now','-31 days'), expires_at = datetime('now','-1 days');"`. The link is then the closed page, the mark on 내 공정 is gone, and 링크 공유 offers `링크 만들기`.
- **Read the trail.** `control-fab sql "SELECT action, after_json FROM audit_log WHERE action LIKE 'flow_share.%';"` has one row for each making and each stopping, and no token in any. Deleting an account shuts its links without a row here; the deletion's own `account.command` row says it.

## Gotchas

- The probe changes the scene. Run it once per instance; a second run starts from a flow that already has a link.
- The space in `공유 중` is a no-break one, so a search for it with a plain space finds nothing.
- Both cookies are `sameSite: strict`. A link pressed on another website arrives without them and asks for the shared password again even in a browser that is signed in. Typing or pasting the address does not.
- `Referrer-Policy: no-referrer` is on `/share/<token>` as a header and in the page. Without the header the fonts, styles and scripts carried the address, because the browser asks for them before it reads the page.
- A reader who goes back to a shared page they had already opened may see it again after the link was stopped. The browser drew it from its own memory and asked nobody. It holds only what they had read, and reloading shows the closed page. Left as it is on purpose.
- Telling two flows with one number apart rests on `chips.created_at`, which counts seconds. One deleted and made again inside the same second is not told apart, which is D364.
- A flow's preview picture comes from the analyzer, so an instance with no analyzer shows the name and says there is no picture.
