-- Unit 2: account retirement. Removing a person from the lab must not remove
-- what they did in it.
--
-- A users row carries two different things. The account is credentials, status,
-- sessions, capability grants and storage, and it is revocable. The person is
-- the id, the display name and the email, and it is permanent, because it is
-- the key every future process record attributes work to. Retiring an account
-- clears the first and keeps the second, so the row survives its own deletion.
--
-- CONSTRAINT FOR EVERY LATER UNIT: a users row outlives the account it carried.
-- Every future table that attributes work to a person foreign-keys to
-- users(id), and none of them may assume the account is live. An attribution
-- join that filters status = 'active' would make a retired person's history
-- vanish from the UI, which is the exact opposite of why the row is kept. Join
-- on users.id for the name; read status only to decide whether somebody may
-- act right now.
--
-- 'rejected' leaves the lifecycle. A declined signup never became a member, so
-- it has no legacy to keep and its row is deleted outright, which frees the
-- login id for reuse and keeps the roster of past members a roster of people
-- the lab worked with. The live database holds no row in that status, so this
-- migration moves no data; if one existed, the status CHECK below fails the
-- whole file rather than guessing where it should land.
--
-- users is rebuilt the twelve-step way, because SQLite cannot drop a NOT NULL
-- or widen a CHECK in place. The runner already holds foreign_keys = OFF for
-- exactly this and runs foreign_key_check inside the same transaction.

CREATE TABLE users_new (
  id INTEGER PRIMARY KEY,

  -- Nullable now, and still the only login key. A retired account has no login
  -- id and no password, so findCredentialsByUsername cannot match it however
  -- the caller spells the id: the row is unreachable structurally rather than
  -- behind a status check somebody has to remember to write. SQLite allows many
  -- NULLs in a UNIQUE column, which is what lets every retired account coexist.
  username TEXT UNIQUE
    CHECK (username IS NULL OR username GLOB '[a-z][a-z0-9_]*')
    CHECK (username IS NULL OR length(username) BETWEEN 3 AND 32),

  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),

  -- Contact information only. Never a login key, never verified, deliberately
  -- NOT UNIQUE, since two accounts sharing a lab address is not an error.
  -- There is no mail of any kind in this system.
  email TEXT NOT NULL CHECK (length(trim(email)) > 0),

  password_hash TEXT,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'suspended', 'reset_required', 'deleted')),

  -- The admin's suspension reason, shown to that person on their next login
  -- attempt. With no mail channel it is the only way to tell them. Never holds
  -- a password.
  status_note TEXT,
  status_changed_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- When the account was retired. The person stays; this is the date the lab
  -- stopped giving them access.
  deleted_at TEXT,

  -- Per account so the operator can raise one person's allowance without a
  -- code change. 2 GiB.
  storage_quota_bytes INTEGER NOT NULL DEFAULT 2147483648
    CHECK (storage_quota_bytes >= 0),

  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Retirement is one fact, so these three move together or not at all. No
  -- UPDATE can leave a row that reads as retired and still answers a login, or
  -- a live account with no password to check.
  CHECK ((status = 'deleted') = (username IS NULL)),
  CHECK ((status = 'deleted') = (password_hash IS NULL)),
  CHECK ((status = 'deleted') = (deleted_at IS NOT NULL))
);

INSERT INTO users_new (id, username, display_name, email, password_hash, status, status_note,
                       status_changed_at, deleted_at, storage_quota_bytes, last_login_at,
                       created_at, updated_at)
SELECT id, username, display_name, email, password_hash, status, status_note,
       status_changed_at, NULL, storage_quota_bytes, last_login_at,
       created_at, updated_at
  FROM users;

DROP TABLE users;

ALTER TABLE users_new RENAME TO users;

CREATE INDEX idx_users_status ON users(status, created_at);
