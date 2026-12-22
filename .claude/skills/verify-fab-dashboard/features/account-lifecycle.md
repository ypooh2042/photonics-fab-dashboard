# Account lifecycle

A designer creates their own account, waits for the site admin to approve it, then logs in. The account is unusable until approval, and an admin-issued temporary password forces a change before anything else is reachable. There is no email anywhere in this flow, so every signal reaches the person through the site itself. An account can also stop existing, in two different ways, which [Admin account management](./admin-accounts.md) owns. The form takes a name in each language and an eye that shows the password being typed, because nothing here can be checked by mail afterwards.

With no cookies, visit `/signin`. At `/login`, fill `연구실 공용 비밀번호` and press `계속`. A wrong password shows the error in place. The verification password returns to `/signin`, headed `개인 계정 로그인`. The account submit button still says `로그인`.

## Sub-features

- `signup-create` creates a pending account from the signup form.
- `signup-name-en` records an optional English name, and stores NULL when the box is left blank.
- `password-reveal` shows and re-hides a typed password on every box that takes one, and conceals it again when the form is sent.
- `signup-duplicate` refuses a login ID that is already taken.
- `login-blocked` refuses a pending or suspended account with the reason the admin recorded.
- `login-retired` refuses a retired account indistinguishably from a login ID that never existed.
- `login-active` issues a session and lands on the account page.
- `password-forced` confines a `reset_required` account to the password page until it changes its password.
- `logout` ends the session.

## How to get to it (user POV)

- Open `/signin` and choose `계정 만들기`.
- Open `/signup` directly.
- Submit the login form at `/signin`.
- Choose the display name in the bar to reach `/account`, then `로그아웃`.

## Driving it with control-fab

Preconditions:

- `control-fab doctor` reports `own password 200`.
- `control-fab login` has run, so the shared-password cookie is in the jar.
- No account exists with the login ID this recipe uses.

- **Create the account.** Submit the signup form. Run `control-fab api POST /api/beta/account/signup '{"displayName":"Verify One","username":"verify_one","email":"verify.one@lab.example","password":"VerifyPass_123","passwordConfirm":"VerifyPass_123"}'`. The body is `{"status":"pending"}` with status `200`. `displayNameEn` is optional and may be left out entirely.
- **A name in each language, through the form itself.** Run `control-fab drive form http://127.0.0.1:8099/signup '{"displayName":"김하나","displayNameEn":"Kim Hana","email":"verify.hana@lab.example","username":"verify_hana","password":"VerifyPass_123","passwordConfirm":"VerifyPass_123"}' 만들기 "" /tmp/fab-verify/jar.txt`. The text carries the done notice and `problems` is empty. Read it back with `control-fab sql "SELECT display_name, quote(display_name_en) FROM users WHERE username='verify_hana';"`, which is `김하나|'Kim Hana'`.
- **A blank English name is NULL, not an empty string.** Send the same form with `"displayNameEn":"   "` under another login ID. `control-fab sql "SELECT quote(display_name_en) FROM users WHERE username='verify_blank';"` is `NULL`. Which name each language then shows is [Admin account management](./admin-accounts.md)'s to prove, because the list is where both are visible at once.
- **The reveal toggle.** Every password box on this surface has one: `password` and `passwordConfirm` on `/signup`, `password` on `/signin`, and `currentPassword`, `newPassword` and `newPasswordConfirm` on `/password`. Run `control-fab drive reveal http://127.0.0.1:8099/signup password "VerifyPass_123" /tmp/fab-verify-evidence/reveal.png /tmp/fab-verify/jar.txt`. It types the password, moves the caret two characters left, clicks the eye, and clicks it again. `before` and `hidden` read `"type":"password"` with `"masked":"disc"`, and `revealed` reads `"type":"text"` with `"masked":"none"`. Across all three, `focused` is the input, `selectionStart` stays where the caret was, and `url` does not change. Confirm nothing was sent with `control-fab sql "SELECT count(*) FROM users;"` before and after.
- **The login form's reveal needs a jar without an account cookie.** A live session redirects `/signin` to `/account`, and the driver then times out looking for the box. Keep the jar `control-fab login` writes before `account-login` adds to it, and drive the login form with that copy.
- **The forced-change page is where it matters most.** With the account in `reset_required`, drive each of `currentPassword`, `newPassword` and `newPasswordConfirm`. The status stays `reset_required` and the session count does not move across the clicks, which is how the eye is proven not to submit on a page whose submit would change the password.
- **A submit conceals it again.** Run the same `drive form` command with a login ID that is already taken and `reveal` as a sixth argument, which clicks both eyes before submitting. The text carries `이미 사용 중인 로그인 ID입니다.`, `inputTypes` has both password fields back at `password`, and the user count has not moved. `problems` holds the 409 the browser logged, which is this check's own stimulus.
- **Confirm the stored state.** Run `control-fab sql "SELECT id||' '||username||' '||status FROM users;"`. One row reads `verify_one pending`.
- **Reuse of the login ID is refused.** Repeat the same signup call. The body carries `username_taken` and the status is a 4xx.
- **A pending account cannot log in.** Run `control-fab api POST /api/beta/account/login '{"username":"verify_one","password":"VerifyPass_123"}'`. The body is `{"error":{"code":"account_blocked","status":"pending"}}` with status `403`, and no `fab_user` cookie is written.
- **Approve it.** Follow [Admin account management](./admin-accounts.md) to install an admin and approve this account.
- **The approved account logs in.** Run `control-fab account-login verify_one "VerifyPass_123"`. The body is `{"next":"/account"}`.
- **Proof.** Run `control-fab shot /account account-after-approval light 1440`. The page names the display name and the account status, and `problems` is empty. Read the state back with `control-fab sql "SELECT status, last_login_at FROM users WHERE username='verify_one';"`.
- **Forced password change.** Have the admin issue a temporary password, then log in with it. The login body is `{"next":"/password"}`, and `control-fab api GET /account` answers `307` to `/password` until the password changes.
- **A retired account cannot log in.** Retire it through [Admin account management](./admin-accounts.md), then run the same `account-login` with the password that worked a moment ago. The body is `{"error":{"code":"invalid_credentials"}}` with status `401`, byte for byte what an unused login ID answers. Read it back with `control-fab sql "SELECT username, password_hash FROM users WHERE id=<id>;"`, which is `|`: both columns are NULL, so no row can match the lookup at all.

## Old addresses

- **An address from when the site lived under `/beta` still arrives.** `curl -s -D - -o /dev/null http://127.0.0.1:8099/beta/chips/3?step=7` answers `307` with `location: /chips/3?step=7`, `/beta/login` goes to `/signin`, and bare `/beta` goes to `/`. Read the raw header for that last one: an empty `location` is the defect it once had, and no unit test sees it.

## Gotchas

- `control-fab login` must run before any account call. The signup and login forms sit behind the shared site password, so skipping it answers `401` and looks like a broken account rather than a missing cookie.
- Both cookies are httpOnly. A jar parser that drops `#` lines drops `#HttpOnly_` entries and you will screenshot a logged-out page that still returns 200.
- The password policy is a 10 character minimum here, while the root `password_change` script enforces 8. That difference is deliberate; do not "fix" it when a short password is refused.
- A blocked login records its attempt as a success, because the password was right. Do not expect the throttle counter to move.
- Login answers identically for an unknown login ID and a wrong password, and always runs one bcrypt compare. A timing difference between the two is a defect, not a quirk.
- The reason the admin recorded is shown only after the right password. A wrong password answers `invalid_credentials` with no reason.
- A retired account never reaches that reason, because the lookup is by username and a retired row's username is NULL. There is no status check in the login path to assert on; the absence of a match is the mechanism.
- `drive buttons` reads text content, so the eye comes out as an empty label and cannot be clicked by name. `drive click` and `drive reveal` match the accessible name instead, which is `비밀번호 표시` or `비밀번호 숨기기` depending on the state.
- A blank English name is stored as NULL. `SELECT quote(display_name_en)` tells NULL from `''` in one read, and `WHERE display_name_en = ''` matches neither.
- A declined signup has no login behaviour at all to test, because the row is gone. Its login ID is immediately free for a new signup, which is what to assert instead.
