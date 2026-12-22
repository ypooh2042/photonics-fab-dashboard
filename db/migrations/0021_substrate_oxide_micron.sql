-- Unit 53: 하부 SiO2 두께 단위는 um로.
--
-- WHAT WAS WRONG. A buried oxide is quoted in microns by everybody who grows
-- one, and the box asked for nanometres, so the manager typed 10000 to mean
-- 10 µm. The box is now 하부 SiO2 두께 (µm), and this file is what stops the
-- rows already written from meaning something else under the new label.
--
-- WHY A MIGRATION AT ALL, WHEN THE STORED READER DROPS A KEY IT DOES NOT KNOW.
-- Because the reader dropping it is the failure, not the safety net. STORED in
-- lib/beta/catalog-details.ts is deliberately non-strict, so after the rename a
-- row still carrying `lowerOxideThicknessNm` throws nothing: the value is
-- discarded, the box renders empty, and the manager finds out the next time
-- they open that entry. Nothing fails loudly. A unit change is also the one
-- kind of edit that cannot be done by renaming alone, which is 0019's lesson:
-- leaving the value and moving the label would have put `10000 µm` on screen
-- for a 10 µm oxide, a thousand times the substrate it sits on.
--
-- MEASURED BEFORE WRITING THIS. The live database holds 15 step_catalog_options
-- rows, four of which carry anything in details_json, and two of those are
-- substrates carrying a numeric `lowerOxideThicknessNm`. So the first statement
-- converts exactly two rows there and the second matches nothing after it.
--
-- `json_type(X, P)` AND NOT `json_type(json_each.value)`, which is the distinction
-- 0018 was written twice over. The two-argument form asks this document about a
-- path and parses nothing, so a member holding `"12"` or `true` is reported as
-- 'text' and 'true' rather than re-read as JSON. 0019 guards every conversion
-- this way and so does this one.
--
-- THE DIVISION IS BY 1000.0 AND NOT BY 1000, for the reason 0019 divides a
-- cleaning time by 60.0: integer division would read a 500 nm oxide as 0 µm.
--
-- IDEMPOTENT. The first statement is guarded on the old key still being a
-- number, and it removes that key as it writes the new one, so a second run
-- matches nothing and no value is divided twice. The second is guarded on the
-- old key still being present at all. A row that never carried the key is
-- matched by neither: json_type over an absent path answers NULL, and NULL is
-- neither IN a list nor IS NOT NULL.
--
-- APPLY THIS AND RESTART THE SERVER TOGETHER, with nobody on the catalog page
-- in between, and the order does not matter as long as the gap is closed.
-- Either way round there is a window in which the running build names one
-- spelling and the row holds the other, and in that window the box renders
-- empty, which is only cosmetic. What is not cosmetic is the pen: a save
-- replaces details_json wholesale, deliberately, so one edit made inside that
-- window writes the blank box back and the oxide is gone. Nothing in the file
-- below can close that; it is the deploy's to close.
--
-- IT WILL NOT OVERWRITE A MICRON VALUE THAT IS ALREADY THERE. A row can carry
-- both spellings, because addCatalogOption's revival path merges with
-- json_patch rather than replacing, so re-registering a retired substrate under
-- its old name leaves the stale nanometre key beside the micron one somebody
-- has since typed. Without the guard the stale half would win and the typed
-- half would be overwritten with it. 0019 and 0022 guard their moves the same
-- way, on the new key being absent.
--
-- AND IT WILL NOT WRITE A VALUE THE READER REFUSES, which is 0019's other
-- lesson. A REAL that has overflowed to infinity passes the type guard, divides
-- to infinity, and json_set stores it as 9e999: the column's json_valid CHECK
-- takes it, JSON.parse reads it back as Infinity, and z.number() refuses a
-- non-finite number, so readStoredDetails answers {} and the whole entry blanks
-- on the page. Measured. The app could never write such a value, since the
-- bound before this file was 1_000_000, but a hand edit or an import could.
-- Declined here, the row falls to the second statement and reads exactly as it
-- read before.
UPDATE step_catalog_options
   SET details_json = json_set(
         json_remove(details_json, '$.lowerOxideThicknessNm'),
         '$.lowerOxideThicknessUm',
         json_extract(details_json, '$.lowerOxideThicknessNm') / 1000.0)
 WHERE catalog_key = 'substrate'
   AND json_type(details_json, '$.lowerOxideThicknessNm') IN ('integer', 'real')
   AND json_type(details_json, '$.lowerOxideThicknessUm') IS NULL
   AND abs(json_extract(details_json, '$.lowerOxideThicknessNm')) < 1e300;

-- The key the statement above did not take, taken off the row.
--
-- THIS CHANGES NOTHING ANY READER SEES, and an earlier draft of this comment
-- claimed otherwise. It said an unreadable oxide failed STORED.substrate as a
-- whole and blanked the entry, so that removing the key gave the rest of the
-- stack back. That is false and was measured: after the rename
-- `lowerOxideThicknessNm` is a key the schema does not name at all, and a
-- non-strict object strips an unknown key whatever type it holds. A row
-- carrying `"이천"` there already read as its other four fields and still does.
--
-- So this is 0019's tidying pass and nothing more: it leaves one spelling on
-- disk rather than rows carrying a key no schema names and no page shows. It
-- is kept rather than deleted on that precedent, and because the two rows this
-- file exists for are taken by the statement above, so on the live database it
-- matches nothing at all.
--
-- WHAT IT TAKES IS A VALUE NOTHING COULD READ AS A THICKNESS. A string, a
-- boolean, an object. The app has never written one, because WRITE.substrate
-- has always been z.number() there, so such a row can only come from a hand
-- edit or an import. 0019 declined to drop a planned_materials metal in the
-- same position, and that is the harder case rather than a contradiction: a
-- metal was a value its own sibling statement had declined to move and that a
-- reader still resolved. Nothing resolves this one.
UPDATE step_catalog_options
   SET details_json = json_remove(details_json, '$.lowerOxideThicknessNm')
 WHERE catalog_key = 'substrate'
   AND json_type(details_json, '$.lowerOxideThicknessNm') IS NOT NULL;
