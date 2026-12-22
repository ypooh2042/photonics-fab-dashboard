# Evidence and cleanup

Read this when you are deciding whether a run proves the change, when `problems` holds a line, or when `stop` refuses.

- [What counts as proof](#what-counts-as-proof)
- [The `known:` exception](#the-known-exception)
- [What `stop` refuses](#what-stop-refuses)

## What counts as proof

Artifacts land in `/tmp/fab-verify-evidence/` and survive `stop`. Override with `FAB_VERIFY_EVIDENCE`.

Proof standards for this repo:

- Exercise the real route. `POST /api/beta/admin/accounts/<id>/command` is the user path; a direct `UPDATE users` is not.
- Capture the action and the resulting state. For a status change that means the button set before, the button set after, and the row read back with `control-fab sql`.
- Verify the side effect next to what is visible. A screenshot of a changed page is half a proof; the matching `audit_log` row or `users.status` is the other half.
- Every `shot`, `buttons` and `click` returns a `problems` array. It collects console errors, console warnings and page errors. **Every line must be empty or start with `known:`.** That prefix is the one recorded exception, it is what the exit status skips, and it exists because a layout whose row outlived its bytes fails every gate and is not a defect: the popover asks for `/api/beta/files/<id>`, Chromium logs a console error for the 404 and no component can stop it, while the figure falls back to a rectangle and the sentences stay right. Measured on the unit 144 run, `problems` came back holding that one line with the page otherwise correct. It is keyed on the resource's own URL, not on the sentence: measured on `/layouts`, a 404 on `/api/beta/files/99999` and one on `/api/beta/nothing-here` print identical text and differ only there, so **a 404 anywhere else still fails the run** and this one is still printed rather than quietly gone. **And the URL is not enough on its own**: `file-404.mjs` reads this instance's database, and the line is `known:` only when that `layout_files` row is soft-deleted or its bytes are missing from the disk. A live row with its bytes present was refused, and an id with no row was never stored, so both fail the run, and every such line now says which of the three it was.
- `shot` also returns `overflow`, the document's `scrollWidth` and `scrollHeight` beside its `clientWidth`, `clientHeight` and the body's own `scrollHeight`. A horizontal overflow is a pass only when the two widths are equal, because a `fullPage` screenshot grows to the scrollable area and so hides the overflow it should show.
- **The vertical half is `scrollHeight` against the body's, never against the viewport**, because a page with more content than the viewport scrolls and is not a defect. The body's scroll height grows with the content, so the two agree on a healthy page: measured across `/`, `/chips`, `/chips/1`, `/chips/2`, `/layouts`, `/slots` and `/account` the difference is 0 on all seven, `/`'s genuinely scrolling 1053 included. On the 44-step flow D197 was written for it was 441, where a `position: absolute` card with no positioned ancestor had left the body's layout and the page scrolled through that much white — and the verb reported the two widths, `problems: []`, and exit 0, so a tall white image passed every gate and shipped. The difference now goes into `problems`. Reproduced on `/chips` with `.record` forced to `position: absolute`: 2528px of document against 900px of body, named in `problems`, exit 1, where the same page and the same injected shape gave `{scrollWidth: 1440, clientWidth: 1440}` and exit 0 before. `FAB_SHOT_INJECT_CSS` is the hook that put the shape there, for the reason `drive reach` carries its own: a gate nobody has seen fire is not a gate.
- Name the feature file and entry point the artifact came from.

## The `known:` exception

**A 404 ON `/api/beta/files/<id>` USED TO PASS AS `known:` WHATEVER CAUSED IT,
AND A PERMISSION REFUSAL HID BEHIND IT.** The exception exists for a row whose
bytes are gone, and the route answers a reader it refuses with the same 404, so
an operator's refusal went through passing runs until 37d64c9. `drive.mjs` and
`pattern-pick-probe.mjs` now ask `file-404.mjs`, which reads the harness
database: `known:` only for a soft-deleted row or missing bytes. Measured by
u268 on 2026-12-16 on `/layouts` with a designer's preview pointed at
another account's live file: master's `shot` printed `known:` and exited 0, the
branch prints `... so this is a refusal` and exits 1, and the same page with the
bytes moved aside or the row soft-deleted is still `known:` with exit 0.

## What `stop` refuses

**THE REMOVAL IS GATED ON THIS DIRECTORY BEING YOURS, AND IT WAS NOT.** The pid check lived inside the pidfile branch while the `rm -rf` sat outside it, so a teardown pointed at a directory it did not own deleted that run's database whether or not it had found a pid to kill. Measured: two delegates wrote a wrapper of the same name into the shared scratchpad, the later `FAB_VERIFY_PORT` won, and a run on 8096 tore down 8090 — and the only reason nothing was lost is that 8090 was already down, which is exactly the case the old gate let through, because with no pid to find there was nothing left to refuse on. Reproduced on a decoy directory: the old `stop` with `FAB_VERIFY_PORT=8093` and `FAB_VERIFY_DIR` naming another run printed only `evidence kept at …`, exited 0 and removed `data/` and `serve/`.

`start` now stamps `$FAB_VERIFY_DIR/port` with the port it owns, and `stop` refuses three ways. A stamp that disagrees with `$FAB_VERIFY_PORT` refuses and names both numbers. A directory holding an instance with **no** stamp refuses, because no `start` of this version made it. A pid answering on the port that no pidfile here claims refuses, because this directory did not start it. An instance started before this change has no stamp, so write the port into that file by hand or remove the directory yourself.
