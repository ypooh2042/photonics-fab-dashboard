---
name: verify-fab-dashboard
description: Drive the fab-dashboard web app for real and capture proof. Launches a throwaway instance on its own port with its own database, logs through both auth layers, exercises a user path, and screenshots the result. Reach for it before claiming any change to the site works, and whenever a test suite passes but nobody has looked at the page.
---

# Verify fab-dashboard

fab-dashboard is a Next.js 16 app serving a photonics lab. The site is `app/(beta)`, behind a shared site password (`/login`) **and** a per-user account (`/signin`). A FastAPI GDS analyzer runs beside it on `127.0.0.1:8003`, and several root scripts (`./admin_account`, `npm run db:migrate`) are user surfaces of their own.

A passing `npm run test:web` proves nothing about the page. This skill exists because a release shipped from this repo that no human or agent had looked at, and the owner found the problems by clicking.

## The rule that outranks everything else

`~/fab-dashboard/data/`, in the main checkout, holds live research data. Every flow, step and measured value the lab has recorded, every uploaded GDS, and the old site's records under `legacy/`. There is no staging copy of it.

Never point anything at it. `control-fab` refuses to start if its database path resolves inside that directory, and deleting a layout unlinks its stored files, so a verification run against the live file can destroy uploads. Work only through this harness, which builds its own database from scratch.

## Launch

```
<repo>/.claude/skills/verify-fab-dashboard/control-fab start            # serves the deployed build, ~15 s
<repo>/.claude/skills/verify-fab-dashboard/control-fab start --build    # builds the working tree first, ~2 min
```

`start` creates `$FAB_VERIFY_DIR/data/fab_dashboard.sqlite` from `db/schema.sql` plus every file in `db/migrations/`, mints throwaway passwords, and runs `next start` on `$FAB_VERIFY_PORT`. From an empty directory it reaches a usable, migrated, empty database. Ready means `GET /login` answers 200, which it polls for; the server's own "Ready" log line appears before the port accepts traffic.

Use `--build` whenever you changed code. Without it you are verifying the build that is already deployed, and `doctor` warns when the working tree is dirty and you did not build.

### Your own port, and why that is the only override you need

```
FAB_VERIFY_PORT=8095 control-fab start --build      # serves 8095 out of /tmp/fab-verify-8095
```

Several agents run against this repo at once, so **set `FAB_VERIFY_PORT` and check `ss -ltnp` before you pick a number.** 8001 is the live site and 8002, 8003 and 8005 are in use.

`harness-paths.sh` holds the three overrides, and `control-fab` and every scene in `fixtures/` source it, so they cannot disagree about which instance they are driving.

| variable | default | what it moves |
| --- | --- | --- |
| `FAB_VERIFY_PORT` | `8099` | the port, and with it the directory below |
| `FAB_VERIFY_DIR` | `/tmp/fab-verify`, or `/tmp/fab-verify-<port>` when the port is overridden | the database, cookie jar, credentials, serve copy and pidfile |
| `FAB_VERIFY_EVIDENCE` | `/tmp/fab-verify-evidence` | screenshots, which survive `stop` |

**The directory follows the port on purpose.** The two used to be independent, and everything a run owns except the port hangs off the directory. An agent overriding only the port therefore got its own server and shared the other run's database, jar and pidfile. Measured: the second `start` refused with `already running (pid N); stop it first`, naming the **first** run's pid, and the `stop` that invites then killed that process on a port this run had never named and deleted its database. The script was telling the agent to do the destructive thing. Setting only `FAB_VERIFY_PORT` is now sufficient and is the form to use. `stop` also refuses when the pid it recorded is not the one answering on its port.

**ONE VALUE DIVERGES AND IT IS THE DEFAULT.** `harness-paths.sh` builds the directory as `${FAB_VERIFY_DIR:-/tmp/fab-verify${FAB_VERIFY_PORT:+-$FAB_VERIFY_PORT}}`, and `:+` fires on any value that is set, including `8099`. So `export FAB_VERIFY_PORT=8099` points every later verb at `/tmp/fab-verify-8099` while a bare `start` owns `/tmp/fab-verify`, and `doctor` then answers `not started by this harness` about a server that is running fine. Measured three times in one night by three separate agents. **Either name a non-default port and set only that, or take the default by setting neither and passing `FAB_VERIFY_DIR=/tmp/fab-verify` if a script needs the path spelled out.** Exporting the default number is the one form that lies to you.

### From a git worktree

**Invoke the worktree's own copy of this script, not the main checkout's.** `control-fab` line 6 is `REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"`, so the tree it hard-links and builds comes from the **script's own path** and never from `$PWD`. Run `~/fab-dashboard/.claude/skills/verify-fab-dashboard/control-fab` from inside a worktree and it starts cleanly, passes `check-repo-isolation`, passes `doctor`, and serves **master**. Measured: an agent verifying a rewritten layout picker got a `drive click` back showing the old inline combobox, which reads exactly like the change having failed, and it cost a full round to find.

`.claude` is tracked, so every worktree has its own `control-fab`. Use `<worktree>/.claude/skills/verify-fab-dashboard/control-fab` and `REPO` resolves to the worktree.

The Orca worktree, where the work happens since 2026-12-23, has a `node_modules` of its own from `npm ci`, and `control-fab` uses that one. The rest of this section is about the other two directories there, and about all three in an agent worktree.

A worktree carries none of the gitignored directories, and three of them are load-bearing:

- `node_modules`. Handled. `control-fab` resolves the main checkout's through `git rev-parse --git-common-dir` and hard-links it into the serve copy, so `start --build` works from a worktree with nothing done by hand. Do not symlink one into the worktree; that writes into the tree under test.
- `services/gds-analyzer/venv`. Not handled, because `control-fab` never invokes it; only you do. Run `make-booking-gds.py` with the **main checkout's** `services/gds-analyzer/venv/bin/python`, which is the interpreter that has klayout. `git rev-parse --git-common-dir` names the main checkout from inside a worktree.
- `apps/web/.next`. This is why `start` **without** `--build` cannot work from a worktree at all: there is no prior build to serve. Measured, it fails with `Could not find a production build in the '.next' directory`. Always pass `--build` here.

**A `node_modules` AT THE WORKTREE'S ROOT MAKES `start --build` DIE, AND VITEST
IS A WAY TO GET ONE WITHOUT INSTALLING ANYTHING.** The hardlink above is guarded
by `[ ! -d "$SERVE_DIR/node_modules" ]`, so a directory of that name in the
worktree is copied in and the guard then skips the copy that would have put
`next` there. Measured on 2026-12-14: `npx vitest run <file> --root .` from a
worktree root writes `<worktree>/node_modules/.vite/vitest` and nothing else,
and the next `start --build` failed with
`/tmp/fab-verify-8110/serve/node_modules/.bin/next: No such file or directory`
and `build failed; full log at /tmp/fab-verify-8110/build.log`, which reads like
a broken harness rather than like a stray directory. `rm -rf <worktree>/node_modules`
is the whole fix. **Run the suite as `npm run test:web`**, which roots at
`apps/web` and writes `apps/web/node_modules/.vite`; CLAUDE.md records that one
as harmless and it is, because `$SERVE_DIR/node_modules` is what the guard looks
at. CLAUDE.md names `npm install` as the way a worktree gets a root
`node_modules`; this is the other way, and it costs the same round.

**Do not use `npm run dev`.** The beta surface does not hydrate in dev mode on this repo. `proxy.ts`'s matcher excludes `_next/static` but not `_next/webpack-hmr`, so the HMR websocket is gated, React never attaches, and every button is dead. This is pre-existing and affects nothing in production.

Teardown is `control-fab stop`.

## Doctor

```
control-fab doctor
```

Run it first whenever anything looks off. It prints the pid that owns the port, the database path and its row counts, and two login probes. The important line is `own password 200`. The throwaway password must open the instance; a 401 there means the exported hashes lost to `apps/web/.env.local` and the instance is reading live secrets rather than its own.

## Drive

```
control-fab login                                   # shared site password, writes the cookie jar
control-fab account-login <username> <password>     # beta account, adds the second cookie
control-fab api POST /api/beta/... '{"json":true}'  # authenticated request, prints body then status, exits 22 on 4xx/5xx
control-fab sql "SELECT ..."                        # read the verification database
control-fab drive buttons <url> /tmp/fab-verify/jar.txt [click labels]
control-fab drive click <url> "<exact button label>" <out.png> /tmp/fab-verify/jar.txt
control-fab drive form <url> '<fields json>' "<submit label>" <out.png> /tmp/fab-verify/jar.txt [reveal]
control-fab drive reveal <url> <input name> <typed> <out.png> /tmp/fab-verify/jar.txt [open label]
control-fab drive colors <url> '<selectors json>' <click labels|-> <out|-> <jar|-> [theme] ['<fields json>']
control-fab drive audit <url> <record selector|-> <jar|-> [theme] [width] [click labels]
control-fab drive rows <url> <record selector> <jar|-> [theme] [width] [click labels]
control-fab drive frame <url> <control selector|-> <jar|-> [theme] [width] [scope] [press labels]
control-fab drive fields <url> <scope|-> <jar|-> [theme] [width] [samples json] [click labels]
control-fab drive motion <url> <press labels|-> <jar|-> [theme] [width] [reduce] [click labels]
control-fab drive surfaces <url> '<selectors json>' <jar|-> [theme] [width] [click labels]
control-fab drive reach <url> <scope|-> <jar|-> [theme] [width] [open-by-keyboard name] [press labels]
control-fab drive upload <url> <input name> <file path> <submit label|-> <out.png> <jar>
control-fab drive drag <url> <handle name> <target handle name|+px|-px> <record selector|-> [out] [jar] [theme] [width]
control-fab drive press <url> <focus name> <space-separated keys> <record selector|-> [out] [jar] [theme] [width]
control-fab shot <path> <name> [light|dark] [width] [click labels]
control-fab seed-admin <username> <password>        # scaffolding, see below
```

Beside `control-fab`, one check that takes no instance:

```
check-repo-isolation [repo]    # nothing in the real repo may have a second name
```

Run it after every `start --build` and read its exit status. It is the gate on the one thing this harness can do that no test would catch, which is reach back into the real repository or the live data through a hard link. The entry in the traps section below says what it is for.

Both cookies are httpOnly and both are required for anything under `/`. `login` must run before `account-login`, because the account form itself sits behind the shared password.

**`api` exits 22 on a 4xx or 5xx, and it used to exit 0 on every status.** The body and the status still print, because a refusal's body is what says which field was wrong, but a scene under `set -e` now stops at the call that failed rather than carrying on. That silence cost a whole scene: `loading-seats-scene.sh` posted a dose the write schema had moved, took the 400, printed a table of empty dose cells, and left every booking through its window failing on `dose_missing` with nothing having reported anything. Measured on the real route, the bare key answers `{"error":{"code":"invalid_input","stepType":"ebeam_litho","issues":1}}` and 400, where the nested `exposures` form lands and the row reads back `{"exposures":[{"doseUcCm2":240}],"beamCurrentNa":2}`. **A scene that means to drive a refusal has to read the code it wants**, because it is no longer handed every code as success.

Prefer stable handles. `drive buttons` prints every visible button label on a page, which is how a row's offered action set is proven; `drive click` takes an exact accessible name, presses the control, and prints the label sets before and after, plus the page text, which is how a confirmation phrase is read back.

**`drive click` presses a link as well as a button.** The pen beside a chip's can is an `<a>` carrying the same kind of name as the can, and a button-only query left it unreachable: D33 records it, and the failure was not a refusal naming the label, it was a 30 s wait and a stack trace. A name that answers for nothing now exits 2 at once and prints every name on the page beside the one it was given.

**So does every press-first run, and for a while only `click` did.** The comma-separated run that `shot`, `buttons`, `colors`, `audit`, `rows`, `frame`, `fields`, `motion`, `reach` and `surfaces` all take last used to be matched with `getByRole("button")` in nine of those ten, so D33's failure came back through each of them. Measured on `/chips`: `drive audit` given the pen's own name `칩 1 의뢰 · 공정 편집` spent 31 s and died in `locator.click: Timeout 30000ms exceeded` with a stack trace, where the same call now takes 3 s and lands on the chip (`.record` goes 3 to 1 and `dangerCount` 3 to 1, which is the page having changed). **A name that answers for nothing is recorded in `problems` and the run carries on**, rather than throwing, so what comes back is the state a fresh load picks with a sentence saying so.

**A press is given longer than the surface's autosave, which is the whole of why an edit now lands.** The wait after each press is `FAB_PRESS_SETTLE_MS`, default 1200. It was 600 everywhere, and `FlowEditor.tsx`'s `AUTOSAVE_AFTER_MS` is 800, so an edit a run made and screenshotted was thrown away with the browser; `pagehide`'s `sendBeacon` does not survive `browser.close()` either. Measured on chip 1's e-beam step through `drive colors` with the layer dialog open, ticking `exposureLayer1/0` and pressing 확인: the row stayed `{"exposures":[{"doseUcCm2":300}]}` at 600 and reads `{"exposures":[{"doseUcCm2":300,"layers":[{"layer":1,"datatype":0}]}]}` at 1200. Check the row with `control-fab sql` anyway; the screenshot was never the half that was missing.

**`drive buttons` reports a name collision as a group.** Beside `labels`, which is the text form and what a recipe counting a row's action set reads, it prints `controls`, one entry per visible button, link and `role="button"` with the accessible name beside the text content, and `collisions`, one entry per name that answers for more than one control with the element each match was. The text form cannot show this and never could: an icon control's text is `""`, so two cans sharing one `aria-label` print as two blanks, which reads as two nameless controls rather than as one name answering twice. Measured on `/chips` with two chips named `run A3`: `labels` is 20 empty strings and two bar labels, and `collisions` is `run A3 · 칩 삭제` twice on `button.icon-btn.action-danger` and `run A3 · 공정 편집` twice on `a.icon-btn`, which is D33's own figure. A name that answers twice is a page no verb in this file can drive, because every one of them takes the first match.

**Its last argument is a run of controls to press first**, the same comma-separated one `shot`, `fields`, `motion`, `colors`, `audit`, `rows`, `frame`, `reach` and `surfaces` take, and this verb went without it the longest while needing it most. Both dialogs on this surface exist only after a press, so a name collision inside one could not be read at all: `collisions` is the verdict a row's naming is driven for, and a modal's rows were the one place it could not reach. Measured on the slot picker at unit 155, where two oxide windows of one day answered to one name and this verb reported an empty `collisions` for the page behind them.

`drive form` fills controls by name and clicks the submit button, so a signup is proven through the page rather than through the route behind it. A `<select>` is set by option value, a checkbox by `true` or `false`, a file input by a path on this machine, and a radio by the value of the member to check, because `page.fill` throws on all four. The radio arm is the one that made a whole form undrivable rather than one box: the new-chip form asks 의뢰 여부 as a group, so until it existed no verb here could complete that form at all, and the result's `selects` reports what every select on the page ended up holding and which option label that renders as. Its last argument, `reveal`, clicks every password toggle first, and its `inputTypes` then says whether the submit put them back. `drive reveal` drives one password field's eye and reports the input's type, its rendered masking, the focused element, the caret and the URL on each side of the click. Its last argument presses a button first, for a box that lives behind one rather than on the page.

`drive colors` reports the text colour, the background colour, the resolved type and the `box-shadow` the browser resolved for each named selector, so a notice that only exists after a refusal or inside a dialog can be read, and so can the one shadow the design doc allows. Its click argument is a comma-separated run of buttons. By default it fills the fields just before the last one, which is the order a person works in for a form behind a 추가: open, type, submit. **`@fill` is a reserved label that says where the typing goes instead**, for an edit whose save comes after something else has closed: `pen,도포 단계 1 · 단계 수정,@fill,닫기,저장` types inside the stage dialog, closes it, then saves. Without the sentinel the split is second-to-last exactly as before, so every older recipe still means what it did. The report's `filledBefore` names the press the typing landed in front of, and `clicked` lists what was actually pressed, so the sentinel never appears there. A stylesheet diff cannot settle a cascade question, because it says what was declared rather than which declaration won. The `font` it reports is there for one measured bug: a class naming a token pair that has no rule of its own passes `tsc` and `eslint` and renders at the inherited size, and three classes on the beta surface shipped that way.

**`drive colors` is also the one verb that reads CSS `outline`, and until
2026-12-14 nothing here read it at all.** Its per-selector `outline` gives
`width`, `style`, `color` and `offset` as the browser resolved them. This verb
rather than `surfaces`, because an outline is a question about which declaration
won: `surfaces` answers what the eye gets against the backdrop, and a ring is
drawn OUTSIDE the element's own box, over whatever neighbour is there, which is
the one thing `surfaces` says it cannot see.

**THE NUMBER IS NOT ALWAYS CSS PIXELS AND THE REPORT SAYS WHICH IT IS.**
Chromium resolves `outline-width` and `outline-offset` for an SVG element in
that element's own user units. Measured on a bare page on 2026-12-14: a `<g>`
inside `viewBox="0 0 44 44"` laid out at 600 CSS px reports
`outlineWidth: "2px"` and paints a **27.3 CSS px** ring held **27 px** off the
shape, while a `<div>` on the same page with the same declaration reports and
paints 2. So the report carries `userUnitPx`, which is null on an HTML element
and 13.64 on that `<g>`, and `paintedPx` beside it. `getBoundingClientRect` does
not grow by the ring either, which is why no other verb here ever stumbled over
one.

**`@focus ` IS A RESERVED PREFIX ON A SELECTOR**, spelled like this verb's own
`@fill`. A focus ring is the state most worth reading and the one a resting
cascade never holds. The focus is programmatic and `focusVisible` is reported
beside the figures, because Chromium only treats a scripted focus as a keyboard
arrival once the document has seen a key; when that flag comes back false, drive
a real Tab with `drive press`.

**Its `backgroundColor` is the element's own and is not what paints behind the text, and that is the trap behind D256.** It does not walk ancestors, so a line that sets no background of its own comes back transparent: measured on `/chips`, `.spine-peek` reports `rgba(0, 0, 0, 0)`, which is nowhere on screen. **Do not hand-combine it with `drive surfaces` to get a contrast ratio. `surfaces` already answers the whole question in one call**, because it walks the stack and reports the ink beside it: the same selector gives `ink: #1d1d1f`, `fill: #f5f5f7` and `inkRatio: 15.46`. Use `colors` for which declaration won and `surfaces` for what the eye gets.

`drive audit` reports the counts `features/design-review.md` asks for, so nobody reads them off an image again. It gives the document's height and width against the viewport's, the height per record for a selector you name, every visible control whose resolved colour carries `--color-status-danger` with the class and whether the danger is in the fill, the **border** or the text, the distinct button geometries sharing the first viewport, and any sentence the page says more than once. The danger hue is read from the token in the running page rather than written in, because it remaps in dark mode. Geometry excludes colour on purpose: two tones of one prominence are one shape, and the question is how many shapes a screen has, not how many colours.

**That middle word was `outline` until 2026-12-14 and the field held
`border-top-color`.** Reading `border` there is right -- every ring on this
surface is drawn with `border` -- but the name said a property this file could
not read at all, and an older note reading `danger 4개를 전부 outline+text로 셈`
is about the border. `drive colors` is where CSS `outline` is read.

**`repeatedNotices` reads a sentence whatever class carries it, and it used to read `.notice` alone.** That made it blind to the one page it was most needed on: the admin catalog's repeated empty state is a `<p class="meta">`, and measured on the seeded instance it stands there six times while this field returned `[]`. A blindness in the ruler is the worse half of that defect, because the page at least shows a reader the repetition. It now tallies the leaf text of every visible `.notice`, `.meta`, `.empty`, `.step-sum` and `[role="status"]`, and **carries the class list of each group out beside the count**, because a per-record fact line repeats once per record by design: on that page the two groups come back as `p.meta` × 6 and `p.record-facts.meta` × 2, and the class is what tells them apart. Read the class, not the count alone.

`drive rows` answers the one thing `audit` cannot, which is what a single record
costs and how far the control on it sits from the name it acts on. It gives the
record's own height, separated from the page's chrome, and the horizontal gap
from the last glyph of the record's name to the left edge of its
`.record-actions`, reported only when the two share a line. The gap is measured
over a `Range` across the name's contents rather than over its element, because
the element is a block filling its grid column and its own box ends where the
column does: measured that way a row with 363px of white between the name and
the button reports a 12px gap.

It takes the press-first run last as well, for the reason `buttons` does: the
slot picker's rows live inside a `showModal()` dialog, so the one verb that
says what a record costs reported `count: 0` on them and a row's width cost
could not be measured at all.

`drive fields` answers the one the other three leave out, which is whether a box
is sized to what goes in it. For every visible input, select and textarea in a
scope it gives the box width, the width of the widest realistic value measured
in that box's own font, and the slack between them. The value comes from the
caller's samples JSON, keyed by the control's `name`, because only somebody who
knows the domain can say what the widest realistic value is. It subtracts the chrome and
the native widget from the box before comparing, 24px for a number spinner or a
date picker and 21px for a select's arrow, both measured: counting the arrow as
nothing reported 20px of slack on a requirement-set box whose longest option was
visibly cut off in the screenshot taken the same minute. A textarea reports
`linesAtWidest` rather than a slack, because it wraps and a width under the
value's is not a defect there.

**A SELECT WITH NO SAMPLE HAS NO SLACK, AND READING ONE WAS READING AN
ARTIFACT.** The box grows to its widest option, so `roomPx - valuePx` is
structurally nothing. Measured over the three catalog boxes on chip 1's e-beam
pane: 0, 0 and -1, which set the page's `slackPx.min` to -1 and put
`전자빔 리소그래피 레시피: -1` in `clipped` for a box that is exactly its own
longest choice. A unit read 10px of that noise as a width budget and left D243
standing on it. So `slackPx`, `timesValue`, `clipped` and the page's min, median
and max now skip an option-sized select, and the arithmetic is kept under
`optionFitPx` per field and `optionSizedSelects` per page: on that same pane the
three come back as `112px box, widest option 66px, fit -1` and two at `fit 0`,
while `slackPx` drops from `{min: -1, median: 0, max: 23}` to `{min: 23, median:
23, max: 23}` and `clipped` empties. **A figure near zero there is the box doing
its job and a figure tens of pixels negative is an author-set width cutting a
choice off**, which is the one real defect this arithmetic can find. To get a
true slack for a select, pass it a `samples` entry: then the value is the
domain's rather than the box's own contents.

Its last argument is a comma-separated run of buttons to press first, which is
how a flow editor step other than the one a fresh load selects gets measured.
`shot` takes the same argument last, for the same reason: without it the only
state any theme or width could be shot in was whatever a fresh load picks.

`drive motion` answers the one question no screenshot can, which is whether
anything moves and whether two things move differently. It reports every element
under `.beta-root` whose resting cascade gives it a transition or an animation,
grouped and counted, with the properties and durations the browser resolved, and
it calls out any `transition` naming `all`, which is how a surface starts
animating things nobody chose. For each label it is given it then presses the
control with a real mousedown and samples the computed `transform` every frame
from inside the page, because a round trip through the driver takes longer than
the transition it would be trying to catch and can only ever report the end
state. The press reports the resting and pressed scale, the travel in pixels at
that element's own width, how long it took each way, and `framesInFlight`:
**zero frames in flight is a jump cut**, which is what this surface had before
any of it eased, and which reads in a still screenshot exactly like a transition.

A press is a real click, so the probe installs a capture listener on the document
that swallows it. Without that it would save the step, duplicate it and archive
the chip, and every press after the first would be measured on a page the probe
itself had changed. Check the side effect anyway, with `control-fab sql`.

Its `reduce` argument runs the whole thing with `prefers-reduced-motion: reduce`
emulated through Playwright's context, which is the only way to reach that media
query here for the same reason `colorScheme` is the only way to reach dark. A
page that honours it reports zero moving groups and a pressed scale of 1.

A press label is an accessible name, not the text `drive buttons` prints. The
admin catalog's 삭제 carries an `aria-label` of `<catalog> · <entry> · 삭제`, and
the bare text matches nothing. The catalog is in the name as well as the entry
because one chemical can sit in two catalogs, and two controls answering to one
name is a page nothing can drive.

`drive surfaces` answers the question a theme is made of, which is whether one
surface still stands off the one behind it. For each named selector it gives the
painted fill, the painted backdrop, each border that draws, and the text, every
one of them in CIE L*, with the separation between fill and backdrop as a signed
`deltaL`.

Three parts of that are load-bearing. **Painted**, because a fill that is
transparent or part-transparent shows the stack under it and that stack is what
the eye compares against: the frosted strip the bar replaced was a `color-mix`
at 80% and reading its declaration alone reported a colour that was nowhere on
screen, and the tiles' own tints still are. **L***, because
sRGB distance is not what an eye returns. The quiet capsule sits 5 sRGB units
off the canvas in light and 32 off it in dark, which sounds like a remap working
hard; in L* it is 1.7 and 14.4, and only the second pair says that one of them
is a button you cannot miss. **Signed**, because which way a surface steps is
half of what a theme decides, and a card lighter than its ground in light and
darker in dark is an inversion no unsigned figure can see.

Use it per pair rather than per page. A theme is right when each pair's
magnitude survives the remap, not when the hexes look plausible in a diff: on
this surface the rail, the selected step row, the notice and the utility card
all mirror within 0.4 of L*, and the two that did not were the only two that
looked wrong.

Two things it reports that are easy to skip. `matches` is how many elements the
selector hit, because it measures the first one and a class like
`.button-pearl-capsule` hits fifteen controls on the admin catalog. `opacity` is
the element's effective fade, multiplied down the tree, and it is folded into
the fill, the ink and every border. This stylesheet spends 0.45 on a disabled
capsule and 0.55 on the layout shelf's arrows and on a slot row with nothing
left to give.

**Folding it in is an order and not a multiplication, and getting the order
wrong cost two figures in opposite directions.** `opacity` makes an element and
its subtree one group: the group is drawn into a buffer where the element's own
background sits under its ink, and only then is the whole buffer faded onto what
lies outside. So a glyph is faded once, against the surface *outside* the fade,
not faded and then laid over a plate that carries the same fade again. Measured
on the shelf's arrow at 0.55 in light: the chevron read 2.25:1 against its own
plate where the rendered pixel at this verb's own device pixel ratio is 3.84:1,
and the 1px border read `#8a8a8e`, the colour the stylesheet declares, where the
pixel is `#bfbfc1`. A border never had the fade applied at all, because an
opaque colour composited over anything is itself. Both now read what the pixels
read.

**A figure for an element with no `opacity` anywhere above it does not move
under that fix**, which is what makes the rest of this file's recorded numbers
still comparable. Measured across `.flow-card`, `.flow-split`, `.step-row` and
`.button-secondary-pill` in both themes, every fill, `deltaL`, ink and border is
identical on both sides of the change.

**What it still cannot see is a ground that is not an ancestor.** Every figure
here is walked up the tree, so `backdrop`, `deltaL`, `ratio` and `inkRatio`
describe the stack the element sits *inside*. An element that floats over a
neighbour is measured against the wrong thing, and `position` is printed beside
the figures to say when to suspect it. The shelf's arrow is the case: it is
`absolute` over the card beside it, so in dark this verb reports the canvas at
`#0a0a0a` and `deltaL: 0` while the pixels under it are the preview's white, and
its `inkRatio` of 6.26 is the ink over a ground that is nowhere on screen
against the 4.42 the pixels give. A hit test does not fix this and was tried:
measured on that page, `elementsFromPoint` in the middle of a card inside the
shelf's `overflow-x: hidden` scroller returns the scroller and not the card, so
the flag it would set has a false negative on the one shape it exists for.
`fixtures/shelf-arrow-ink.mjs` answers by pixel and is the instrument for this.

One more thing the ink figure is not. It is the stroke at full coverage, because
a declared colour is what the cascade holds, and a thin glyph is antialiased to
less than that. The gap closes with the device pixel ratio, and this verb opens
at 2, where measured the chevron's stroke does reach its declared white. A
reader at ratio 1 sees less: 3.08 rather than 3.84 on that arrow, which is the
figure the fixture gates on and the reason it defaults to ratio 1.

**`fixtures/shelf-arrow-ink.mjs` can now be read at this verb's own ratio, and
could not before.** It indexes a device-pixel grid by CSS-pixel coordinates, so
at any ratio but 1 it read somewhere else entirely: forced to 2, it reported an
ink-vs-plate of **1.00** in dark, which is a chevron the same colour as its
plate, and **37 failures** on a build that passes at ratio 1. That left no ratio
at which a pixel reading and a cascade reading were about the same rendering, and
the unit that fixed D135 wrote a second probe rather than use this one. A CSS
pixel is now read at the centre of the device block it covers, which at ratio 1
is that pixel itself: measured over five widths and both themes, the whole report
is byte-identical on both sides of the change, so every figure recorded here
still stands. `FAB_SHELF_DPR` moves it, default 1, and at 2 the same run gives
4.47 light and 5.25 dark with 0 failures. **Those two are this fixture's first
ratio-2 figures and are not the 3.84 and 4.42 above**, which came from a
hand-written probe on one width and one ground; do not read the pairs as
agreeing or disagreeing until somebody re-measures the older one.

`deltaL` is computed before rounding, but `fillL` and `backdropL` are printed
rounded, so subtracting two of those yourself re-creates the error the verb
avoids: the dark bar and the frosted strip print 14.8 and 5.5, whose difference
is 9.3, and the pair is 9.2 apart. Compare the element you care about against
its own backdrop and read `deltaL`, or accept a tenth of slack when you compare
two printed figures.

**A fill figure does not settle a pair on its own.** `.button-secondary-pill` is
`background: transparent`, so it measures 0.0 off the canvas while the quiet
capsule beside it measures 2.3, and the pill still outranks it: the ranking is
in its 1px Action Blue border at 58.8. Read `borders` beside `deltaL`, and when
the two disagree the border is usually the one the eye is answering.

`drive frame` answers the two questions about a whole page that neither of the
others can. The first is how much of the window the content actually inks,
measured over a `Range` across every text node plus every control rather than
over the container, because a 980px column holding 212px of ink reports 980 by
any measurement of the box. The second is where a list's controls sit, grouped
by the list each one is in: a sawtooth is invisible per row and unmissable per
page, and a page of eight lists has eight right answers rather than one. It
also names the bands above the first piece of content, sized against each
band's own container so a 340px rail header counts. Its `scope` argument narrows
everything to one region, which is how the flow editor's detail pane is read
apart from the full-bleed header above it.

Its last argument is a comma-separated run of controls to press first, the same
one `shot`, `fields`, `motion`, `colors`, `audit` and `surfaces` take and the
one this verb went without. A region that only exists after a press could not be
measured at all: the flow editor's detail pane is whatever step a fresh load
picks, and the step with the most boxes on it was out of reach. Measured on a
five-step chip at 1440, the same three panes `drive fields` reports 2, 5 and 3
controls for: without the argument every run reported the first pane's 754px of
ink, and with it the dicing pane reports 480px and a 33% share.

`drive reach` answers whether a reader can see every destination in a region and
get to it with the keyboard. Both halves are here because no other verb sees
either.

A link scrolled out of an `overflow-x: auto` strip leaves the document's own
width correct, so `shot`'s `overflow` passes and the artifact shows a bar that
happens to end. It reports each link and button in the scope with its box width
beside the width that survives every scrolling ancestor intersected, because
reading the element's own box reports a link sitting 300px past the end of its
strip as a correct 120px wide. Measured in the nav at 400px before R7: four of
six destinations at zero shown width on `/layouts` and five of six in
English, with the document reporting no overflow at all. Its default scope is
`.global-nav`, which is the one bar.

The second half presses Tab from the top of the document and records what takes
focus, so a keyboard path is driven rather than asserted. Its sixth argument is
the accessible name of a control to open with Enter on the way past, which is
how a panel that only exists after a press gets walked: it then presses Escape,
reopens, and follows the first destination inside, reporting whether the panel
closed each time. A tray that opens only under a pointer looks identical in a
still image to one that opens under a key.

**`open-by-keyboard` is not a press-first argument, and reading the signature is
how a reader concludes otherwise.** It presses Enter once, during the walk, when
the walk reaches a stop of that name. It cannot build the region the walk is
supposed to cross. So this verb now takes the press-first run last as well, like
the eight measuring verbs, and until it did, a region that exists only after a
press could not be reached at all. Measured on chip 1's flow editor with `scope`
of `.flow-detail`: without it every run reported the two destinations of whatever
step a fresh load picks, and pressing `4 전자빔리소그래피 · 300` first gives six,
`슬롯 고르기` among them, which is the slot picker's own open control and the one
D138 says no keyboard walk could reach.

A press label is an accessible name, not text content. An icon button has no
text, and a walk that matched on text ran off the end of the page and pressed
whatever it landed on.

**And the `invoker` snapshot holds the element the walk matched, rather than
looking it up again.** It used to look it up with `[aria-label=…]`, which is the
one argument in this file that failed only on correctly built controls: WCAG
2.5.3 wants the visible text inside the name, so a toggle labelled by its own
text carries no `aria-label` and that selector matched nothing. Looking it up by
name instead is not enough either, because a disclosure worth having says which
of the two things a press will do, so by the time the snapshot is taken it
answers to the other name. Measured on the flow editor's `스텝 추가`: the
selector form returned a TimeoutError, a name lookup after the press returned
nothing because the control now reads `스텝 추가 닫기`, and a mark put on the
focused element before the Enter returns `- button "스텝 추가 닫기" [expanded]`,
which is the state and the name a screen reader is given.

`drive drag` and `drive press` are the two halves of a handle. Nothing else in
this file moves a pointer with the button down or reaches a control by Tab and
then types at it, and a drag handle that was only ever clicked is a handle whose
whole purpose is unproven.

`drag` presses one control, walks to the second in ten steps so a handler
tracking the pointer sees the rows in between, and releases. Its second argument
is either another handle's accessible name or `+120`/`-80`, a sideways travel in
pixels, which is the only way to say what a divider should do. It reports the
record list on both sides of the drop, the `data-drop` and `data-dragging`
attributes read while the button is still down, the shell's resolved
`grid-template-columns`, and the document's `scrollWidth` beside its
`clientWidth`.

Both fail the run themselves rather than leaving the verdict in the JSON. `drag`
exits 1 when the record order (or, for a sideways drag, the pane width) did not
change, and `press` exits 1 when the keys changed neither the records, the panes
nor the focused control's own name and `aria-expanded`. A gesture that was
swallowed by a handler that bailed logs nothing in `problems`, so without this
both verbs reported a page doing nothing as a pass. A deliberate no-op drop
therefore exits 1 as well.

`drag` exits 2 before it presses anything when a pointer at either end would
not land on the handle it was named. It hit-tests both points after the last
scroll and prints `misses` with what is there instead. That means the two
handles are not both in view at once, and no person could make that drag
without scrolling in the middle of it. The traps section has what this used to
do instead.

`press` Tabs from the top of the document until the named control takes focus
and only then sends the keys, so what it proves is the path and not just the
handler. Keys are separated by spaces, never by commas, which is the separator
this harness already loses arguments to. It reports how many Tabs it took, what
held focus after each key, and that control's `aria-expanded`, which is how a
disclosure's two states are read without a screenshot.

Both reach a control by accessible name, and both compute that name the way a
browser does, with `aria-hidden` children removed. So does `drive buttons`'
`controls`, and `drive reach`'s target list. The raw text content is still
printed beside each of those, and the two differ wherever a hidden glyph is in
the markup: the flow editor's add button is `스텝 추가` to a role query and
`스텝 추가▴` to a text read. Match on the form without the hidden glyph.

**A BOX WRAPPED IN A `<label>` IS NAMED BY THE LABEL, AND THIS HARNESS USED TO
NAME IT BY ITS OWN CONTENTS.** A `<select>`'s contents are its options, so the
name walk joined every choice into the name of the box that offers them: measured
on `/slots/timetables`, the beam-current box came out as
`500 pA 1 nA 2 nA 5 nA 10 nA 20 nA` against the browser's own `빔 전류`, and it
now reads `빔 전류`. That box could not be pressed, filled or reported by the
name a reader is given, which is what D176 traced A6's living half to.

**The surface worked around it rather than this file.**
`CustomQuantitiesField.tsx` carries an `aria-label` on its select whose comment
says it is there for this name walk. A control that needs an attribute so the
ruler can see it is the ruler's defect, and that attribute is now redundant
rather than load-bearing. `SlotForm.tsx`, `TimetableCard.tsx` and
`NoticeSection.tsx` are the three files whose selects have no such attribute and
were therefore the ones that were wrong.

A labelable control falls through to `title`, then to a placeholder, then to
nothing. **Nothing is the honest answer for an unnamed box**, and the options
never were one.

`drive upload` attaches a real file to a real file input and presses the form's
submit, which is the one thing `drive form` cannot do: `page.fill` throws on a
file input. It is how a layout gets into a scene at all, and
`fixtures/exposure-layer-scene.sh` depends on it. **A form that uploads on the
input's own change event has no submit to press**: pass `-` for the label there.
An unconditional click waited 30 s for a control that does not exist and failed
the scene after the upload it was trying to trigger had already happened, which
is measured in `drive.mjs`.

**`/layouts` is one of those, and the input is named `file` rather than
`gds`.** Picking the file IS the gesture there: `LayoutUpload.tsx` has no
`<form>` and no `type="submit"` at all, and its own docblock records why,
carrying the owner's instruction that deleted the button. Using the old
`[name="gds"]` costs 30 s and a sentence that reads like a defect in the branch:
`page.setInputFiles: Timeout 30000ms exceeded ... waiting for
locator('[name="gds"]')`. `fixtures/commission-scene.sh` has the live form, so
copy the call from there.

**This paragraph used to say that page carries a submit button again, named
`레이아웃 · 올리기`.** It does not. That string is the file input's own
`aria-label`, composed from two dictionary keys, so a run that waited for a
button by that name waited for something that was never a button. Unit 206 found
it while measuring `drive upload`, and `drive.mjs` now waits for the input's
`disabled` to clear when a scope has no submit. I confirmed it on 2026-12-14 by
reading the component: zero `<form>`, zero `type="submit"`, the name on line 99.
`/maintain-verification-skill` owns this file; I fixed the one false sentence
rather than leaving a measured falsehood in a verification doc, since the cost
falls on the next delegate.

`seed-admin` installs the first site admin by writing the verification database directly. It is scaffolding, not a user path, because `./admin_account` is interactive and cannot be scripted. Everything a run proves after that, approval included, goes through the real HTTP surface.

**It promotes a row, it cannot create one.** The write is an `UPDATE` on `users` plus an insert into `site_admin` keyed on that row, so against the empty verification database the `UPDATE` matches nothing and the insert dies on `NOT NULL constraint failed: site_admin.user_id`. The working order is `POST /api/beta/account/signup` first, then promote. `seed-admin` now refuses with that sentence instead of leaving the constraint to say it.

## Fixtures that answer what no verb does

Six probes live in `fixtures/` because the question each asks has no `drive`
verb, and separate units each wrote their own copy before they were put here.
Each takes `FAB_VERIFY_PLAYWRIGHT` and a cookie jar.

`ax-names.mjs <base> <path> <jar> [theme] [width] [press labels] [steps json]`
reports every form control's accessible **name and description** out of Chrome's
own `Accessibility.getFullAXTree`. That tree is what assistive technology is
handed, and `drive buttons`' own name walk cannot answer for it: the harness
collapses whitespace and joins a `<select>`'s options into the name where Chrome
does not. Its `steps` argument is an ordered list of `[control name, value]`
pairs applied after the presses, because a choice control's free-text box exists
only once its select has been moved to 기타(직접입력). Units 234, 307, 308 and
310 each needed this.

`field-boxes.mjs <base> <path> <jar> [theme] [width]` reports every `.field`
box's class list, the label's measured width and its control's width. A name diff
cannot see a class, so this is the other half of proving a form refactor moved no
pixel. Unit 310 ran both over 48 and 44 files to show its own change was a
no-op.

`select-options-probe.mjs <path> <select name> <picks> [row name] [jar]` reports
one select's whole option list, with each option's value, label, selected and
disabled, before any pick and again after each one. The picks are a
comma-separated run of option **values**, an empty member meaning the empty
option, because a value is an id and is in no label.

**It exists because an option can change its own name, and no reading of the
selected label can see that.** `drive form`'s `selects` gives the label a box
ended up holding, one option out of the list and only after a submit press;
`drive colors` concatenates the labels into one string, which hides which option
each one belongs to and whether it moved. Measured on a cleaning step holding a
published recipe: the empty option read `선택 안 함`, and picking it left that
same `<option value="">` reading `직접입력` and selected. Pair it with
`recipe-blank-scene.sh`, which builds one chip holding one cleaning step and one
published cleaning recipe, the smallest scene a recipe box can be driven on.

`fact-break.mjs <url> <selector> <jar|-> [theme] [widths] [press labels]` reports
which line each fact of a run sits on **and which line each separator's mark
sits on**. `widths` is comma-separated and swept inside one page, because a
plain separator strands its mark only at the widths where the fact in front of
it ends within the mark's own width of the line's end: one reading comes back 0
on a surface that is wrong at a width nobody measured, which unit 188 measured
on seven of nine surfaces at 400. A `-` for the jar reaches a bare `file://`
page, which is how two of this probe's own defects were found. `drive rows` gives an element's own height, and a run is one text
node holding every fact, so its height says the run wrapped and not whether it
wrapped inside a fact or in front of a mark. It finds `[space]?·[space]?`
whichever spelling the surface used, so one probe reads both sides of a change.

A line is a **band** of overlapping rects and not one rect, and a `<br>` ends a
fact. Both were wrong and each cost a measurement. `Range.getClientRects()`
returns one rect per text node the range crosses, and a run of mixed type sizes
puts its rects on different `top`s on one line because they share a baseline, so
a 329 by 18 `white-space: nowrap` row reported three marks beginning a line with
nothing on it able to wrap at any width. And a `<br>` leaves no trace in the flat
text, so two lines a component drew that way were concatenated and the stretch
read as a fact that breaks. Read `brokenFacts` knowing both are now handled.

`pattern-pick-probe.mjs <scene> <route> <index> [shot name] [jar]` drives the
`+` popup's radio group on `/loadings`, which no verb here can press at
all: `namedControl` queries `button` and `link` only, which the Drive section
above records. Its scenes are `offer` (every row with its `value`, its text and
whether it is marked `(선택됨)`), `pick` (press the row at an index and report
which row ended up checked, exiting 1 when they differ) and `place` (confirm,
then report the pattern list and what the popup sent).

**Three more scenes drive the SECOND popup, and two popups of one class is why
nothing in them is addressed by class.** `내 패턴 가져오기` opens the uploads inside
the picker, so the import dialog is rendered INSIDE it and `dialog[open]` in
document order is the outer one then the inner one. `import` opens both and
reports the inner rows; `bring` presses the upload at an index, confirms, and
reports the pattern list, the wire, and what both popups offer when they are
opened again; `escape` presses Escape once and reports how many dialogs are left.

**`escape` EXISTS BECAUSE ONE PRESS CLOSED BOTH, AND NOTHING ELSE HERE COULD SEE
IT.** The browser keeps a modal stack and closes the top of it, which is the
whole bet a nested dialog makes. React breaks it: `close` does not bubble, but
React walks the fiber tree from the target upward for every event it hears at the
root, so the inner dialog's `close` reaches the outer dialog's `onClose` and the
picker's parent unmounts it. Measured on 2026-12-15 at unit 253,
`dialogsOpenAfterEscape` was 0 with `problems: ["0 dialogs open after one
Escape"]`, and 1 once `BuilderDialog` compared `event.target` against its own
element. A screenshot of the page behind two closed popups is indistinguishable
from a reader having pressed Escape twice.

**It reads the radio's `value`, and that attribute is why the one defect this
group can have is visible at all.** React's `key` never reaches the document and
a production bundle strips the duplicate-key warning, so a group whose rows
share an identity logs nothing and renders as a correct list; a reader only
finds it by pressing the third row and watching the first one light. Measured on
2026-12-15, master's rows carry no `value` and this probe reports `None` for
every one of them, where unit 251's carry `step:<id>` or `layout:<id>`.

**It also records the URL behind a failed resource, which the console line does
not carry.** This harness's one recorded exception is keyed on the URL and on
the database behind it, so a probe reporting the sentence alone cannot apply it.
Its `pick` scene also reports the layer tick list that pick offers, each row
with `disabled` and `locked`, and `FAB_PROBE_THEME=dark` runs it in dark.

`pattern-row-edit-probe.mjs <route> <letter> '<steps json>' [jar]` presses the
pen on a 패턴 목록 row, or with `+layout:3` for the letter opens the `+` picker
and presses that radio, and then types into the region's four corners, which no
verb can: `fillFields` addresses `[name=…]` and the corners are named by
`aria-label` alone. After each step it reports the popup's ticks, corners,
refusal sentence and whether 확인 is on offer, then what went on the wire.
**Its press is forced**, because Playwright counts `aria-disabled` as not
enabled: measured at unit 286, an unforced press on a refused 확인 waited out
30 s and threw, on the one press the refusal path is about.
`FAB_PROBE_THEME` and `FAB_PROBE_WIDTH` set the theme and the width.
`pattern-row-edit-scene.sh` builds the row it drives, with layers and two
placements, the first of them carrying chip marks, and a legacy Batch whose
letters an edit must not move.

`jobmaker-facts-probe.mjs <route> <mm> <out dir> [add|keep]` reads what every
JobMaker row says was chosen. It adds a chip through 칩 추가 with `<mm>` typed into
`center_x (mm)`, reopens the chip's pen to report what the box reads back, then
prints each row's facts, its `.loading-line-sub` second line (a Job's markers, a
placement's chip marks) and the document's overflow, and shoots every row.
`keep` skips the add for a second theme or width. `jobmaker-facts-scene.sh`
builds its Batch: a Job with all four markers, a pattern narrowed to two layers
and a placement with chip marks. It needs an analyzer, so start one on a port of
your own and pass `GDS_ANALYZER_URL` to `start`; read `loading_chips.center_x_um`
back with `control-fab sql`, which holds micrometres.

`chip-marks-probe.mjs <jar> <prefix> <theme> <width> <mode> <route> [label] [index] [marks]`
sets a placement's chip marks the way a person does: a double click on the
placed pattern, the 칩 마크 boxes under the centre, 확인. Its modes are `edit`,
`clear`, `partial` (the arm alone, then 취소), `paste` (Ctrl+C, Ctrl+V), `preview`
(the dots and their on-screen size) and `row` (the 패턴 목록 row's controls and
grid). **A mark is addressed by label AND index**, because two placements of one
pattern in one Job carry the same accessible name, `a · Job1 · 배치 수정`;
measured at unit 288, index 0 is the lower placement id. Read the rows back
with `control-fab sql` on `loading_placements`' `chip_mark_` columns.

`u287-region-outline-probe.mjs <route> <letter> '<steps json>' [jar]` drives the
same two popups and measures the region's dashed outline on their layout: each
edge's screen position beside where the drawing paints the typed corner, whether
the edges sit inside the figure's box, the stroke's resolved ink, and the ink off
the pixels, read with and without the outline, as a width and a dash and period
along the left edge. Its `zoom` step wheels in over that edge, re-aimed every two
notches, because the wheel holds only the point under the pointer: aimed 0.3 px
off the edge at rest, the edge ended about 19,000 px off-screen at the 100 nm
ceiling. Its `measure` also reports two drawing points' screen positions, which
is how a view held across a reframe is read. **The `+` picker's figure sits below
the popup's own fold in a window under 1166px wide**, so the probe scrolls it into
view first: measured at unit 287, before unit 289 moved the figure beside the
fields at 1440, a wheel at y 803 landed on the popup's edge, whose visible bottom
was 802, and zoomed nothing.

`u289-picker-fit-probe.mjs <route> <opener> '<steps json>' <shot|-> [jar]` reads
whether a layer popup fits its window, in the state a person is left in after
opening it and typing: the popup's box, its own `scrollHeight` against
`clientHeight`, each `.layer-pick-body` column, the drawing, the outline and 확인,
each judged against the popup's visible area. **`shot`'s `overflow` cannot see
this**, because the popup scrolls inside a document that does not: measured on
master at 1440 by 900, the picker held 1076 px of content in a 702 px popup with
the document at 1440 = 1440. Its opener is `+<radio value>` (bare `+` picks
nothing), `pen:<letter>` or `button:<name>`, so the pen's popup and the exposure
time calculator are read by the same ruler; `FAB_PROBE_WIDTH`, `FAB_PROBE_HEIGHT`
and `FAB_PROBE_THEME` set the window, and `FAB_PROBE_INJECT_CSS` measures a
candidate stylesheet before anything is built.

`u253-two-run-scene.sh` puts ONE OPERATOR ON TWO E-BEAM RUNS, each holding a
different designer's chip, which is the smallest scene where a Batch's own slot
and the whole set of slots the operator runs give different answers. The live
database cannot show it: two e-beam slots carry bookings there and it is two
steps and one chip across both. Measured at unit 253, master offers both chips on
both Batches and the branch offers each run its own. It re-runs cleanly, dropping
the Batches, the bookings and the second run it made.

`long-owner-scene.sh` registers four 담당자 whose display names put a separator's
mark on the line boundary at 400px, which is what makes a line-leading `·`
reachable at all. The window is about 6px wide in the picker row's own font, so
it is solved for rather than guessed at.

## Evidence

Artifacts land in `/tmp/fab-verify-evidence/` and survive `stop`. Override with `FAB_VERIFY_EVIDENCE`.

Proof standards for this repo:

- Exercise the real route. `POST /api/beta/admin/accounts/<id>/command` is the user path; a direct `UPDATE users` is not.
- Capture the action and the resulting state. For a status change that means the button set before, the button set after, and the row read back with `control-fab sql`.
- Verify the side effect next to what is visible. A screenshot of a changed page is half a proof; the matching `audit_log` row or `users.status` is the other half.
- Every `shot`, `buttons` and `click` returns a `problems` array. It collects console errors, console warnings and page errors. **Every line must be empty or start with `known:`.** That prefix is the one recorded exception, it is what the exit status skips, and it exists because a layout whose row outlived its bytes fails every gate and is not a defect: the popover asks for `/api/beta/files/<id>`, Chromium logs a console error for the 404 and no component can stop it, while the figure falls back to a rectangle and the sentences stay right. Measured on the unit 144 run, `problems` came back holding that one line with the page otherwise correct. It is keyed on the resource's own URL, not on the sentence: measured on `/layouts`, a 404 on `/api/beta/files/99999` and one on `/api/beta/nothing-here` print identical text and differ only there, so **a 404 anywhere else still fails the run** and this one is still printed rather than quietly gone. **And the URL is not enough on its own**: `file-404.mjs` reads this instance's database, and the line is `known:` only when that `layout_files` row is soft-deleted or its bytes are missing from the disk. A live row with its bytes present was refused, and an id with no row was never stored, so both fail the run, and every such line now says which of the three it was.
- `shot` also returns `overflow`, the document's `scrollWidth` and `scrollHeight` beside its `clientWidth`, `clientHeight` and the body's own `scrollHeight`. A horizontal overflow is a pass only when the two widths are equal, because a `fullPage` screenshot grows to the scrollable area and so hides the overflow it should show.
- **The vertical half is `scrollHeight` against the body's, never against the viewport**, because a page with more content than the viewport scrolls and is not a defect. The body's scroll height grows with the content, so the two agree on a healthy page: measured across `/`, `/chips`, `/chips/1`, `/chips/2`, `/layouts`, `/slots` and `/account` the difference is 0 on all seven, `/`'s genuinely scrolling 1053 included. On the 44-step flow D197 was written for it was 441, where a `position: absolute` card with no positioned ancestor had left the body's layout and the page scrolled through that much white — and the verb reported the two widths, `problems: []`, and exit 0, so a tall white image passed every gate and shipped. The difference now goes into `problems`. Reproduced on `/chips` with `.record` forced to `position: absolute`: 2528px of document against 900px of body, named in `problems`, exit 1, where the same page and the same injected shape gave `{scrollWidth: 1440, clientWidth: 1440}` and exit 0 before. `FAB_SHOT_INJECT_CSS` is the hook that put the shape there, for the reason `drive reach` carries its own: a gate nobody has seen fire is not a gate.
- Name the feature file and entry point the artifact came from.

Playwright is **not** a dependency of this repo, and ordinary resolution finds none from here, so `FAB_VERIFY_PLAYWRIGHT` is in practice required. `drive.mjs` loads it from that variable, falling back to ordinary module resolution. Point it at any `playwright-core/index.js` on the machine. If that path is gone, the HTTP half of this harness still works and only screenshots are lost; say so rather than reporting a visual check you did not run.

## Cleanup

```
control-fab stop
```

Kills the pid recorded in `$FAB_VERIFY_DIR/server.pid`, which `start` took from whoever owned `$FAB_VERIFY_PORT` once the server answered, and refuses when that pid is not the one answering there now. Never kill by process name: `pkill -f "next start"` will also kill the production service on 8001, and a `pkill -f` matching your own command line kills your shell.

`stop` removes the instance, the verification database, the cookie jar and the credentials file. **It is keyed on the directory, not on the port**, which is why the directory follows the port. It does not touch the evidence directory.

**THE REMOVAL IS GATED ON THIS DIRECTORY BEING YOURS, AND IT WAS NOT.** The pid check lived inside the pidfile branch while the `rm -rf` sat outside it, so a teardown pointed at a directory it did not own deleted that run's database whether or not it had found a pid to kill. Measured: two delegates wrote a wrapper of the same name into the shared scratchpad, the later `FAB_VERIFY_PORT` won, and a run on 8096 tore down 8090 — and the only reason nothing was lost is that 8090 was already down, which is exactly the case the old gate let through, because with no pid to find there was nothing left to refuse on. Reproduced on a decoy directory: the old `stop` with `FAB_VERIFY_PORT=8093` and `FAB_VERIFY_DIR` naming another run printed only `evidence kept at …`, exited 0 and removed `data/` and `serve/`.

`start` now stamps `$FAB_VERIFY_DIR/port` with the port it owns, and `stop` refuses three ways. A stamp that disagrees with `$FAB_VERIFY_PORT` refuses and names both numbers. A directory holding an instance with **no** stamp refuses, because no `start` of this version made it. A pid answering on the port that no pidfile here claims refuses, because this directory did not start it. An instance started before this change has no stamp, so write the port into that file by hand or remove the directory yourself.

## Traps measured in this repo

**An edit inside a dialog the save closes needs `drive colors`' `@fill`.** The
fill used to be fixed at second-to-last, which is right for a form behind a 추가
and wrong when the dialog's own 닫기 comes between the typing and the save: a run
of `pen,도포 단계 1 · 단계 수정,닫기,저장` filled after 닫기 had shut the dialog
and sat out 30 s on a box that was no longer there, so a unit that needed it
wrote its own probe. `fixtures/fill-point.sh` proves both arms and needs no
instance.

**`drive fields` and `drive frame` are NOT blind to a `showModal()` dialog, and a
`count: 0` on one means the dialog is shut.** A unit reported the opposite and
its cause was wrong. Measured on a bare page: a modal dialog's own controls
report `offsetParent === "DIALOG"`, non-null, and pass `fields`' visibility
filter, all three of them. Measured in the app: a `.slot-pick-dialog` React has
not opened renders no `input`, `select` or `textarea` at all, so a scope on it
answers `count: 0` honestly. Open the dialog first and check `pressed` in the
output, which lists the labels the verb actually pressed; a label that matched
nothing is already in `problems`.

**A scope that matches nothing used to be measured as the whole page, in
silence.** Both verbs fell through to `main` and `fields` then reported
`scope: <the scope that missed>`, so the figures were the page's and the report
carried the scope's name. Fixed: the region is resolved in one place, the report
carries `usedScope` beside the `scope` that was asked for, a `missedScope` names
the selector that found nothing, and the miss is a failing `problems` entry, so
the verb exits 1. Measured both directions on `/chips/1`: a bogus scope
gives `missedScope` and exit 1, a real one gives `missedScope: null` and exit 0.

**`shot` takes a route and an evidence NAME, in that order.** `control-fab shot
/signup u185-signup light 1440 "-"`. Hand it a URL and a path instead and it
loads `$BASE/tmp/....png`, shoots the 404 page, and reports a 404 console line
plus `no button or link answers to …`, which reads as a press that failed rather
than as an argument in the wrong slot. Measured at unit 185.

**The AX role of a file input is `button` in Chromium.** A probe that reads the
accessibility tree filtered by control roles therefore cannot see either of this
surface's two file boxes. Measured at unit 185 against
`Accessibility.getFullAXTree`.

**`/slots` holds no slot form.** Press the date button
(`YYYY-MM-DD · <process>`) to open the day panel, and the form is behind
`YYYY-MM-DD · 공정 슬롯 열기` inside it. The submit is `공정 슬롯 열기`.

**And since D231 the day panel holds no pen either.** The card ends at the seat
figures, and `<process> · YYYY-MM-DD · 상세 정보` goes to `/slots/<slot id>`,
where the pen, the can, the deferral, the commission list and the Job builder
all are. The pen there is still `<process> · YYYY-MM-DD · 수정` and its submit is
`<process> · YYYY-MM-DD · 저장`. `?slot=` is gone with the pen; a link that wants
one slot asks for the path. Measured by u212 on 2026-12-14.

**`etch_chemistry` is not on `/admin/catalog`.** Its role is `recipe`, so it
is on `?tab=recipe`, and its pen answers to `식각 레시피 · <entry> · 항목 수정`
rather than to anything naming 식각 약품.

**The timetable table is `slot_timetable_schedules` and its key column is
`timetable_key`.** There is no `slot_timetables` and no `step_type` on it.


**CSS `outline` ON AN SVG ELEMENT IS IN THAT ELEMENT'S OWN USER UNITS, AND NO
VERB HERE COULD SEE ONE UNTIL 2026-12-14.** The owner met a near-black band
about 27 CSS px wide around a selected pattern -- `패턴 선택했을 때 모양이 주변에
엄청 큰 검정 테두리 처럼 되는데` -- and every verb in this file returned
`problems: []` on that page, because `drive audit`'s census called
`border-top-color` `outline` and nothing read the real property at all. The
reading is `drive colors`' own `outline`; the Drive section above says what the
fields mean. Reproduced through the fixed verb against the rule as it stood
before `02cd322`, on `/loadings` at 1440: `.loading-mark` focused reports
`2px solid`, `outline-offset: 2px`, `userUnitPx: 13.67`, `paintedPx {width:
27.3, offset: 27.3}`, where `button.button-secondary-pill` focused on the same
page reports the same declaration as `userUnitPx: null, paintedPx {width: 2}`.
The outermost `<svg>` is in CSS pixels like any block, so `.loading-canvas`
reports `userUnitPx: null` too.

**`drive click` FINDS A PLACEMENT MARK AND CANNOT ALWAYS PRESS ONE, AND THE
INTERCEPTOR IS ANOTHER MARK.** A mark is `<g tabindex="0" role="button"
class="loading-mark">`, so the name lookup works. Measured on the unit 238
Batch at 1440: `drive click` on `a · Job1 · 배치 수정` died in `locator.click:
Timeout 30000ms exceeded`, naming `<rect x="-12" y="-20" width="40" height="40"
fill="transparent">` from the group `d · Job2 · 배치 수정` as what `intercepts
pointer events`. A 40 mm pattern's extent box lies over the whole window, and
`fill="transparent"` is painted for hit-testing where `fill="none"` is not. The
topmost mark does press, and `d · Job2 · 배치 수정` came back `problems: []`
exit 0 -- **which proves nothing either**, because opening a placement's
parameters is a double click.

**`namedControl` QUERIES `button` AND `link` ONLY, SO A RADIO CANNOT BE
PRESSED.** Every press-first argument in this file goes through it. Measured on
`/loadings`, where `fixtures/ax-names.mjs` gives the Job radios their real
names: `drive buttons` with `Job2 · 편집할 Job으로 고르기` comes back with
`no button or link answers to Job2 · 편집할 Job으로 고르기, so what follows is
the state a fresh load picks` in `problems`. **A unit reported this as a silent
`problems: []` and that half is wrong**: the miss is recorded and the verb exits
1. What you lose is the state, not the warning.

**NO `<select>` ON `/loadings` CARRIES A `name`, AND THAT, NOT THE MODAL,
IS WHY ITS BOXES CANNOT BE DRIVEN.** `fillFields` addresses a control as
`[name="…"]`. Measured with the pattern preview open: the four selects on that
page report `name: null` and are named by `aria-label` alone (`Batch`,
`cassette`, `Window` inside the dialog and `Window` on the page behind it), so
`drive colors` given `{"Window":"B"}` died in `locator.evaluate: Timeout
30000ms exceeded ... waiting for locator('[name="Window"]')`. A unit read this
as `showModal()` hiding the box from the harness; the dialog is open and its
control is reachable, and `page.locator(".pattern-preview-dialog
select").selectOption("B")` moves it from a probe. **Two of the four answer to
one `aria-label`**, so a name-based driver could not tell them apart either.

**`.flow-detail` SCROLLS INSIDE ITSELF, SO `shot`'s VERTICAL VERDICT PASSES ON A
PAGE WITH CONTENT BELOW THE FOLD.** That verdict compares the document's
`scrollHeight` against the body's, which is right for a page that scrolls and
blind to a pane that does. Measured on `/chips/6` at 1440 by 900: the
document gives `scrollHeight 900, clientHeight 900, bodyScrollHeight 900`, a
clean pass, while `div.flow-detail` holds 926 px of content in a 791 px box.
`fullPage` cannot grow past a document that does not scroll, so 135 px of the
step's pane is in no artifact. Scroll the pane, or measure it with `drive frame`
scoped to `.flow-detail`.

**`drive drag` USED TO DRAG THE WRONG ROW AND CALL IT A PASS.** It read the
grip's box and then scrolled the target into view, and on a list that scrolls
inside itself that scroll moves the grip. So the press landed on whatever row
had slid under the old coordinates. `moved` compares the list before and after,
so any row moving counted. Measured by u267 on 2026-12-16 on `/loadings`
with ten patterns, whose `.loading-scroll` caps at 224px: `패턴 순서 a` onto
`패턴 순서 j` picked up row e, the stored `pattern_list` moved layout 4 rather
than row a's layout 5, and the verb printed `moved: true` and exited 0. Read the
`indicator` field. Its `dragging: "true"` row is the one the page actually
picked up. The verb now reads both boxes after the last scroll and refuses when
a handle is not under the pointer. The page was never at fault: the same list,
dragged by hand-shaped Playwright gestures (press, small moves at about 60 Hz,
release) down, up, to the adjacent row and at three viewport sizes, moved the
right row and wrote the right order every time.

**The pattern list's handle is pointer events with `setPointerCapture`, and
Playwright's mouse reaches it.** `page.mouse` goes through Chromium's real input
pipeline, so `pointerdown`, `gotpointercapture`, the moves, `pointerup` and
`lostpointercapture` all fire on the grip, measured with capture listeners on
the window. A drag on this surface that writes nothing is a real finding or a
wrong name, not a synthetic-mouse limit. The handle names are lowercase,
`패턴 순서 a`, because the letters are. `패턴 순서 A` answers `no such handle`
and exits 2.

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

Each of these cost a real debugging round. None is a guess.

**A `U+00A0` in an accessible name does NOT stop `drive` finding the control, and a debt row said it did.** `withUnit` binds a figure to its unit with a no-break space, so `180\u00a0분` reaches Chrome's accessibility tree with the raw byte, which is real and measured. What does not follow is the refusal: `playwright-core`'s `normalizeWhiteSpace` collapses `\s+`, and JavaScript's `\s` includes `U+00A0`, so `getByRole({ name, exact: true })` folds both the page's name and the label you passed before comparing. Measured on a bare page on 2026-11-27: a button named `180\u00a0분 창` answers to that spelling AND to `180 분 창`, one match each, while an absent name still misses. **What actually produces `no button or link answers to ...` is a STALE name.** A step row's accessible name changes as boxes fill, because the unanswered count and the save marker are inside it, so a press that reuses a name read before the edit misses and the run then measures whatever a fresh load selected. Two units hit that in one round. Read the name again after anything that changes the row.

**Piping `start` to `tail` swallows its refusal, and the instance that keeps answering is serving the OLD build.** `start` refuses to run over a live instance and exits 1, measured on 2026-11-27: `control-fab: already running (pid 388878); stop it first`, `EXIT=1`. But `control-fab start --build 2>&1 | tail -3` carries `tail`'s status, so the refusal reads as a success and nothing in a `set -e` scene stops. The port still answers, every drive call still works, and every figure comes off the build from before your change. Measured cost: one unit verified a whole round against the old bundle and read its own after-snapshot as proof the change had done nothing. **Run `stop` first, or read `${PIPESTATUS[0]}` rather than `$?`.** A delegate reported this as `start` exiting 0; it does not, and the wrong cause would have sent somebody to patch a script that is already correct.

**A plain `cp` of this harness's database silently hands you a stale copy, and it combines badly with the trap below it.** The instance runs in WAL mode, so committed rows live in the `-wal` file beside the `.sqlite` until a checkpoint. Measured: a `cp` taken straight after the placer wrote 25 slots held **zero** of them, so a dry run against that copy reported `25 placed` a second time and would have read as an idempotency pass. Use `sqlite3 "file:<db>?mode=ro" "VACUUM INTO '<copy>'"` or `.backup`, never `cp`. The reason the pair is dangerous is that the `--db` trap tells you to dry-run against a copy, and this one makes the copy lie; a figure wrong in an obvious direction caught it, and a subtler one would have passed.

**`npm run db:migrate` reads `DB_PATH`, and ignores any other name.** `scripts/migrate.ts` resolves `--db` then `DB_PATH` then the default, which is the live database. A misremembered variable does not fail: it falls through and migrates production. Measured: a run intended as a dry run against a copy, given `FAB_DB_PATH`, left the copy at its old version and took the live database forward one. Pass `--db <path>` rather than an environment variable, and read back `SELECT MAX(version) FROM schema_migrations` from **both** files before believing which one moved.

**A bare `$` in an exported bcrypt hash is eaten.** `@next/env` runs dotenv-expand over `process.env`, not only over the file, so `VIEWER_PASSWORD_HASH=$2a$12$...` arrives corrupted and every login answers 401. Escape every `$` as `\$`, exactly as `password_change` does when it writes the file. `control-fab` does this. Measured: bare 401, escaped 200.

**`npx` in a detached copy or a worktree downloads a different binary.** `npx next build` resolves nothing locally, installs the latest release, and fails in static export with an error that looks like a real defect in your branch. The same holds for `npx tsx` from a worktree, where there is no local `node_modules` and no global `tsx`, so the hash and the migration step reach for the network. `control-fab` invokes `$NODE_MODULES/.bin/next` and `$NODE_MODULES/.bin/tsx` for exactly this reason, and hard-links the whole repo rather than one app directory so workspace resolution survives.

**`drive reach`'s keyboard half used to be blind to `<dialog>`.** It counted `[popover]:popover-open` and `details[open]` and nothing else, so a `showModal()` dialog reported `openPopovers: 0, openDetails: 0` and `afterEscape.open: 0`, which is indistinguishable from a tray that never opened. Both dialogs on this surface are modal, so neither the slot picker nor the layout picker had ever been proven with this verb. `opened` now also reports `openDialogs`, `state().open` counts dialogs too, and the invoker's `ariaSnapshot()` is bounded at 2 s because `showModal()` makes everything outside the dialog inert and the snapshot otherwise waited out its full default.

**A worktree runs this harness once its `node_modules` is a real directory.** A fresh `git worktree` has none, and a symlink to the main checkout's fails the build with `Symlink [project]/node_modules is invalid, it points out of the filesystem root`, because `cp -al` copies the symlink and Turbopack then resolves outside its own tree. `cp -al <main checkout>/node_modules node_modules` in the worktree works: measured this session, `control-fab start --build` from a worktree on `FAB_VERIFY_PORT=8097` reached a serving instance. That is what lets several agents verify at once on different ports without sharing a checkout. The hard-link copy costs no disk.

**`cp -al` of the repo hard-links `.git`, and a write in the copy reaches the real repository.** This is the sharpest thing in this file. The serve copy is a hard-link tree, so every file it took has two names and one set of bytes.

Measured on a plain checkout: 26 paths aliased on a toy repo and **3562 on this one**, `.git/config`, `.git/HEAD`, `.git/ORIG_HEAD`, `.git/packed-refs`, both reflogs and every hook sample among them. Measured from a worktree: `.git` is a single file holding `gitdir:` into the real repository's `.git/worktrees/<name>`, so one link reaches the whole repository with none of its contents copied.

What it costs is not symmetrical, and the difference is worth knowing. **A writer that uses a lock file and a rename escapes**, because the rename replaces the directory entry and breaks the link; refs, the index and `git config` all work that way. **A writer that appends or truncates in place corrupts.** Measured: a commit made inside the throwaway copy appended its line to the real repository's `.git/logs/HEAD` and overwrote its `COMMIT_EDITMSG`, while the ref did not move, leaving the real repository with a reflog naming an object it does not have and `git fsck` reporting `error: HEAD: invalid reflog entry`.

`.git`, `data` and `.claude` are therefore excluded from the copy rather than removed after it, because copying and then removing leaves a window and several agents run here at once. `.claude` is in the list because a main checkout holds `.claude/worktrees/<name>/.git` per agent worktree, each of which is another door into the same repository, and excluding `.git` alone leaves every one of them.

`check-repo-isolation` is the gate. After a `start --build`, `find .git -type f -links +1` in the real repo must print nothing, and the serve copy must carry none of the three. Run it and read the exit status; a passing run is not evidence unless you looked.

**`drive frame`'s band count is guarded by tag, so wrapping a heading in a div makes the page's own title a band.** `drive.mjs`'s `PROSE` set drops `H1` through `P` from the band count, and its comment says why: counting them "made a page's own title a band". A `div` holding that `h1` is not in the set, so it passes the filter whole, and the title it wraps is back in the count by the one route the guard cannot see. Measured on `/chips` at 1440: `bandCount` went 1 to 2 across unit 57, where the second band is `div.list-head`, 1392 by 50, holding the page title and one 20px button. Nothing about the page got worse; it lost a bordered strip in the same change. **Read the band list, never the count alone**, and if the count moved, check whether a heading changed element rather than whether a strip appeared. The strip that actually left was never counted either: `firstContent` is the first record in document order, which was that strip, so it set `contentTop` instead of being measured against it. Its selector lists `.record` first and keeps `.record-row` and `.record-card` behind it, so the figure is the same element across the rename that retired those two names.

**`/slots` opens on the day you ask for, so no procedure needs a month-stepping prelude.** `slots/page.tsx` reads a `?day=YYYY-MM-DD` parameter and `SlotMonth` opens `monthKeyOf(openDate ?? today)`, so `GET /slots?day=2026-12-09` lands on December with that day selected. D163 recorded the opposite and was written before the parameter existed. What is still missing is an initial month pulled from the slots themselves, which is D207's remaining half and is in the app rather than here.

**`next start` caches the `public/` listing at boot.** A file added to `apps/web/public/` after the server started answers 404 until it restarts.

**`public/` has no directory index.** `/proto/` redirects to `/proto` and 404s; only `/proto/index.html` serves.

**An icon button has no label in `drive buttons`' `labels`.** That field reads text content, so the password eye comes out as `""` there. Its name is in the same verb's `controls`, and `drive click`, `drive reveal` and `drive press` all match on that, which is where an icon button's name lives.

**A control whose name the stylesheet swaps prints as both of its names in `labels`.** The theme toggle in the bar holds a sun and a moon with a sentence beside each, and CSS hides the one that does not apply. `textContent` does not know about `display: none`, so `labels` gives `밝은 화면 · 어둡게어두운 화면 · 밝게`. The accessible name is the showing half alone, which is what `controls` and `drive reach` print and what `drive click` and `drive press` match on.

**The beta surface has three theme states and the `theme` argument reaches one of them.** `app/(beta)/layout.tsx` stamps `data-theme` on `.beta-root` from a `theme` cookie, and `design-system.css` picks between the two halves of every `light-dark()` token with `color-scheme`. No cookie means the page follows the reader's system, which is the state every `drive` verb's `theme` argument emulates through Playwright's `colorScheme`. **A reader who has pressed the control is a cookie, not a media query**, so drive that state by appending a line to a copy of the jar and passing the copy:

```
printf '127.0.0.1\tFALSE\t/\tFALSE\t1896283854\ttheme\tdark\n' >> "$FAB_VERIFY_DIR/jar-dark.txt"
```

The cookie wins over the argument, which is the control working. Prove both: a run that only ever sets `colorScheme` has not touched the control at all.

**Every photo on a `/steps/<type>` page 404s until you put the bytes in the
instance's own data directory.** `start` builds a fresh data root and the photos
are not in it, so `shot` reports one console 404 per embed and the artifact shows
a page of broken pictures. Measured on 2026-12-13: `/steps/cmp` gave two,
`/steps/etch` five and `/steps/cvd` twelve, each exactly its own embed
count, on pages that had been live and correct for days. **The count matching the
embed count is how you tell this apart from a real defect**, and a page whose
figures are new has no published sibling to compare against, so copy the bytes
rather than reasoning about it:

```
cp -r ~/fab-dashboard/data/step-photos /tmp/fab-verify-$FAB_VERIFY_PORT/data/
```

The destination carries the port suffix like every other harness path, and
`/tmp/fab-verify/data` without one belongs to no instance: the route resolves it
from `DB_PATH`'s own directory (`betaDataRoot` in lib/beta/storage.ts). Copying
to the unsuffixed path leaves the 404s exactly as they were, which reads like the
copy having proved the bytes were never the problem. `stop` removes the instance
and the copy with it.

**curl marks httpOnly cookies with a `#HttpOnly_` domain prefix.** Both session cookies here are httpOnly, so a jar parser that drops every `#` line silently drops your whole session and you screenshot a logged-out page.

**Headless Chrome rasters in software unless told otherwise, and the owner's
browser does not.** The owner reads this site in Chrome on Windows with GPU
raster. A drawing-performance change measured only in software raster shipped on
2026-12-16 at 60 fps on the wheel and was rejected within the hour because
dragging got far worse; the regression reproduced only under GPU raster (ANGLE
on Vulkan on this machine's integrated GPU), where the press alone cost 1.26 s.
Measure a rendering change under GPU raster, on every gesture it touches, and
count presented frames rather than `requestAnimationFrame` ticks.

**Playwright's `deviceScaleFactor` does not change what headless Chrome
rasters.** At 2, `window.devicePixelRatio` reads 2 and screenshots come back at
twice the size, but cc's own layer snapshot keeps the 1x device viewport and the
drawing layer is rastered at 1x. Only the launch flag
`--force-device-scale-factor`, with `viewport: null` and an explicit
`--window-size`, reaches the raster. Measured by u264 on 2026-12-16 against cc's
layer tree, not against `devicePixelRatio`.

## Feature map

`features/README.md` indexes the maintained verification recipes. Read the index before driving, then follow the matching feature file. A proof that drives one convenient entry point is incomplete when the map lists others.

Keep the map honest as the app changes with `/maintain-verification-skill`.
