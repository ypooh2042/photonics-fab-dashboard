-- Whether a measured etch is in the fitted etch rate, where a person has said.
-- The owner, 2026-12-22: 그걸 따로 규칙을 정해서 하진 말고, fitting 그래프에서
-- 넣을지 뺄 지를 정하게 하는게 나을것같아.
--
-- One row per etch step somebody has decided on, and no row where nobody has,
-- which leaves lib/beta/etch-fit.ts' own judgement standing. A table and not a
-- column of flow_steps, because the choice belongs to whoever keeps the machine
-- and not to the flow's designer, and a flow command never carries it.
CREATE TABLE etch_fit_choices (
  step_id INTEGER PRIMARY KEY REFERENCES flow_steps(id) ON DELETE CASCADE,
  included INTEGER NOT NULL CHECK (included IN (0, 1)),
  chosen_by_user_id INTEGER NOT NULL REFERENCES users(id),
  chosen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
