# How the harness works, for changing it or when it misbehaves

Read this before editing `control-fab`, `drive.mjs` or `harness-paths.sh`, or when `start`, `doctor` or `check-repo-isolation` says something you did not expect.

- [One port, one directory](#one-port-one-directory)
- [Which `node_modules` a worktree run uses](#which-node_modules-a-worktree-run-uses)
- [Before 2026-12-23: worktrees without an install](#before-2026-12-23-worktrees-without-an-install)
- [Never `npx`](#never-npx)
- [Password hashes in the environment](#password-hashes-in-the-environment)
- [The serve copy is a hard-link tree](#the-serve-copy-is-a-hard-link-tree)

## One port, one directory

**The directory follows the port on purpose.** The two used to be independent, and everything a run owns except the port hangs off the directory. An agent overriding only the port therefore got its own server and shared the other run's database, jar and pidfile. Measured: the second `start` refused with `already running (pid N); stop it first`, naming the **first** run's pid, and the `stop` that invites then killed that process on a port this run had never named and deleted its database. The script was telling the agent to do the destructive thing. Setting only `FAB_VERIFY_PORT` is now sufficient and is the form to use. `stop` also refuses when the pid it recorded is not the one answering on its port.

**ONE VALUE DIVERGES AND IT IS THE DEFAULT.** `harness-paths.sh` builds the directory as `${FAB_VERIFY_DIR:-/tmp/fab-verify${FAB_VERIFY_PORT:+-$FAB_VERIFY_PORT}}`, and `:+` fires on any value that is set, including `8099`. So `export FAB_VERIFY_PORT=8099` points every later verb at `/tmp/fab-verify-8099` while a bare `start` owns `/tmp/fab-verify`, and `doctor` then answers `not started by this harness` about a server that is running fine. Measured three times in one night by three separate agents. **Either name a non-default port and set only that, or take the default by setting neither and passing `FAB_VERIFY_DIR=/tmp/fab-verify` if a script needs the path spelled out.** Exporting the default number is the one form that lies to you.

## Which `node_modules` a worktree run uses

The Orca worktree has a `node_modules` of its own, which `scripts/setup-worktree.sh` copies in when Orca creates it, and `control-fab` uses that one. The test is `$REPO/node_modules/.bin/tsx`: when that is executable, `NODE_MODULES` is the worktree's own, and only when it is not does the script fall back to the main checkout's, found through `git rev-parse --git-common-dir`. With `--build` the worktree's `node_modules` is hard-linked into the serve copy with everything else, the build runs `$SERVE_DIR/node_modules/.bin/next`, and the server runs `$NODE_MODULES/.bin/next start`.

A new worktree carries none of the gitignored directories, and three of them are load-bearing:

- `node_modules`. `scripts/setup-worktree.sh` puts it there; run it by hand when `node_modules/.bin/next` is missing. The fallback above still serves a worktree that has none, by hard-linking the main checkout's into the serve copy, but those are the files the live site runs from and the gates need the worktree's own install anyway: `playbook/gates.md` says why under "Next 두 벌". Do not symlink one into the worktree; that writes into the tree under test.
- `services/gds-analyzer/venv`. Not handled, because `control-fab` never invokes it; only you do. Run `make-booking-gds.py` with the **main checkout's** `services/gds-analyzer/venv/bin/python`, which is the interpreter that has klayout. `git rev-parse --git-common-dir` names the main checkout from inside a worktree.
- `apps/web/.next`. This is why `start` **without** `--build` cannot work from a new worktree at all: there is no prior build to serve. Measured, it fails with `Could not find a production build in the '.next' directory`. Once a gate has built one, it is the build from when the gate ran. Always pass `--build` here.

**A `node_modules` HOLDING ONLY A CACHE MAKES `start --build` DIE, AND VITEST
IS A WAY TO GET ONE WITHOUT INSTALLING ANYTHING.** The hardlink of the fallback
is guarded by `[ ! -d "$SERVE_DIR/node_modules" ]`, so a directory of that name
in the worktree is copied in and the guard then skips the copy that would have
put `next` there. Measured on 2026-12-14: `npx vitest run <file> --root .` from a
worktree root writes `<worktree>/node_modules/.vite/vitest` and nothing else,
and the next `start --build` failed with
`/tmp/fab-verify-8110/serve/node_modules/.bin/next: No such file or directory`
and `build failed; full log at /tmp/fab-verify-8110/build.log`, which reads like
a broken harness rather than like a stray directory. Look inside, and when
`.vite` is all it holds, remove that directory and run
`scripts/setup-worktree.sh`. **Run the suite as `npm run test:web`**, which roots
at `apps/web` and writes `apps/web/node_modules/.vite`; `playbook/gates.md`
records that one as harmless and it is, because `$SERVE_DIR/node_modules` is what
the guard looks at.

## Before 2026-12-23: worktrees without an install

This record is from when agents lived in `.claude/worktrees/`, inside the checkout. Its measurement stands and its instruction does not: today the install comes from `scripts/setup-worktree.sh`, a full copy, because a hard link into the main checkout is the live site's own file.

**A worktree runs this harness once its `node_modules` is a real directory.** A fresh `git worktree` has none, and a symlink to the main checkout's fails the build with `Symlink [project]/node_modules is invalid, it points out of the filesystem root`, because `cp -al` copies the symlink and Turbopack then resolves outside its own tree. `cp -al <main checkout>/node_modules node_modules` in the worktree works: measured this session, `control-fab start --build` from a worktree on `FAB_VERIFY_PORT=8097` reached a serving instance. That is what lets several agents verify at once on different ports without sharing a checkout. The hard-link copy costs no disk.

## Never `npx`

**`npx` in a detached copy or a worktree downloads a different binary.** `npx next build` resolves nothing locally, installs the latest release, and fails in static export with an error that looks like a real defect in your branch. The same holds for `npx tsx` from a worktree, where there is no local `node_modules` and no global `tsx`, so the hash and the migration step reach for the network. `control-fab` invokes `$NODE_MODULES/.bin/next` and `$NODE_MODULES/.bin/tsx` for exactly this reason, and hard-links the whole repo rather than one app directory so workspace resolution survives.

## Password hashes in the environment

**A bare `$` in an exported bcrypt hash is eaten.** `@next/env` runs dotenv-expand over `process.env`, not only over the file, so `VIEWER_PASSWORD_HASH=$2a$12$...` arrives corrupted and every login answers 401. Escape every `$` as `\$`, exactly as `password_change` does when it writes the file. `control-fab` does this. Measured: bare 401, escaped 200.

## The serve copy is a hard-link tree

**`cp -al` of the repo hard-links `.git`, and a write in the copy reaches the real repository.** This is the sharpest thing in this skill. The serve copy is a hard-link tree, so every file it took has two names and one set of bytes.

Measured on a plain checkout: 26 paths aliased on a toy repo and **3562 on this one**, `.git/config`, `.git/HEAD`, `.git/ORIG_HEAD`, `.git/packed-refs`, both reflogs and every hook sample among them. Measured from a worktree: `.git` is a single file holding `gitdir:` into the real repository's `.git/worktrees/<name>`, so one link reaches the whole repository with none of its contents copied.

What it costs is not symmetrical, and the difference is worth knowing. **A writer that uses a lock file and a rename escapes**, because the rename replaces the directory entry and breaks the link; refs, the index and `git config` all work that way. **A writer that appends or truncates in place corrupts.** Measured: a commit made inside the throwaway copy appended its line to the real repository's `.git/logs/HEAD` and overwrote its `COMMIT_EDITMSG`, while the ref did not move, leaving the real repository with a reflog naming an object it does not have and `git fsck` reporting `error: HEAD: invalid reflog entry`.

`.git`, `data` and `.claude` are therefore excluded from the copy rather than removed after it, because copying and then removing leaves a window and several agents run here at once. `.claude` is in the list because a main checkout holds `.claude/worktrees/<name>/.git` per agent worktree, each of which is another door into the same repository, and excluding `.git` alone leaves every one of them.

`check-repo-isolation` is the gate. After a `start --build`, `find .git -type f -links +1` in the real repo must print nothing, and the serve copy must carry none of the three. Run it and read the exit status; a passing run is not evidence unless you looked.
