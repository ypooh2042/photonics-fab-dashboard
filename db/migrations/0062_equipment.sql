-- Unit 305, the lab's machines.
--
-- 공정 장비 탭을 신설… 11개 공정 기준으로 정리. Every record on the site hangs
-- off the process flow, and the machines a flow runs on were the piece missing.
-- This is the registry alone: later slices point flow steps at these rows and
-- derive each machine's usage from finished flows, so nothing here records use.
--
-- group_key CARRIES NO CHECK NAMING THE GROUPS, for the reason flow_steps
-- gives for step_type: the list is code (EQUIPMENT_GROUPS in
-- lib/beta/equipment-groups.ts), and a CHECK would turn every new group into a
-- table rebuild.
--
-- spec_json is read whole with its row and never filtered, which is the
-- spin_curve_json precedent on step_catalog_options. The table pins only that it
-- is a JSON array; the members are parsed at the TS boundary.
--
-- THE STATUS IS ONE FACT IN FOUR COLUMNS, and the two CHECKs at the foot make
-- the half-states unwritable: a reason exactly when unavailable, and a changer
-- exactly when there is a time. Both NULL means nobody has changed it since the
-- machine was added.
--
-- INSTITUTION AND INFO ARE NULL OR SOMETHING. A blank string is refused, so
-- "nobody wrote it down" has one spelling.
CREATE TABLE equipment (
  id INTEGER PRIMARY KEY,
  group_key TEXT NOT NULL CHECK (length(group_key) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 120),
  institution TEXT CHECK (
    institution IS NULL OR (institution = trim(institution) AND length(institution) BETWEEN 1 AND 80)
  ),
  info TEXT CHECK (info IS NULL OR (length(trim(info)) > 0 AND length(info) <= 2000)),
  spec_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(spec_json) AND json_type(spec_json) = 'array'),

  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'unavailable')),
  status_reason TEXT CHECK (
    status_reason IS NULL OR (status_reason = trim(status_reason) AND length(status_reason) BETWEEN 1 AND 500)
  ),
  status_changed_by_user_id INTEGER REFERENCES users(id),
  status_changed_at TEXT,

  created_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  CHECK ((status = 'unavailable') = (status_reason IS NOT NULL)),
  CHECK ((status_changed_by_user_id IS NULL) = (status_changed_at IS NULL))
);

-- One machine once. Two of the same model at two institutions are two rows, and
-- so is one with no institution written down beside one that has it. Case is
-- folded on both text parts, because `Alpha-Step` and `alpha-step` at `Fab A`
-- are one machine typed twice.
CREATE UNIQUE INDEX equipment_one_machine
  ON equipment (group_key, name COLLATE NOCASE, COALESCE(institution, '') COLLATE NOCASE);

-- One photo per machine, in catalog_files' shape (0017): the bytes live under
-- the data root, the name is built by lib/beta/equipment-photos.ts, and the
-- content type is what the bytes were sniffed as. SVG is left out for 0017's
-- reason: served inline it runs script in this origin.
CREATE TABLE equipment_photos (
  id INTEGER PRIMARY KEY,
  equipment_id INTEGER NOT NULL UNIQUE REFERENCES equipment(id) ON DELETE CASCADE,
  relative_path TEXT NOT NULL CHECK (length(trim(relative_path)) > 0),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
  uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
