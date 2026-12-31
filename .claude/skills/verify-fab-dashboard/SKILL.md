---
name: verify-fab-dashboard
description: Drive the fab-dashboard web app for real and capture proof. Launches a throwaway instance on its own port with its own database, logs through both auth layers, exercises a user path, and screenshots the result. Reach for it before claiming any change to the site works, and whenever a test suite passes but nobody has looked at the page.
---

# Verify fab-dashboard

fab-dashboard is a Next.js 16 app serving a photonics lab. The site is `app/(beta)`, behind a shared site password (`/login`) **and** a per-user account (`/signin`). A FastAPI GDS analyzer runs beside it on `127.0.0.1:8003`, and several root scripts (`./admin_account`, `npm run db:migrate`) are user surfaces of their own.

A passing `npm run test:web` proves nothing about the page. This skill exists because a release shipped from this repo that no human or agent had looked at, and the owner found the problems by clicking.

This file is enough to start an instance, sign in, take a picture and stop. [Which reference to read](#which-reference-to-read) names the one or two other files your task needs.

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

`shot`, `drive` and every probe in `fixtures/` need a Playwright, and they get it through this file:

```
export FAB_VERIFY_PLAYWRIGHT=<repo>/.claude/skills/verify-fab-dashboard/playwright.mjs
```

It loads `~/fab-dashboard-e2e-test/e2e/node_modules/playwright-core/index.js`, or whatever `FAB_VERIFY_PLAYWRIGHT_CORE` names, and answers "read" for [the first-use guides](features/first-use-guides.md) in every context it opens. Without it, `/chips`, `/layouts`, `/slots` and `/loadings` each open a guide over themselves in every new browser, and a press behind it times out on `intercepts pointer events`. **A probe run by hand with the variable naming playwright-core itself meets exactly that.** `control-fab` and the scenes correct the variable themselves, so the old value still works there.

`FAB_VERIFY_GUIDES=show` leaves the guides alone, for a run that is about them: `FAB_VERIFY_GUIDES=show control-fab shot /chips guide-chips`.

Playwright is **not** a dependency of this repo, and ordinary resolution finds none from here, so a probe started without the variable stops at "playwright-core not found". Point `FAB_VERIFY_PLAYWRIGHT_CORE` at any `playwright-core/index.js` on the machine. If that path is gone, the HTTP half of this harness still works and only screenshots are lost; say so rather than reporting a visual check you did not run.

### Your own port, and why that is the only override you need

```
FAB_VERIFY_PORT=8095 control-fab start --build      # serves 8095 out of /tmp/fab-verify-8095
```

Several agents run against this repo at once, so **set `FAB_VERIFY_PORT` and check `ss -ltnp` before you pick a number.** 8001 is the live site and 8002, 8003 and 8005 are in use.

A worker uses the ports its brief names and no others. Below, `control-fab` stands for the full path above. **Every verb after `start`, and `check-repo-isolation`, needs the same `FAB_VERIFY_PORT`**, so export it, or repeat it in each command when your shell does not keep variables between calls.

`harness-paths.sh` holds the three overrides, and `control-fab` and every scene in `fixtures/` source it, so they cannot disagree about which instance they are driving.

| variable | default | what it moves |
| --- | --- | --- |
| `FAB_VERIFY_PORT` | `8099` | the port, and with it the directory below |
| `FAB_VERIFY_DIR` | `/tmp/fab-verify`, or `/tmp/fab-verify-<port>` when the port is overridden | the database, cookie jar, credentials, serve copy and pidfile |
| `FAB_VERIFY_EVIDENCE` | `/tmp/fab-verify-evidence` | screenshots, which survive `stop` |

Do not export the default `8099`: it points the later verbs at a different directory from the one a bare `start` used. [One port, one directory](references/harness-internals.md#one-port-one-directory) has the measurements.

### From an Orca worktree

**Invoke the worktree's own copy of this script, not the main checkout's.** `control-fab` line 6 is `REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"`, so the tree it hard-links and builds comes from the **script's own path** and never from `$PWD`. Run `~/fab-dashboard/.claude/skills/verify-fab-dashboard/control-fab` from inside a worktree and it starts cleanly, passes `check-repo-isolation`, passes `doctor`, and serves **master**. Measured: an agent verifying a rewritten layout picker got a `drive click` back showing the old inline combobox, which reads exactly like the change having failed, and it cost a full round to find.

`.claude` is tracked, so every worktree has its own `control-fab`. Use `<worktree>/.claude/skills/verify-fab-dashboard/control-fab` and `REPO` resolves to the worktree.

Orca puts each worktree at `~/orca/workspaces/fab-dashboard/<name>`, outside every checkout.

- **`node_modules/.bin/next` has to exist there.** `orca.yaml` copies `node_modules` in when Orca creates the worktree. When it is missing, run `scripts/setup-worktree.sh` first.
- **Always pass `--build`.** A new worktree has no build to serve, and one a gate left behind is older than your edits.
- **The GDS fixtures need klayout.** Run them with the main checkout's `~/fab-dashboard/services/gds-analyzer/venv/bin/python`.

[Which `node_modules` a worktree run uses](references/harness-internals.md#which-node_modules-a-worktree-run-uses) has the rest.

**Do not use `npm run dev`.** The beta surface does not hydrate in dev mode on this repo. `proxy.ts`'s matcher excludes `_next/static` but not `_next/webpack-hmr`, so the HMR websocket is gated, React never attaches, and every button is dead. This is pre-existing and affects nothing in production.

Teardown is `control-fab stop`.

## Doctor

```
control-fab doctor
```

Run it first whenever anything looks off. It prints the pid that owns the port, the database path and its row counts, and two login probes. The important line is `own password 200`. The throwaway password must open the instance; a 401 there means the exported hashes lost to `apps/web/.env.local` and the instance is reading live secrets rather than its own.

## Sign in

Both cookies are httpOnly and both are required for anything under `/`. `login` must run before `account-login`, because the account form itself sits behind the shared password.

The database starts empty, so make the account first. This is the shortest way to a signed-in admin:

```
control-fab login
control-fab api POST /api/beta/account/signup '{"displayName":"운영자","displayNameEn":"Operator","username":"admin_v","email":"admin.v@lab.example","password":"AdminPass_123","passwordConfirm":"AdminPass_123"}'
control-fab seed-admin admin_v AdminPass_123
control-fab account-login admin_v AdminPass_123
```

`seed-admin` installs the first site admin by writing the verification database directly. It is scaffolding, not a user path, because `./admin_account` is interactive and cannot be scripted. Everything a run proves after that, approval included, goes through the real HTTP surface.

**It promotes a row, it cannot create one.** The write is an `UPDATE` on `users` plus an insert into `site_admin` keyed on that row, so against the empty verification database the `UPDATE` matches nothing and the insert dies on `NOT NULL constraint failed: site_admin.user_id`. The working order is `POST /api/beta/account/signup` first, then promote. `seed-admin` now refuses with that sentence instead of leaving the constraint to say it.

## Drive

```
control-fab login                                   # shared site password, writes the cookie jar
control-fab account-login <username> <password>     # beta account, adds the second cookie
control-fab api POST /api/beta/... '{"json":true}'  # authenticated request, prints body then status, exits 22 on 4xx/5xx
control-fab sql "SELECT ..."                        # read the verification database
control-fab catalog-version <entry id>              # the `version` a hand-driven catalog PATCH, DELETE or image upload must carry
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

The jar is `/tmp/fab-verify-<port>/jar.txt` once you set a port. Where a form shows `|-`, pass `-` to skip that argument. `api` and `shot` take a path, and every `drive` verb takes a full URL.

| verb | what it answers | details |
| --- | --- | --- |
| `api`, `sql` | what the route answered, and what was stored | [fixtures](references/fixtures.md#writing-a-scene-or-a-probe) |
| `shot` | what the page looks like, and whether it overflows | [evidence](references/evidence-and-cleanup.md#what-counts-as-proof) |
| `buttons` | which controls a page offers, their names, and names that answer twice | [pressing](references/finding-and-pressing.md) |
| `click` | what one press changes | [pressing](references/finding-and-pressing.md) |
| `form`, `reveal`, `upload` | whether a form, a password eye or a file input works through the page | [forms](references/forms-and-dialogs.md) |
| `colors` | which declaration won: colour, font, shadow, `outline` | [colour](references/color-and-surface.md) |
| `surfaces` | what the eye gets: fill against backdrop, ink contrast, borders | [colour](references/color-and-surface.md#surfaces-what-the-eye-gets) |
| `audit` | page size, danger controls, button shapes, repeated sentences | [layout](references/layout-and-width.md) |
| `rows` | how tall one record is and how far its control sits from its name | [layout](references/layout-and-width.md#rows-what-one-record-costs) |
| `fields` | whether each box fits its widest value | [layout](references/layout-and-width.md#fields-is-a-box-sized-to-its-value) |
| `frame` | how much of the window is inked, and where controls line up | [layout](references/layout-and-width.md#frame-ink-bands-and-control-positions) |
| `motion` | whether a press eases or jumps, with reduced motion too | [motion](references/motion-and-keyboard.md) |
| `reach` | whether every destination is visible and reachable by Tab | [keyboard](references/motion-and-keyboard.md#reach-can-a-reader-get-to-every-destination) |
| `drag`, `press` | whether a handle works by pointer and by key | [dragging](references/motion-and-keyboard.md#drag-and-press) |

Prefer stable handles. `drive buttons` prints every visible button label on a page, which is how a row's offered action set is proven; `drive click` takes an exact accessible name, presses the control, and prints the label sets before and after, plus the page text, which is how a confirmation phrase is read back.

Beside `control-fab`, one check that takes no instance:

```
check-repo-isolation [repo]    # nothing in the real repo may have a second name
```

Run it after every `start --build` and read its exit status. It is the gate on the one thing this harness can do that no test would catch, which is reach back into the real repository or the live data through a hard link. [The serve copy is a hard-link tree](references/harness-internals.md#the-serve-copy-is-a-hard-link-tree) says what it is for.

## Traps that catch any task

- **A missed name in a press-first run does not stop it.** The miss goes into `problems`, and the rest measures the page as it loaded. Names change as boxes fill, so read them again after an edit.
- **A name that answers twice presses the first match.** `buttons` lists these under `collisions`.
- **Every `problems` line must be empty or start with `known:`.** Anything else fails the run.
- **A saved edit is proven with `control-fab sql`**, never by the screenshot.
- **`shot`'s overflow check cannot see inside a pane or popup that scrolls by itself.** Measure those with `drive frame` or a fixture.
- **`npm run db:migrate` and `npm run slots:place` open the live database unless you pass `-- --db <copy>`**, and a copy made with `cp` can be missing committed rows. See [data and files](references/data-and-files.md).
- **`/steps/<type>` shows broken pictures** until you copy the photos in. See [data and files](references/data-and-files.md#photos-on-stepstype).

**`shot` takes a route and an evidence NAME, in that order.** `control-fab shot
/signup u185-signup light 1440 "-"`. Hand it a URL and a path instead and it
loads `$BASE/tmp/....png`, shoots the 404 page, and reports a 404 console line
plus `no button or link answers to …`, which reads as a press that failed rather
than as an argument in the wrong slot. Measured at unit 185.

**Piping `start` to `tail` swallows its refusal, and the instance that keeps answering is serving the OLD build.** `start` refuses to run over a live instance and exits 1, measured on 2026-11-27: `control-fab: already running (pid 388878); stop it first`, `EXIT=1`. But `control-fab start --build 2>&1 | tail -3` carries `tail`'s status, so the refusal reads as a success and nothing in a `set -e` scene stops. The port still answers, every drive call still works, and every figure comes off the build from before your change. Measured cost: one unit verified a whole round against the old bundle and read its own after-snapshot as proof the change had done nothing. **Run `stop` first, or read `${PIPESTATUS[0]}` rather than `$?`.** A delegate reported this as `start` exiting 0; it does not, and the wrong cause would have sent somebody to patch a script that is already correct.

Each of these cost a real debugging round. None is a guess.

## Which reference to read

| your task | read |
| --- | --- |
| A press misses, or a control has no name you can find | [finding-and-pressing.md](references/finding-and-pressing.md) |
| Fill in, upload or save something; work inside a dialog; find where a form is | [forms-and-dialogs.md](references/forms-and-dialogs.md) |
| Colour, contrast, borders, focus rings, dark theme | [color-and-surface.md](references/color-and-surface.md) |
| Width, height, spacing, clipping, repeated text | [layout-and-width.md](references/layout-and-width.md) |
| Animation, keyboard, dragging, drawing speed | [motion-and-keyboard.md](references/motion-and-keyboard.md) |
| Build data for a screen; ask what no verb answers; JobMaker popups | [fixtures.md](references/fixtures.md) |
| Copy or migrate a database; photos and `public/` files | [data-and-files.md](references/data-and-files.md) |
| Decide whether a run is proof; a `problems` line; `stop` refuses | [evidence-and-cleanup.md](references/evidence-and-cleanup.md) |
| Change the harness, or it fails to start | [harness-internals.md](references/harness-internals.md) |

## Cleanup

```
control-fab stop
```

Kills the pid recorded in `$FAB_VERIFY_DIR/server.pid`, which `start` took from whoever owned `$FAB_VERIFY_PORT` once the server answered, and refuses when that pid is not the one answering there now. Never kill by process name: `pkill -f "next start"` will also kill the production service on 8001, and a `pkill -f` matching your own command line kills your shell.

`stop` removes the instance, the verification database, the cookie jar and the credentials file. **It is keyed on the directory, not on the port**, which is why the directory follows the port. It does not touch the evidence directory.

## Feature map

`features/README.md` indexes the maintained verification recipes. Read the index before driving, then follow the matching feature file. A proof that drives one convenient entry point is incomplete when the map lists others.

Keep the map honest: a commit that changes how a screen is driven changes its feature file too.
