-- Unit 1: accounts. The identity foundation for the slot-driven surface.
--
-- No real name, email or login id appears here. site_admin ships empty, so
-- until ./admin_account runs nobody holds the admin office and the admin
-- surface is unreachable rather than open.
--
-- Nothing here touches equipment_users or layout_submissions. equipment_users
-- is a weekly e-beam capacity bucket whose rows are bound by a
-- sum-equals-weekly_capacity_hours invariant across every row, so a signup
-- that created or claimed one would perturb the live scheduler. users is the
-- sole identity table in the new world, with no foreign key in either
-- direction and no join table.


-- An account. One row per person who logs in to the new surface.
--
-- No role column. Site admin is an office recorded in site_admin, and the
-- slot-operator capability is a grant recorded in slot_operator_grants. Both
-- are separate tables so every users row stays homogeneous.
CREATE TABLE users (
  id INTEGER PRIMARY KEY,

  -- The only login key. Stored lowercase. The GLOB is the same shape
  -- equipment_users.alias enforces in application code, so a username is
  -- always safe as a path segment, a filename prefix and a URL segment, and
  -- nothing downstream sanitizes it a second time.
  username TEXT NOT NULL UNIQUE
    CHECK (username GLOB '[a-z][a-z0-9_]*')
    CHECK (length(username) BETWEEN 3 AND 32),

  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),

  -- Contact information only. Never a login key, never verified, deliberately
  -- NOT UNIQUE, since two accounts sharing a lab address is not an error.
  -- There is no mail of any kind in this system.
  email TEXT NOT NULL CHECK (length(trim(email)) > 0),

  password_hash TEXT NOT NULL,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'reset_required')),

  -- The admin's rejection or suspension reason, shown to that person on their
  -- next login attempt. With no mail channel it is the only way to tell them.
  -- Never holds a password.
  status_note TEXT,
  status_changed_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Per account so the operator can raise one person's allowance without a
  -- code change. 2 GiB.
  storage_quota_bytes INTEGER NOT NULL DEFAULT 2147483648
    CHECK (storage_quota_bytes >= 0),

  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_users_status ON users(status, created_at);


-- The site admin office. Exactly one holder, which the CHECK makes a schema
-- invariant rather than a convention, and which makes handing the office over
-- one UPDATE. A session stores an identity and never an office, so a transfer
-- takes effect on the next request with no session surgery.
--
-- WRITE OWNERSHIP: this table is written only by ./admin_account, the shell
-- script that needs shell access to the box. The web application reads it and
-- never writes it, so no UPDATE from a request path can move or clobber the
-- admin fact, however wrong that request path gets. That is why the office is
-- a separate table rather than a column on users: users is written by signup
-- and by every admin command, and a boolean there would sit inside the blast
-- radius of all of them.
--
-- The holder is an ordinary users row. An outgoing admin keeps that account,
-- active, along with any slot-operator grant.
CREATE TABLE site_admin (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  assigned_at TEXT NOT NULL DEFAULT (datetime('now'))
);


-- Who may open equipment slots. A grant, not an office: several people hold it
-- and the site admin hands it out in the web UI, including to themselves,
-- which is one rule instead of two.
--
-- A table rather than a boolean on users for two reasons. The grantor and the
-- time are audit-relevant because this capability commits lab equipment. And a
-- later unit narrowing the grant per equipment type is one migration adding
-- step_type to the primary key, rather than a data migration plus a change at
-- every caller.
--
-- A grant is currently unconditional and covers every slot type.
CREATE TABLE slot_operator_grants (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  granted_by INTEGER NOT NULL REFERENCES users(id),
  granted_at TEXT NOT NULL DEFAULT (datetime('now'))
);


-- A live login. Opaque high-entropy tokens rather than signed ones, because
-- revocation is a hard requirement: with an opaque token there is no way to
-- learn the caller without touching this table, so the shortest path that
-- compiles is also the correct one.
--
-- The plaintext token never reaches the database, so a copy of this file
-- yields no live sessions. SHA-256 rather than bcrypt because the token is 256
-- random bits and this lookup runs on every request.
CREATE TABLE user_sessions (
  token_sha256 TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

-- Serves revoke-every-session-for-this-user, which runs inside the same
-- transaction as the status change that caused it.
CREATE INDEX idx_user_sessions_user ON user_sessions(user_id, revoked_at);


-- The login attempt ledger. A table rather than in-process state, so
-- throttling survives a service restart with no cache, no cron and no second
-- process.
--
-- username_lower is not a foreign key: attempts against usernames that do not
-- exist are exactly the ones worth counting, and throttling only real
-- usernames would itself enumerate accounts.
--
-- address_hash is a keyed SHA-256 of the client address, so this table is a
-- rate limiter and not a visitor log.
CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY,
  username_lower TEXT NOT NULL,
  address_hash TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('failure', 'success')),
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_login_attempts_username ON login_attempts(username_lower, attempted_at);
CREATE INDEX idx_login_attempts_address ON login_attempts(address_hash, attempted_at);


-- One row per stored file on the new surface. Unit 1 ships the table, the
-- quota column above, the usage reader and the quota assertion. It ships no
-- writer, so this table stays empty until the unit that accepts uploads.
--
-- Storage usage is SUM(byte_size) over the non-deleted rows of every table
-- carrying owner_user_id, derived on every read, with no counter column
-- anywhere. A counter would have two writers, upload and delete, and would
-- drift the first time either crashed between the file operation and the
-- counter update. lib/beta/storage.ts holds the list of accounted tables and a
-- test reads sqlite_master and fails when a table carries owner_user_id
-- without being on it.
--
-- owner_user_id is also the ownership key for every new-surface download, so
-- "may this caller have this file" is one join rather than a heuristic. The
-- old /api/queue/[id]/download and /api/photos/[id] routes have no equivalent,
-- because their rows have no owner, and unit 1 deliberately does not retrofit
-- a check onto them that would reduce to allowing everyone.
--
-- Files live at <data dir>/layouts/u<owner_user_id>/<relative_path>, keyed on
-- the numeric id rather than the username, so a rename never orphans a file.
CREATE TABLE layout_files (
  id INTEGER PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  relative_path TEXT NOT NULL CHECK (length(trim(relative_path)) > 0),
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  sha256 TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('gds', 'svg', 'derived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

-- The SUM in the usage reader reads straight off this index.
CREATE INDEX idx_layout_files_owner ON layout_files(owner_user_id, deleted_at);

-- A live path is unique per owner. A soft-deleted one is not, so the same name
-- can be re-uploaded after a delete.
CREATE UNIQUE INDEX idx_layout_files_live_path
  ON layout_files(owner_user_id, relative_path)
  WHERE deleted_at IS NULL;
