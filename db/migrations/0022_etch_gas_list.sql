-- Unit 56: 식각 가스도 가변적으로 추가/삭제하게 해야지.
--
-- WHAT WAS WRONG. An etch recipe held one gas and one flow, so a CHF3/O2 or an
-- SF6/C4F8 could name half of itself. The owner's whole sentence is 식각
-- 레시피는 식각 가스별로 유량을 설정할 수 있도록 하고 식각 가스도 가변적으로
-- 추가/삭제하게 해야지, and the half that decides the shape is the first one:
-- the flow belongs to the gas rather than to the recipe, so the two become one
-- list of pairs rather than two parallel lists.
--
--   {"gas": "CF4", "flowSccm": 40}  ->  {"gases": [{"gas": "CF4", "flowSccm": 40}]}
--
-- MEASURED BEFORE WRITING THIS. No row in the live database carries either key:
-- the one etch_chemistry entry with anything in details_json holds what it
-- etches, a selectivity, a rate and a pressure. So every statement here matches
-- nothing there. That is the reason to write it carefully rather than the
-- reason to skip it, which is 0019's lesson: a conversion that only runs where
-- there is nothing to convert has never been run at all, and a working copy or
-- a verification database does carry such rows.
--
-- WITHOUT IT THE GAS WOULD GO QUIETLY. STORED.etch_chemistry no longer names
-- `gas` or `flowSccm`, and a non-strict object schema drops a key it does not
-- know rather than refusing it, so such a row would simply stop showing its
-- gas with nothing raised anywhere.
--
-- json_object('gas', json_extract(...)) NEEDS NO json() AROUND IT, and that is
-- the opposite of what 0019 needed. json_extract hands a JSON string back as
-- bare SQL text, and json_object quotes a text argument as a JSON string, so
-- the member comes out spelled once. 0019 wrapped its extract because the value
-- it was moving was an object, which json_object would otherwise have stored as
-- a quoted blob of text.
--
-- json_patch WITH A NULL MEMBER REMOVES THAT MEMBER, which is how a gas nobody
-- measured a flow for yields {"gas":"CF4"} rather than {"gas":"CF4",
-- "flowSccm":null}. z.number().optional() refuses a null, so the second shape
-- would fail the whole entry's schema and blank every other field on the row.
--
-- IDEMPOTENT. The conversion is guarded on the old key still being text and on
-- there being no `gases` yet, and it takes both old keys off as it writes, so a
-- second run matches nothing. A row that carried neither key is matched by
-- neither statement, because json_type over an absent path answers NULL.
UPDATE step_catalog_options
   SET details_json = json_set(
         json_remove(details_json, '$.gas', '$.flowSccm'),
         '$.gases',
         json_array(json_patch(
           json_object('gas', json_extract(details_json, '$.gas')),
           json_object(
             'flowSccm',
             CASE
               WHEN json_type(details_json, '$.flowSccm') IN ('integer', 'real')
                 THEN json_extract(details_json, '$.flowSccm')
             END))))
 WHERE catalog_key = 'etch_chemistry'
   AND json_type(details_json, '$.gas') = 'text'
   AND json_type(details_json, '$.gases') IS NULL;

-- The keys the conversion above did not take, taken off the row.
--
-- A flow with no gas beside it cannot become an entry, because an entry names a
-- gas; a gas that is not a string is not a gas name.
--
-- THIS CHANGES NOTHING ANY READER SEES, which is the same correction 0021's
-- equivalent pass carries. Both keys are gone from STORED.etch_chemistry, and a
-- non-strict object strips a key it does not name whatever type that key holds,
-- so a recipe carrying a stray `flowSccm` already reads as its selectivity and
-- its rate and still does. Measured, not reasoned.
--
-- So this is 0019's tidying pass: one spelling on disk rather than rows
-- carrying keys no schema names and no page shows. On the live database it
-- matches nothing, because no row there carries either key.
UPDATE step_catalog_options
   SET details_json = json_remove(details_json, '$.gas', '$.flowSccm')
 WHERE catalog_key = 'etch_chemistry'
   AND (json_type(details_json, '$.gas') IS NOT NULL
        OR json_type(details_json, '$.flowSccm') IS NOT NULL);
