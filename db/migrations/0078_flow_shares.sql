-- A read-only link to one flow, which works for a month.
--
-- The owner, 2026-12-30: 내 공정 플로우 내용을 다른 사람이 쉽게 확인할 수 있도록 링크를
-- 보내서 읽기 모드로 확인할 수 있도록 하는 기능. 유효기간은 1달 짜리로 해서 공유. 이
-- 링크로 들어오면 당연히 공용 비밀번호도 입력해야하고 로그인도 해야 볼 수 있음.
--
-- THE CHIP IS THE KEY, so a flow has one link and the database is what says so.
-- Stopping a link deletes its row, and a link made after one ran out replaces it.
-- An old token is therefore nowhere, and nothing can bring its address back. When
-- a link was made and stopped is in audit_log.
--
-- CASCADE, because chips.id is not AUTOINCREMENT: SQLite hands a deleted chip's
-- number to the next one, and a link left behind would open somebody else's flow.
--
-- THE TOKEN IS STORED AS IT IS, where user_sessions keeps a hash. The designer
-- copies the address again later, and a session token opens the site by itself
-- while this opens nothing: the reader has already passed the shared password and
-- signed in to an approved account.
CREATE TABLE flow_shares (
  chip_id    INTEGER PRIMARY KEY REFERENCES chips(id) ON DELETE CASCADE,
  -- 32 random bytes in base64url.
  token      TEXT NOT NULL UNIQUE CHECK (length(token) = 43),
  created_at TEXT NOT NULL CHECK (created_at IS strftime('%Y-%m-%d %H:%M:%S', created_at)),
  expires_at TEXT NOT NULL CHECK (expires_at IS strftime('%Y-%m-%d %H:%M:%S', expires_at)),
  CHECK (expires_at > created_at)
);
