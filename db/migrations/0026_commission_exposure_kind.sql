-- Unit 84: which kind of exposure a commission is asking for.
--
-- 이빔의 경우, 공정 시간 뿐만 아니라 의뢰 가능한 칩 개수도 제한이 있으므로
-- 구현이 필요함. 정렬 노광 칩은 1로당 2개, 일반 노광 칩은 1로딩당 2개까지
-- 가능함. (정렬 노광 칩 2칸은 일반 노광 칩도 들어갈 수 있음. 즉, 정렬 노광
-- 칩은 로딩당 최대 2개, 일반 노광 칩은 1로딩당 최대 4개임.)
--
-- An electron-beam loading holds four seats. Two of them take only a plain
-- exposure. The other two take an aligned exposure or a plain one. So a loading
-- holds at most two aligned and at most four chips in all. None of that
-- arithmetic is in this file and none of it is in this unit: this file adds the
-- fact the arithmetic will be about, which is that the two kinds are different
-- kinds of request and the site did not know it.
--
-- ON THE COMMISSION AND NOT ON THE CHIP. A chip's layout does not decide this.
-- Whether this exposure has to land on a pattern already written is a property
-- of the run being asked for, and a chip with two lithography levels is two
-- commissions whose answers differ: the first writes on bare resist, the second
-- has to find the first. The commissions row is the row that says "please
-- expose this", so it is the row that says how. 0010 put the same argument the
-- other way round for chips.ebeam_mode, which answers who runs the beam.

-- A TABLE REBUILD RATHER THAN ALTER TABLE ADD COLUMN, for one reason: SQLite
-- needs a constant default to add a NOT NULL column, and a default is the thing
-- this column must not have.
--
-- 0010 took the other trade for ebeam_mode and wrote down what it cost: the
-- column carries DEFAULT 'self_run' forever, and its comment has to claim the
-- default is "reachable only by a row that predates the column", which is true
-- of the application and not of the schema. An INSERT that forgets the field
-- gets an answer nobody gave. This column has 0010's own argument against that
-- and none of its constraints, because `commissions` holds two rows and
-- `chips` held every chip in the lab. So the shape is the one 0013 used twice:
-- build the table the column wants, copy, drop, rename.
--
-- THIS DROP IS SAFE ONLY WITH PRAGMA foreign_keys OFF, AND 0013 IS NOT THE
-- PRECEDENT IT LOOKS LIKE. scripts/migrations.ts turns the pragma off and runs
-- each file in a transaction, which is the supported path and the only one.
-- Applied by hand on a connection with it on, `DROP TABLE commissions` runs an
-- implicit delete, and the two columns that reference this table both CASCADE,
-- so every member step and every booking of a commission goes with it. The
-- rows copied into commissions_new are then orphaned parents. **Measured: no
-- error, and foreign_key_check afterwards is clean**, because the referrers
-- were deleted rather than left dangling.
--
-- 0013 dropped `slots` and `bookings` the same way and cannot do this, because
-- `bookings.slot_id` has no ON DELETE clause: measured, that drop raises
-- FOREIGN KEY constraint failed and aborts. This is the first rebuild in this
-- schema whose referrers cascade, so it is the first one that fails quietly
-- instead of loudly. A hand-applied run must set the pragma off first.
--
-- No CHECK naming the values, which is 0010's choice for ebeam_mode and 0007's
-- for step_type. SQLite can neither drop nor widen a CHECK, so pinning the list
-- here prices a third kind at another rebuild. The ExposureKind union in
-- lib/beta/commissions.ts is the authority: the write path parses against it
-- and is the only writer, and the read path parses again, so a value no
-- registry knows fails at the module boundary rather than reaching a page as a
-- typed value.
CREATE TABLE commissions_new (
  id INTEGER PRIMARY KEY,

  -- Unchanged, comment and all, because a rebuild that paraphrases what it
  -- copied is a rebuild that can disagree with the file that wrote it.
  --
  -- CASCADE for the reason 0007 gives for flow_steps. A commission has no
  -- meaning away from its chip, and without this, the one path that will ever
  -- delete a chip for real becomes an ordering problem rather than a statement.
  --
  -- Stated here AND on every member row, which is the one place this schema
  -- says a fact twice. It is here because "this chip's commissions" is a read
  -- the mode gate does on every chip creation and every flow edit, and going
  -- through flow_steps for it would mean a DISTINCT over the member rows to
  -- answer a question about the parent. The agreement is not enforced by a
  -- constraint and that is said rather than claimed away: a composite foreign
  -- key from flow_steps (chip_id, commission_id) would enforce it and costs a
  -- rebuild of flow_steps, which bookings references. What holds it instead is
  -- that lib/beta/flows.ts inserts the commission and its three members in one
  -- transaction with one chip id, and that nothing in this app moves a step
  -- between chips, so the disagreeing state has no write path to reach it
  -- through. flows.test.ts pins both halves.
  chip_id INTEGER NOT NULL REFERENCES chips(id) ON DELETE CASCADE,

  -- 'aligned' or 'plain'. NOT NULL and no default, so a caller that did not ask
  -- the designer gets an abort here rather than an answer the schema invented.
  -- The route refuses it first, with `400 invalid_input`, because its command
  -- schema requires the field; the sentence a designer reads is the client's,
  -- out of the dictionary.
  exposure_kind TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 'plain' FOR THE ROWS THAT ALREADY EXIST, which is an answer about them rather
-- than a preference, and the one decision in this file that can be wrong.
--
-- Measured against the live database read-only before writing this: two
-- commissions, both on one chip called `test` created the day before, both
-- written in the same second by the flow generator, no condition picked on any
-- of their six member steps and no booking anywhere in the file. So the literal
-- below converts two rows of somebody's smoke test and no research data.
--
-- 'plain' AND NOT 'aligned' for 0010's reason. 일반 노광 is the answer that
-- acquires nothing: a loading's four seats all take a plain exposure, and only
-- two of them take an aligned one, so marking a row aligned would have it claim
-- the scarcer seat on a request whose designer never asked for it.
--
-- AND NOT DERIVED FROM THE FLOW, although the shape of this particular chip
-- invites it. Its two bodies are the first and second patterning of a
-- two-level flow, so by the lab's physics the second one is an aligned
-- exposure, and a migration that numbered the bodies per chip would record that
-- correctly. 0010 named exactly this temptation and refused it: "Marking an
-- existing chip commissioned would also be a second guess of exactly the kind
-- this file exists to delete, and this time from the shape of the flow rather
-- than from a GDS." Guessing from the shape of the flow is what that sentence
-- forbids, so the second body comes out of here saying 'plain' and the designer
-- can correct it in one command. Nothing is lost by the correction: there is no
-- booking to cancel and no condition to pick again.
INSERT INTO commissions_new (id, chip_id, exposure_kind, created_at)
  SELECT id, chip_id, 'plain', created_at FROM commissions;

DROP TABLE commissions;

ALTER TABLE commissions_new RENAME TO commissions;

CREATE INDEX idx_commissions_chip ON commissions(chip_id);
