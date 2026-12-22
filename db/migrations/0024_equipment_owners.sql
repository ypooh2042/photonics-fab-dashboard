-- Unit 24: who runs each piece of equipment, and how a designer reaches them.
--
-- `CVD Oxide 증착 담당자는 1명. 이 담당자는 사이트 관리자가 계정 관리에서 자격을
-- 부여함. 특별히 슬롯 권한이 있는 것은 아니므로 권한 변경은 불필요. 사용자가 보고
-- 연락할 수 있도록 하는 것이 목적임.` `칩 다이싱도 ... 담당자는 1명.` `이빔 공정
-- 담당자도 계정 관리자가 지정 가능. 이빔 공정의 경우는 여러 명 지정이 가능.`
--
-- THIS TABLE GRANTS NOTHING, which is the one thing about it worth getting
-- wrong-proof. slot_operator_grants remains the only row that decides who may
-- open or edit a 공정 슬롯, and lib/beta/session.ts, which is where a request
-- becomes a caller and where every capability on this surface is a field, does
-- not read this table. equipment-owners.test.ts reads that file off disk and
-- fails if it ever does, which covers the likely mistake rather than every
-- possible one: a re-export through a third module would pass it. The two are
-- deliberately not named alike: a grant is granted_by and confers authority,
-- an equipment owner is named_by and confers a name and an address.
--
-- Named 담당자 rather than operator for the same reason. `operator` on this
-- surface already means the slot-operator capability, and a column calling the
-- contact an operator is the first step towards somebody checking it for
-- permission.


-- Who runs one piece of equipment. The lab has three and they are the three a
-- slot can be opened for, so the key is the slot's own step type rather than a
-- second vocabulary for the same machines.
--
-- THE CARDINALITY IS IN THE SCHEMA AND NOT IN A COMMENT. Oxide deposition and
-- dicing hold one person each and the e-beam holds several, so a second oxide
-- owner is refused by the index below rather than by a validator somebody has
-- to remember to call. The composite primary key says "a person holds a piece
-- of equipment at most once" and the partial unique index says "two of the
-- three hold at most one person"; between them every illegal row is unwritable.
CREATE TABLE equipment_owners (
  step_type TEXT NOT NULL CHECK (step_type IN ('ebeam_litho', 'cvd', 'dicing')),

  -- No ON DELETE, which is SQLite's NO ACTION and refuses the delete, exactly
  -- as slot_operator_grants does. Retiring an account clears its rows here in
  -- the same transaction that clears the grant, so a retired person is never
  -- still listed as the lab's contact for a machine.
  user_id INTEGER NOT NULL REFERENCES users(id),

  -- The admin who named them, kept for the same reason slot_operator_grants
  -- keeps its grantor: this is the record of a decision somebody made. It
  -- stays resolvable after that admin retires, because 0002 keeps the row.
  named_by INTEGER NOT NULL REFERENCES users(id),

  named_at TEXT NOT NULL DEFAULT (datetime('now')),

  PRIMARY KEY (step_type, user_id)
);

-- `담당자는 1명`, as a constraint rather than as a sentence. The predicate lists
-- the sole-owner equipment explicitly instead of excluding the e-beam, so
-- adding a fourth machine makes a deliberate choice here rather than inheriting
-- whichever rule the NOT happened to give it.
CREATE UNIQUE INDEX idx_equipment_owners_sole
  ON equipment_owners(step_type)
  WHERE step_type IN ('cvd', 'dicing');

-- What one person is in charge of, which is the direction the account list and
-- the retirement sweep both read in. The primary key serves the other
-- direction and cannot serve this one.
CREATE INDEX idx_equipment_owners_user ON equipment_owners(user_id);


-- The person a 공정 슬롯 names, which is not the person who opened it.
--
-- `공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해, 담당자가 부재한
-- 경우엔 다른 담당자를 지정할 수 있도록 함.` opened_by is a fact about the past
-- and cannot move; this is a fact about who is standing at the machine and has
-- to, because the named person goes on leave and somebody covers for them.
--
-- NOT `owner_user_id`, AND THAT IS THE SECOND NAME THIS FILE PICKED FOR A
-- REASON. On this surface `owner_user_id` already means the ownership key:
-- 0001 gives it to layout_files as whose bytes those are, 0004 and 0007 give
-- it to layouts and chips as whose those are, and
-- apps/web/lib/beta/schema-drift.test.ts reads sqlite_master for that exact
-- column name. On a slot the person who owns the row is opened_by, and this
-- column names somebody else. A reader who met `slots.owner_user_id` would
-- have every precedent in this schema telling them it was the ownership key,
-- and the first thing anybody does with an ownership key is compare it to the
-- caller. The same argument as the 담당자-not-operator one above, applied to
-- the other half of the vocabulary.
--
-- NULLABLE, AND NOT DEFAULTED TO THE OPENER. Every row that exists right now
-- predates this column and nobody has been named on any of them, so "nobody is
-- named yet" is a state the card has to be able to say out loud. Filling it
-- with opened_by would make that state unrepresentable and would also assert
-- something false about two slots already in the live database.
--
-- ALTER TABLE rather than 0023's twelve-step rebuild, measured rather than
-- assumed: a rebuild is what a dropped column or a widened CHECK needs, and
-- this adds a column no existing constraint names. SQLite's ADD COLUMN rewrites
-- the schema and not one row, so every slot already stored keeps its bytes and
-- reads back NULL here. The REFERENCES clause is legal because the implied
-- default is NULL, and scripts/migrations.ts runs foreign_key_check inside the
-- same transaction, which an all-NULL column passes.
ALTER TABLE slots ADD COLUMN in_charge_user_id INTEGER REFERENCES users(id);

-- Answers "which slots is this person named on", which is what a later unit
-- reassigning an absent owner will ask and what makes the retirement sweep
-- cheap. Partial, because the column is NULL on every slot nobody has been
-- named on and an index over those rows would be an index over the majority
-- answering a question nobody asks.
CREATE INDEX idx_slots_in_charge ON slots(in_charge_user_id) WHERE in_charge_user_id IS NOT NULL;
