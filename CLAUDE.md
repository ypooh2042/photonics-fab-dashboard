# fab-dashboard

Next.js 16 + SQLite. A photonics lab's site, under `apps/web/app/(beta)`, behind
a shared site password (`/login`) plus a per-user account (`/signin`). A FastAPI
GDS analyzer runs beside it.

The site lived under `/beta` until v1.0 and `apps/web/next.config.ts` sends those
addresses on. The code names `app/(beta)`, `lib/beta` and `/api/beta` stayed,
because nobody reads them in an address bar. The surface it replaced,
`app/(dashboard)`, is last in the tree at `85e9be6`.

`apps/web/CLAUDE.md` holds the app's own conventions. This file holds the ones
that are about the checkout, the gates and the live data, because getting one of
them wrong costs either a research database or a night of chasing a build error
that is not in your branch.

## Where the work happens

**Since 2026-12-23 the work happens in the Orca worktree**,
`~/orca/workspaces/fab-dashboard/KIMGROUP-fab-dashboard`, on the branch
`ypooh2042/KIMGROUP-fab-dashboard`. The site people use still runs from the main
checkout, `~/fab-dashboard`, on `master`. Nothing changed in the Orca worktree
reaches it before the Deploy section below. `pwd` and `git worktree list` say
which one you are in.

The Orca worktree has its own `node_modules`, installed with `npm ci`, so all six
gates run there with the paths written below. Install again after
`package-lock.json` changes, and in the main checkout as well before a deploy.

These exist only in the main checkout, because git does not carry them:

| Path under `~/fab-dashboard` | What it is |
|---|---|
| `data/` | the live database and every uploaded file |
| `apps/web/.env.local`, `.env` | the running instance's secrets, never copied |
| `docs/<process>/` | the process articles and their pictures. The site reads them on each request, so an edit there is live at once |
| `new_site_sources/` | the source material the owner drops in |
| `services/gds-analyzer/venv` | the Python that has klayout |

`.claude/RUN-STATE.md` is in the Orca worktree, and the main checkout's is a link
to it, so the two read one queue.

## The rule that outranks the rest

**`data/` is the live research database and there is no staging copy.** Never
write to it, and never open it without `mode=ro`, because `sqlite3` creates a
file on open even for a read-only query:

```
sqlite3 'file:data/fab_dashboard.sqlite?mode=ro' 'SELECT ...'
```

`npm run db:migrate` reads `--db`, then `DB_PATH`, and then falls through to
that file. Always pass `--db` when you mean a copy. Same for
`npm run slots:place -- --db ...`. From a worktree the fallback is that
worktree's own `data/`, which does not exist, so a live migration names the live
file with `--db` or runs in the main checkout.

**Never write `apps/web/.env.local`.** It holds the running instance's hashes.

**The database is WAL.** A plain `cp` of the `.sqlite` without its `-wal`
silently loses committed rows, and the copy then reads as a clean pass. Use
`VACUUM INTO` or `.backup`.

**This is a public repository.** Re-check every commit for real names, internal
hostnames, secrets and live-data figures. `new_site_sources/` is gitignored
because it holds real run data.

**`db/schema.sql` cannot be edited.** `scripts/migrations.ts` holds it against a
frozen sha256. Schema changes are a new file in `db/migrations/`. The runner
sorts by filename and maps by version, so gaps in the numbering are fine and
duplicates are refused.

## The six gates, before every commit

```
npm run test:web
npm run test:web:clock                          # the same suite 900 days ahead
npx tsc --noEmit -p apps/web
npm run typecheck:scripts
cd apps/web && npx eslint .                     # read the COUNT, not the exit code
cd apps/web && ../../node_modules/.bin/next build
```

**A test that writes a future date down expires, and gate two is what catches
it.** Master has gone red overnight twice with nothing in the tree changed,
because a read like `listOpenSlots` drops a slot whose day is behind
`labToday()`. Pushing the literal to a later month rewinds the timer rather than
stopping it, so a future date in a test comes off the lab's own clock.
`test:web:clock` walks the suite 900 days ahead of whatever today is and is what
tells the two apart; `apps/web/vitest.setup.ts` says how the shift works.

It is a gate on the owner's instruction, 시계 쓸기도 같이 돌려줘, and it is the
cheaper half of a measured trade: the test gate roughly doubles, and the last
bomb of this shape would have turned master red on 2026-12-02 with nobody having
touched the tree. Nothing in CI sets the variable, so this gate is the only
thing that runs it.

**eslint has a baseline of zero.** One is yours. Fix the shape rather than
suppressing it.

**Never `npx next build`.** In a detached copy it resolves nothing locally,
installs the latest Next release and fails in static export with an error that
looks like a defect in your branch.

**From an agent worktree, gate six's path belongs to the checkout around it.** An
agent worktree sits at `.claude/worktrees/<name>/` inside the Orca worktree or
the main checkout and has no `node_modules` of its own, so from `<worktree>/apps/web` the relative
`../../node_modules/.bin/next` is a path that does not exist and the gate dies
with `No such file` before it compiles anything. Node's upward resolution saves
the other five gates, which run through `npm` or `npx` from the repo root, but
this one names the binary by path. Use the absolute path of the surrounding
checkout, `<checkout>/node_modules/.bin/next build`, **from the agent worktree's
own `apps/web`**. Measured by u211 on 2026-12-14; three earlier units paid a
round for it each.

**The paragraph above said "or `cd` to the main checkout", and that sentence
broke the live site.** A delegate read it, ran gate six from
`~/fab-dashboard/apps/web`, and the build replaced the `.next` the
running service was serving from. Measured within the hour on 2026-12-14: one of
the eleven resources `/login`'s HTML asks for answered 500, because the server
had booted against a manifest that no longer existed on disk. The absolute path
is about which *binary* runs. It is not about which *directory* you run it in,
and the two were collapsed into one sentence.

**So: a delegate works in a worktree, and never in the main checkout.** The main
checkout is the deploy target, by the Deploy section below, which makes gate six
there an unreviewed release of whatever branch is checked out. The gate is still
real from a worktree: `next build` writes `.next` inside the worktree, measured
four times on 2026-12-14. Only the root chat builds in the main checkout, and
only to deploy. The root chat's own work is in the Orca worktree, where a build
replaces nothing that anybody is using.

**A delegate's `tsc` in a worktree is a real gate, and the reason is worth
knowing before somebody "fixes" it.** An agent worktree at
`.claude/worktrees/<name>/` has no `node_modules` of its own, which looks like a
silent false pass: `npx tsc --noEmit -p apps/web` prints nothing and exits 0.
Measured on 2026-11-27, it is not false. The worktree sits *inside* the main
checkout, so Node's upward resolution finds `~/fab-dashboard/node_modules`;
from such a worktree `require.resolve("zod")` and `require.resolve("typescript")`
both land there, tsc reads 1363 files against the main checkout's 1371, and an
injected error is caught either way. **A worktree created outside any checkout
with an install finds nothing above it**, and then the gate fails loudly on
unresolved imports rather than quietly. The Orca worktree is outside, which is
why it has an install of its own.

**The test gate has a second requirement since the render tests landed.** A
render test imports `jsdom` and `dom-accessibility-api`, so the upward resolution
that finds `vitest` has to find those too. It does once the main checkout has
installed them, and when it cannot the gate fails loudly with `Cannot find package`
rather than passing hollow, which is the property this paragraph cares about.
`jsdom` is imported as a library and is NOT a vitest environment: `environment` is
still `node` for every file the suite collects. Vitest resolves an environment package relative to
its own install, so a `// @vitest-environment jsdom` pragma dies under a worktree
running the main checkout's vitest. Measured by u193.

**`next build` does NOT die in a git worktree, and this paragraph used to say it
did.** The claim was recorded on 2026-11-25 (`2e89479`) and is now falsified by
four measurements: units 206 (twice), 207, and me on 2026-12-14 in a throwaway
worktree at master. Exit 0 each time, the full route listing, zero occurrences
of `workStore` in the log, and `.next` written inside the worktree rather than
the main checkout.

Next is pinned at 16.2.11 in `package.json` and `node_modules/next` has not been
reinstalled since 2026-07-24, so a version bump is not the explanation.

**The paragraph above used to guess at why it was ever recorded, and u233
measured the answer on 2026-12-14: a worktree that has its own `node_modules`.**
Gate six names the main checkout's binary by absolute path, so `next` itself is
loaded from `~/fab-dashboard/node_modules` while the app being built
resolves `next` and `react` from the worktree's own copy. Two Next runtimes means
two async-local-storage modules, and the store one of them opens is invisible to
the other, which is exactly `Expected workStore to be initialized`.

It reproduces and un-reproduces cleanly. The same tree, same files, same command:
with `<worktree>/node_modules` present the build dies at `Generating static
pages (0/73)` on two or three pages that change from run to run -- `/account`,
`/layout-convert`, `/queue` -- and with it moved aside the same build exits 0 with
all 73. Master and the merge base both built clean in a throwaway worktree that
had no `node_modules`, which is what sent the search to the one difference between
the two directories.

So the nondeterministic page set is the tell. A real prerender error names the
same page every time; this one names whichever pages the crashed workers had.

**And it is not a version skew, which I checked before letting this paragraph
replace my own guess.** The stray install is *hardlinked* to the main checkout:
`node_modules/next/package.json` and the worktree copy's report the same inode
(6841679) and the same version (16.2.11). The bytes on disk are one file. Node
keys a module by its resolved path rather than by its inode, so the same file
reached by two paths is loaded twice and gets two module registries, and that is
where the second async-local-storage comes from. A worktree is created by
hardlinking the repo, so an install that lands at its root is shared storage and
costs almost no disk, which is why nobody notices one sitting there.

**Never run `npm install` or `npm ci` inside an agent worktree.** Upward
resolution already finds the surrounding checkout's packages, which is what the
two paragraphs above this one are about. The Orca worktree is not an agent
worktree: it runs its own `next` against its own packages, which is one runtime. `apps/web/node_modules/.vite`, which the
test gate writes, is harmless and measured: the build passes with it in place.
It is a full install at the worktree root that breaks gate six.

**A second way a worktree grows a root `node_modules`, measured by u220 on
2026-12-14.** `npx vitest run <file> --root .` from the worktree root writes
`<worktree>/node_modules/.vite/vitest`. That directory is too small to break
gate six, but `control-fab`'s hardlink step is guarded on the directory's
absence, so the next `start --build` copies the stray in, skips the hardlink,
and dies with `serve/node_modules/.bin/next: No such file or directory`. It
reads like a broken harness and is not. Remove the directory and start again.
To run one test file, pass the path to `npm run test:web` rather than reaching
for `vitest --root`.

If the invariant appears with no `node_modules` in the worktree, then read it as
a page calling a request-scoped API during prerender and look at the diff.

**Do not bulk-run prettier, and never without a width.** Nothing in this repo
runs prettier: there is no CI step, no hook and, until 2026-12-14, no config.
That left the default `printWidth: 80` fighting a codebase written wider, and a
`prettier --write` on one file then arrives as hundreds of reformatted lines
with the real edit buried inside. Unit 208 lost two rounds to this, showing 658
changed lines in `flows.ts` and 1047 in `i18n.ts`, and caught it both times only
by reading the diff.

Measured over every `.ts`/`.tsx` under `apps/web` on 2026-12-14: p50 is 40
columns, p90 is 81, p95 is 92, p99 is 112. At 80 the formatter rewrites 11.2% of
all lines (14674 of 131119); at 100 it is 2.7%. So `.prettierrc.json` now pins
`printWidth: 100`, which is the number the code was already written to.

The config stops the width from being wrong. It does not make a repo-wide
`prettier --write .` a good idea, and that is still 3604 lines nobody reviewed.

**`apps/web/.next/types/validator.ts` goes stale** and yields one spurious
`TS2307`. It is gitignored. Filter it.

## Deploy

A `next build` in the main checkout **is** the deploy: the service's
`WorkingDirectory` is that tree. So a build in the main checkout also replaces
the bundle any locally running verification instance is serving.

From the Orca worktree, with the gates passed and the work committed:

```
git -C ~/fab-dashboard merge --ff-only ypooh2042/KIMGROUP-fab-dashboard
cd ~/fab-dashboard/apps/web && ../../node_modules/.bin/next build
systemctl --user restart fab-dashboard-web.service
git -C ~/fab-dashboard push origin master
```

If the merge is not a fast-forward, stop and find out why. A migration goes in
between the merge and the build, after a backup.

**The history before v1.0 is private.** `master` starts from the public v1.0
commit, and the 1,242 commits before it are on the local branch
`archive/before-v1.0`, because they hold the process articles the owner took out
of this repository. A commit hash in a comment or a document that `master` does
not know is there: `git show <hash>` still finds it on this machine. A local
`pre-push` hook refuses a push that carries any of it, and it is not to be
bypassed with `--no-verify`.

The analyzer is `fab-dashboard-gds.service`, with health at `/health`.

## Verification

`.claude/skills/verify-fab-dashboard/` drives the real app. Read its SKILL.md in
full before using it; its traps section is measured, not guessed.

Two that bite immediately. `harness-paths.sh` uses
`${FAB_VERIFY_PORT:+-$FAB_VERIFY_PORT}` and `:+` fires on the default too, so an
exported port has to be kept for **every** call or you point at another
instance. And the production site has its own port, which no verification run
may ever drive.

Never `pkill -f` a pattern that also matches your own command line, and never
kill by process name: `pkill -f "next start"` also kills the production service.
Kill by pid, or use `control-fab stop`.

## Resuming

**A session that resumes, or that has just been compacted, reads
`.claude/RUN-STATE.md` and continues the top item of its queue.** That file is
gitignored and holds the live queue, the ports in use, what is merged, what is
held back and where the written-but-unlaunched briefs are. It exists because a
compaction summary preserves the narrative and loses the queue, and the work
then stops with nobody having decided to stop it.

Keep it current as the work moves, not at the end.

**The task list is part of that state, and it drifts in both directions.**
Spawning a delegate sets its task to `in_progress`; a unit with no task row gets
one before the delegate starts; and a task nobody is working, because it is
blocked or waiting on a decision, goes back to `pending` with its `blockedBy`
set. `in_progress` means an agent is on it right now and nothing else. Measured
on 2026-11-27: the owner found a task sitting `in_progress` for two days with
nobody on it, and the same list had a running delegate's task still `pending`
and a second running delegate with no row at all.

## Versioning

The badge beside the site's name shows the newest release in
`apps/web/lib/beta/changelog.ts`, and pressing it goes to the update log page,
`/changelog`, which lists that file's lines by day. **A commit that changes
something a lab member can see adds its line there in the same commit**, written
in the screen's own words, in Korean and English, and with no names or live
figures because this repository is public.

`docs/versioning.md` says when the number moves; the owner approved it on
2026-12-21. v1.0 is the release that moved the site from `/beta` to the main
address. `changelog.test.ts` holds the
order, the dates, both languages and `apps/web/package.json` to the badge.

## Commits

Conventional type prefix. The repo also uses `site:` for surface changes. The
body carries the *why*; comments in this repo are design records, so a change
that falsifies a docblock fixes that docblock in the same commit.
