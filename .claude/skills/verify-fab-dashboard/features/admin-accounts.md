# Admin account management

The one site admin approves or declines new accounts, suspends and reactivates existing ones, issues a temporary password, retires an account, and hands out the process-operator capability. Every row offers only the actions its current status allows, so an approved row and a waiting row look different at a glance. Each row names the person in the language the admin is reading, which is the English name when one was given and the primary name otherwise.

Removal is two operations and the line between them is approval. 반려 on a waiting row hard-deletes it, because that person never became a member: nothing is kept and the login ID is free again. 삭제 on a row that was once approved retires the account and keeps the person, so the display name and email every process record attributes work to survive, dimmed in a list of past members.

## Sub-features

- `admin-gate` keeps the page unreachable while no admin is installed, and refuses an ordinary account.
- `admin-approve` moves a waiting account to approved and changes the offered actions.
- `admin-names` renders every row in the reader's language, and falls back to the primary name for a person who gave no English one.
- `admin-decline` deletes a waiting account outright, with no confirmation and no trace.
- `admin-delete` retires an approved account behind a typed phrase, keeping the person and dropping the account.
- `admin-past-members` renders retired rows last, dimmed, with no actions.
- `admin-suspend` suspends an approved account and kills its live session on the next request.
- `admin-reset` sets a temporary password the admin types, and shows it back to them, because it exists on that screen and nowhere else.
- `admin-capability` grants and revokes the process-operator capability, including on the admin's own row.
- `admin-equipment-owner` names somebody as the lab's 담당자 of one machine, or takes it back. Oxide deposition and dicing hold one person each and the e-beam holds several, and the schema is what refuses a second. It confers no authority at all, which is the thing to check rather than the thing to assume.
- `admin-idempotent` makes a repeated click a no-op with no second audit row.
- `admin-self` refuses a status command aimed at the admin's own account.

## How to get to it (user POV)

- Sign in as the site admin and choose `관리자 메뉴` in the bar.
- Open `/admin/accounts` directly.

## Driving it with control-fab

Preconditions:

- `control-fab login` has run.
- At least one account exists in `pending`, from [Account lifecycle](./account-lifecycle.md).

- **The page is closed while no admin exists.** Run `control-fab api GET /admin/accounts`. The status is `307` to `/`, which is the fail-closed state, not an error.
- **Install the admin.** Create a second account through signup, then run `control-fab seed-admin verify_admin "VerifyAdmin_123"`. It prints `site admin is verify_admin`. This is the only scaffolding step; everything below is the real surface.
- **The admin signs in.** Run `control-fab account-login verify_admin "VerifyAdmin_123"`. The body is `{"next":"/account"}`.
- **Read the offered actions.** Run `control-fab drive buttons http://127.0.0.1:8099/admin/accounts /tmp/fab-verify/jar.txt`. A waiting row offers exactly `승인` and `반려`. An approved row offers `중지`, `임시 비밀번호 발급`, a process-operator button, a `장비 담당` disclosure and `삭제`, which is five controls; the three 담당 buttons, one per machine, are behind that disclosure and reach the page only once it is pressed. The admin's own row offers the capability button and the disclosure and no status button.

  **The three machine buttons used to be on the row and the count used to be seven.** D120 measured that run reaching the right edge of a 1440 window, and the way to shrink it was the expander grammar the surface had not defined. A recipe that counts a row's action set reads five now, and one that wants the 담당 buttons presses `<name> · 장비 담당` first. `drive audit` with that press as its click-labels argument is how both states are measured.
- **Approve.** Run `control-fab api POST /api/beta/admin/accounts/1/command '{"type":"approve","expectedFrom":"pending"}'`. The body is `{"changed":true,...}` with `"status":"active"`.
- **The same click again does nothing.** Repeat without `expectedFrom`. The body is `{"changed":false,...}` with an identical account object, and `control-fab sql "SELECT count(*) FROM audit_log WHERE action='account.command';"` has not moved.
- **The row's actions changed.** Re-run `drive buttons`. `승인` and `반려` are gone and the approved set has replaced them.
- **A stale click is refused.** Send `{"type":"approve","expectedFrom":"pending"}` again. The status is `409` with `stale_state`.
- **Decline deletes the row.** Run `control-fab api POST /api/beta/admin/accounts/<id>/command '{"type":"decline","expectedFrom":"pending"}'`. The body is `{"changed":true,"account":null}`, and `control-fab sql "SELECT COUNT(*) FROM users WHERE id=<id>;"` is `0`. The trail survives the row: `control-fab sql "SELECT after_json FROM audit_log WHERE action='account.declined';"` names the login ID, both names and the email. Signing up again with that same login ID now answers `{"status":"pending"}`.
- **Decline refuses to orphan a file.** Insert a `layout_files` row for a pending account with `control-fab sql`, then decline it. The status is `500` and `control-fab sql` shows both the account and the file still there. A pending account can hold no session and so can own no file; this path exists because the operation asserts that rather than assuming it.
- **Both names are visible at once.** With one account holding both names and another holding only the primary one, run `control-fab shot /admin/accounts admin-accounts-ko light 1440`, then `control-fab drive click http://127.0.0.1:8099/admin/accounts EN <out.png> /tmp/fab-verify/jar.txt` to throw the toggle and shoot the same list in English. The two-named row reads differently in the two shots; the one-named row reads the same in both. The retired rows under 지난 구성원 follow the same rule, because a name is the person and retirement keeps it.
- **Delete retires an approved account.** The phrase is `<name>을 삭제합니다.` in Korean, with 를 after a name whose last syllable has no final consonant, or `Delete <name>.` in English. Run `control-fab api POST /api/beta/admin/accounts/<id>/command '{"type":"delete","confirmPhrase":"김하나를 삭제합니다.","expectedFrom":"active"}'`. The body carries `"status":"deleted"` and `"username":null`.
- **Every phrase that names the person is accepted.** For somebody holding both names there are four of them, each stored name in each language: `김하나를 삭제합니다.`, `Delete 김하나.`, `Kim Hana을 삭제합니다.` and `Delete Kim Hana.`. Retirement is terminal, so proving all four takes four accounts with the same pair of names. The dialog shows only the one for the language the admin is reading, which `control-fab drive click <url> "<name> · 삭제" "" <jar>` prints in its `text`.
- **The phrase is checked on the server.** Send the same command with the wrong particle, with another person's phrase in either language, with an English phrase invented for somebody who has no English name, with `""`, and with the field missing. Every one but the last is `400` `confirmation_mismatch`, the last is `400` `invalid_input`, and `control-fab sql` shows the account untouched after each.
- **Everything the account owned is gone and the person is not.** After a retirement, `control-fab sql "SELECT display_name, email, username, password_hash, status, deleted_at FROM users WHERE id=<id>;"` keeps the first two and NULLs the credentials. The `layout_files` rows, the `user_sessions` rows, the `slot_operator_grants` row and the `login_attempts` rows for the released login ID are all `0`, and `/tmp/fab-verify/data/layouts/u<id>` is gone while `/tmp/fab-verify/data/layouts` still stands.
- **A capability the retired account granted still stands.** Move the office with `ADMIN_TARGET_USERNAME=<other> npx tsx scripts/admin-account.ts transfer --db /tmp/fab-verify/data/fab_dashboard.sqlite` so somebody else can retire the grantor, then join the grant back to its grantor: `control-fab sql "SELECT g.user_id, g.granted_by, u.display_name, u.status FROM slot_operator_grants g JOIN users u ON u.id = g.granted_by;"`. The row resolves to a `deleted` person, which is the point of keeping the row.
- **Retirement is terminal.** Repeat the delete. The status is `409` `illegal_transition` with `"current":"deleted"`, not a no-op.
- **Suspend kills the live session.** With that account logged in, suspend it, then make any request with its cookie. The status is `403` `account_blocked`, and `control-fab sql "SELECT count(*) FROM user_sessions WHERE user_id=<id>;"` shows the row was revoked in the same transaction.
- **The admin cannot target itself.** Send `{"type":"suspend"}` at the admin's own id. The status is `409` `admin_self_target`.
- **The temporary password is readable while it is typed.** The box is behind a button, so open it first: `control-fab drive reveal http://127.0.0.1:8099/admin/accounts temporaryPassword "TempPass_777" <out.png> /tmp/fab-verify/jar.txt "<name> · 임시 비밀번호 발급"`. The input goes `password` to `text`, `masked` goes `disc` to `none`, and the account's status does not move, because the eye is a `type="button"` and sends nothing.
- **Capability is not the office.** Grant the admin the capability with `{"type":"set_slot_operator","granted":true}`, then confirm with `control-fab sql "SELECT user_id, granted_by FROM slot_operator_grants;"`. Holding the office said nothing about the capability until this call.
- **Naming a 담당자 is neither.** Run `control-fab api POST /api/beta/admin/accounts/<id>/command '{"type":"set_equipment_owner","stepType":"cvd","named":true}'`. The body carries `"equipment":["cvd"]` and `control-fab sql "SELECT step_type, user_id, named_by FROM equipment_owners;"` has the row. The same call at a second account answers `409` `equipment_owner_taken`, because `담당자는 1명` for oxide deposition and dicing; `ebeam_litho` takes as many as the lab names. Repeating a call that already holds answers `{"changed":false}` and writes no second audit row. A waiting row and a retired one both answer `409` `illegal_transition`, because the screen offers the button on neither and declining a named waiting row would be refused by the foreign key.
- **And it hands out nothing.** With that account named for all three machines and no `slot_operator_grants` row, sign in as them and run `control-fab api POST /api/beta/slots '{"type":"open","stepType":"cvd","schedule":{"kind":"unrationed","onDate":"<a day>"},"beamCurrentNa":null,"operatorMemo":null,"requirementSet":null}'`. The status is `403` `forbidden` and `control-fab sql "SELECT COUNT(*) FROM slots;"` has not moved. This is the one thing about the 담당자 that could break silently.
- **The retired row is a record, not a queue entry.** Re-run `drive buttons`. The retired row adds no labels at all, and the page renders it under 지난 구성원 after every live row.
- **Proof.** Run `control-fab shot /admin/accounts admin-accounts-light light 1440`, the same in `dark`, and once at width `400`. `problems` is empty in all three. For the confirmation dialog, `control-fab drive click <url> "<name> · 삭제" <out.png> /tmp/fab-verify/jar.txt` opens it without sending anything: the label set gains 실행 and 취소, and the page shows the exact phrase to type.
  The two answers carry the person as well: their **text** is still 실행 and 취소
  while their accessible names are `<name> · <command> · 실행` and `… · 취소`, so
  `drive buttons`' `labels` reads the same and only `controls` and `drive click`
  changed. Its warning reads in danger red, which `control-fab drive colors <url> '{"warning":".record:has(input) p.notice-error"}' "<name> · 삭제" <out.png> /tmp/fab-verify/jar.txt` reports as `rgb(156, 43, 36)`.

## Gotchas

- The shared site password opens the site and nothing more. `/admin/...` and `/api/beta/admin/...` read the admin office off the signed-in account, whichever of the two site passwords was typed.
- `seed-admin` writes the database directly. Never use it to prove a behavior; it exists only because `./admin_account` is interactive.
- The admin's own row shows the capability button but no status buttons. That is the self-target guard, not a rendering bug.
- Decline asks nothing before it deletes, deliberately. There is no history to protect on a row that was never approved, and a confirmation would be the only thing standing between the admin and a correct action.
- **A row's controls now all begin with the person's name**, so `drive click` with
  `<name> · 삭제` opens that person's row. Measured by the round that made it so:
  `drive buttons` reports 27 controls with `collisions: []`, and pressing the third
  row's `중지` moved that one row of five in `users` and wrote one `audit_log` entry.
  **Two accounts with the same display name send you back to the first row**, which
  is the half of D162 that is still open; that round hit it, drove `김하나 · 삭제`
  on a roster holding two of them, and could not choose which one retired.
- `control-fab sql` runs sqlite3, which leaves `foreign_keys` OFF. Proving that `site_admin.user_id` restricts the admin's own deletion needs `control-fab sql "PRAGMA foreign_keys=ON; DELETE FROM users WHERE id=<admin>;"` in one statement, which answers `FOREIGN KEY constraint failed`.
- The office cannot retire itself, so retiring whoever granted a capability means moving the office first. `./admin_account transfer` only accepts an `active` target, so a retired account can never take the office back.
- The offered action set is narrower than the server accepts. `suspend` is legal from a waiting row but is not offered there. A test that asserts the two sets are equal will fail correctly.
- A temporary password never appears in a response body or an audit row. Do not look for it there. The admin's own screen is the only place it is readable while it is being typed, which is why that box has an eye.
- The accepted phrase set widens with the second name and does not weaken the check. Every phrase in it is derived from a column on that one row, so none is guessable without reading the row, and all of them name the same person. The phrase is there to make the deletion deliberate, not to be a secret.
- The row name follows the client language toggle, while the bar's name follows the `lang` cookie the server read. The toggle sets the cookie and calls `router.refresh()`, so they agree; a jar with no `lang` line renders Korean however the last browser run ended.
- `account.declined` records both names. The row is gone by the time that trail is written, so the English name would otherwise be lost with it.
- A 담당자 row is not a grant and is deliberately not named like one. The table is `equipment_owners` with a `named_by` column, where the capability is `slot_operator_grants` with a `granted_by` column, and `lib/beta/session.ts` never reads the first. A test reads that file off disk and fails if it ever does.
- Retiring an account clears its `equipment_owners` rows beside its capability grant, and leaves `slots.owner_user_id` alone. The first is the roster, the second is attribution, and 0002's rule covers only the second.
