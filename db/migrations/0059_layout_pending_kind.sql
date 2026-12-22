-- Unit 291. The conversion a layout waits on says which conversion it is.
--
-- 0056 let a layout carry a conversion the queue has yet to run, and the only
-- one there was then is the tone conversion, so the stored JSON is that
-- conversion's own fields. 정렬 마크 추가 is a second kind: it too makes a new
-- layout out of a ready one, leaves the original alone, links the source's
-- bytes and waits in the queue for the analyzer to rewrite them. Everything
-- that reads `pending_conversion_json IS NOT NULL` -- the download refusal,
-- 다시 분석, the restart requeue and the swap that lands the result -- is
-- already right for it, so the column carries both and a `kind` tells the
-- queue which call to make. A second column beside this one was the
-- alternative, and it would have had to be added to each of those readers and
-- to 0056's CHECK, which is the kind of place a column gets remembered in one
-- statement and not another.
--
-- NO TABLE REBUILD. The column's CHECK is `json_valid`, which a tagged object
-- still passes, and the row-level CHECK only asks that a ready row waits on
-- nothing. So this is one UPDATE of the rows that wait on something, tagging
-- each as the tone conversion it is.
UPDATE layouts
   SET pending_conversion_json = json_set(pending_conversion_json, '$.kind', 'tone')
 WHERE pending_conversion_json IS NOT NULL
   AND json_extract(pending_conversion_json, '$.kind') IS NULL;
