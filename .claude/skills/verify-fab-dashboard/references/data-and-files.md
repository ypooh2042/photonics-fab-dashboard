# Databases and files an instance reads

Read this before copying a database, running a migration or a placer, or opening a page whose pictures come from the data directory.

- [Copying the database](#copying-the-database)
- [Migrating a copy](#migrating-a-copy)
- [Photos on `/steps/<type>`](#photos-on-stepstype)
- [Files under `public/`](#files-under-public)

## Copying the database

**A plain `cp` of this harness's database silently hands you a stale copy, and it combines badly with the trap below it.** The instance runs in WAL mode, so committed rows live in the `-wal` file beside the `.sqlite` until a checkpoint. Measured: a `cp` taken straight after the placer wrote 25 slots held **zero** of them, so a dry run against that copy reported `25 placed` a second time and would have read as an idempotency pass. Use `sqlite3 "file:<db>?mode=ro" "VACUUM INTO '<copy>'"` or `.backup`, never `cp`. The reason the pair is dangerous is that the `--db` trap tells you to dry-run against a copy, and this one makes the copy lie; a figure wrong in an obvious direction caught it, and a subtler one would have passed.

## Migrating a copy

**`npm run db:migrate` reads `DB_PATH`, and ignores any other name.** `scripts/migrate.ts` resolves `--db` then `DB_PATH` then the default, which is the live database. A misremembered variable does not fail: it falls through and migrates production. Measured: a run intended as a dry run against a copy, given `FAB_DB_PATH`, left the copy at its old version and took the live database forward one. Pass `--db <path>` rather than an environment variable, and read back `SELECT MAX(version) FROM schema_migrations` from **both** files before believing which one moved.

## Photos on `/steps/<type>`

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

## Files under `public/`

**`next start` caches the `public/` listing at boot.** A file added to `apps/web/public/` after the server started answers 404 until it restarts.

**`public/` has no directory index.** `/proto/` redirects to `/proto` and 404s; only `/proto/index.html` serves.
