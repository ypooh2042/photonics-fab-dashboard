-- Unit 269: a designer sets the order of their own layouts.
--
-- `내 레이아웃 순서 바꾸기 기능. 카드-> 꾹 눌러서 드래그 이동, 목록 -> 제목 앞쪽에
-- 잡고 움직일 수 있는 손잡이 만들기.` Until this file the shelf, the list and every
-- layout picker read `ORDER BY created_at DESC, id DESC`, so the order was the
-- upload order and nobody could change it.
--
-- A SORT MARKER ON THE ROW, which is 0052's answer for the builder's chips and
-- Jobs and for its reason: an order over rows is a position on each row. The
-- read is `ORDER BY sort_order, id DESC`, and the write sets every live row of
-- one designer at once, so a retried request lands on the same numbers.
-- lib/beta/layouts.ts's `setLayoutOrder` is that write.
--
-- NUMBERED AS THE OLD READ NUMBERED THEM, so nobody's shelf moves when this
-- file runs. Tombstones are numbered too: nothing lists them, and leaving them
-- out of the window would only make the query longer.
--
-- A NEW LAYOUT TAKES ONE LESS THAN ITS DESIGNER'S SMALLEST, which is the front.
-- That is where the old order put it and where the shelf already scrolls after
-- an upload. The insert computes it; this default is only what a writer that
-- names no position gets, and 0 is the front of a shelf nobody has reordered.
ALTER TABLE layouts ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY owner_user_id ORDER BY created_at DESC, id DESC
         ) AS position
    FROM layouts
)
UPDATE layouts
   SET sort_order = (SELECT position FROM ranked WHERE ranked.id = layouts.id);
