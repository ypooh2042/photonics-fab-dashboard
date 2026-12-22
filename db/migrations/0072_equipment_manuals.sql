-- A machine's 사용법 PDF. The owner, 2026-12-22: 그 사용법 pdf도 다운받을 수
-- 있도록 해주면 좋겠어.
--
-- One per machine, in equipment_photos' shape (0062): the bytes live under the
-- data root and lib/beta/equipment-manuals.ts builds the name. It differs in two
-- columns. There is no content type, because it is always a PDF, and the
-- uploaded name is kept, with step_files' bound (0020), because that is what the
-- download is called.
CREATE TABLE equipment_manuals (
  id INTEGER PRIMARY KEY,
  equipment_id INTEGER NOT NULL UNIQUE REFERENCES equipment(id) ON DELETE CASCADE,
  relative_path TEXT NOT NULL CHECK (length(trim(relative_path)) > 0),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  original_filename TEXT NOT NULL CHECK (length(trim(original_filename)) BETWEEN 1 AND 255),
  uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
