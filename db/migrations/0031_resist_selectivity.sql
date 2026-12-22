-- Unit E: 선택비 설정을 레지스트별로.
--
-- WHAT WAS WRONG. An etch recipe held one selectivity, and a selectivity is not
-- a property of a recipe. It is the ratio between what the chemistry takes off
-- the film and what it takes off the mask, so it names a resist as much as it
-- names a chemistry, and the same recipe masked with a different resist is a
-- different number. The owner's sentence is 선택비가 레지스트별로 다름. 선택비
-- 설정을 레지스트별로 하도록 해야함, with 모든 레지스트에 대한 정보를 적도록
-- 하진 말고, +버튼 눌러서 레지스트 추가해서 선택비 정보를 입력하게 하면 좋을
-- 듯, and the half that decides the shape is the first one: the ratio belongs to
-- the resist rather than to the recipe, so the one number becomes a list of
-- (resist, ratio) pairs rather than a column per resist the lab might own.
--
--   {"selectivity": R}  ->  {"selectivities": [{"resist": <choice>, "ratio": R}]}
--
-- WHICH RESIST THE ONE NUMBER WAS MEASURED AGAINST IS THE OWNER'S STATEMENT AND
-- NOT A READING. He stated it of the recipe his catalog already holds: 현재
-- 들어가 있는 선택비는 ZEP520A 기준. Nothing in the row says so, which is the
-- whole reason the column had to change, so this file writes down what he told
-- us and the paragraph at the bottom says plainly where that stops being true.
--
-- THE RESIST IS A Choice AND NOT A ROW ID, which is lib/beta/choice.ts's union:
-- {"kind":"listed","optionId":N} for something the lab published, or
-- {"kind":"typed","text":"..."} for a name the designer typed. So the entry
-- names the published resist row when there is exactly one live row of the
-- resist catalog whose 이름 reads ZEP520A, and names the text otherwise.
--
-- WHY THE FALLBACK IS THE TYPED ARM AND NOT A SKIPPED ROW. The two alternatives
-- are both worse and in opposite directions. Writing a listed choice with an id
-- nobody checked would hand the reader a dangling id, and resolveOptions has
-- nothing to resolve it against, so the entry would read as a ratio against
-- nothing. Leaving the row unconverted would leave the figure under a key no
-- schema names, which is the quiet loss the paragraph below describes. The typed
-- arm is exactly what choice.ts provides for a name nobody has published, and it
-- keeps both halves of the fact: the number, and what it was measured against.
-- listedLikeTyped then offers the swap on the page the moment such a row exists.
--
-- THE NAME MATCH IS TRIMMED AND CASE FOLDED ACROSS BOTH LABELS, because the
-- catalog carries two names per entry and either one can be the one somebody
-- typed, which is the comparison listedLikeTyped already makes in TypeScript.
-- SQLite's lower() folds ASCII only and JavaScript's toLowerCase() does not, so
-- the two agree here because ZEP520A is ASCII and would not agree on every name.
-- That costs nothing for the one name this file knows.
--
-- MIN(r.id) UNDER HAVING COUNT(*) = 1 RATHER THAN A BARE SCALAR SUBQUERY. A
-- scalar subquery over two matching rows answers with whichever row SQLite
-- reaches first, so it would silently attribute the figure to an arbitrary one
-- of them. The aggregate form answers NULL for both zero matches and more than
-- one, and COALESCE sends both to the typed arm, which is the honest answer in
-- each case: no row to name, or no way to tell which row was meant. 0005's two
-- partial unique indexes make two live rows reading ZEP520A hard to create and
-- not impossible, since one can match on label and the other on label_en.
--
-- json() AROUND THE COALESCE, which is 0019's trap and not 0022's. The value
-- being placed is an object, and json_object quotes a plain text argument as a
-- JSON string, so without it the member would come out as an escaped blob of
-- text instead of a choice. json_object's own result does carry SQLite's JSON
-- subtype, and in the builds measured here that subtype survives COALESCE, so
-- the wrapper is not what makes it work today. It is what makes it a documented
-- guarantee rather than an observation about one version.
--
-- THE SUBQUERY READS THE TABLE THIS STATEMENT WRITES, and that is safe for two
-- reasons worth stating rather than trusting. It is uncorrelated, so it is one
-- lookup for the statement rather than one per row, and it selects rows of the
-- resist catalog while the UPDATE writes rows of the etch catalog, so no row is
-- read and written by the same statement. Every column in it is qualified with
-- r., because an unqualified name in a subquery that could bind to either scope
-- is how a filter silently starts reading the row being updated.
--
-- NO OVERFLOW GUARD, and 0021 having one is not a contradiction. 0021 divided,
-- so a finite value could become an unreadable one. This copies the number
-- verbatim into its new home, so whatever a reader made of it before it makes of
-- it now. A guard here would turn a figure the page may already decline to show
-- into a figure that is gone.
--
-- MEASURED BEFORE WRITING THIS. On the live database the one etch recipe
-- carrying anything in details_json holds a number under the old key and no list
-- under the new one, and exactly one live resist row's name reads ZEP520A. So
-- the first statement converts that row and takes the listed arm there, and the
-- second matches nothing after it.
--
-- WITHOUT IT THE FIGURE WOULD GO QUIETLY, which is 0021's lesson. STORED
-- .etch_chemistry no longer names `selectivity`, and a non-strict object schema
-- drops a key it does not know rather than refusing it, so the row would simply
-- stop showing its selectivity with nothing raised anywhere.
--
-- IT WILL NOT OVERWRITE A LIST THAT IS ALREADY THERE. A row can carry both
-- spellings on a working copy where the new build ran before this file, or where
-- addCatalogOption's revival path merged a retired entry with json_patch rather
-- than replacing it. In that row the list is the truth and the scalar is the
-- stale half, so the guard on the new key being absent is what keeps the manager
-- from having their own entry overwritten with the figure it replaced. 0019,
-- 0021 and 0022 guard their moves the same way.
--
-- IDEMPOTENT. The first statement is guarded on the old key still being a number
-- and on there being no list yet, and it takes the old key off as it writes, so
-- a second run matches nothing and no row is wrapped twice. The second is
-- guarded on the old key still being present at all, which a row the first
-- statement converted no longer is. A row that carried neither key is matched by
-- neither, because json_type over an absent path answers NULL, and NULL is
-- neither IN a list nor IS NOT NULL.
--
-- APPLY THIS AND RESTART THE SERVER TOGETHER, with nobody on the catalog page in
-- between, for the reason 0021 states at length. Either way round there is a
-- window in which the running build names one spelling and the row holds the
-- other, and in that window the figure renders empty, which is only cosmetic.
-- What is not cosmetic is the pen: a save replaces details_json wholesale,
-- deliberately, so one edit made inside that window writes the blank box back
-- and the selectivity is gone. Nothing below can close that; it is the deploy's
-- to close.
--
-- WHAT IT CANNOT TELL APART, SAID PLAINLY. This file cannot tell a scalar that
-- really was measured against ZEP520A from one measured against some other
-- resist and typed into the same box, because the row records only the number.
-- The owner has stated ZEP520A for the one recipe his database holds, so there
-- the attribution is his; on any other row carrying a scalar, here or on a
-- working copy or an import, it is this file's attribution rather than anybody's
-- reading, and a wrong one is indistinguishable from a right one afterwards.
-- Three more it cannot tell apart, and each is a case where it writes the same
-- thing for two different facts. A published resist row whose name happens to
-- read ZEP520A from the row the lab means by that name: the match is on a label,
-- and a label is not an identity. A recipe whose scalar the manager left at a
-- value they never measured from one they did: an unmeasured default and a
-- measurement look identical as a number. And two live rows reading ZEP520A
-- where one is a duplicate to be merged from two deliberately separate entries:
-- it declines to choose in both cases, which is right for the second and only
-- harmless for the first.
UPDATE step_catalog_options
   SET details_json = json_set(
         json_remove(details_json, '$.selectivity'),
         '$.selectivities',
         json_array(json_object(
           'resist',
           json(COALESCE(
             (SELECT json_object('kind', 'listed', 'optionId', MIN(r.id))
                FROM step_catalog_options AS r
               WHERE r.catalog_key = 'resist'
                 AND r.retired_at IS NULL
                 AND (lower(trim(r.label)) = 'zep520a' OR lower(trim(r.label_en)) = 'zep520a')
              HAVING COUNT(*) = 1),
             json_object('kind', 'typed', 'text', 'ZEP520A'))),
           'ratio',
           json_extract(details_json, '$.selectivity'))))
 WHERE catalog_key = 'etch_chemistry'
   AND json_type(details_json, '$.selectivity') IN ('integer', 'real')
   AND json_type(details_json, '$.selectivities') IS NULL;

-- The key the statement above did not take, taken off the row.
--
-- Two kinds of row reach this. One carries a scalar that is not a number, which
-- nothing could read as a ratio and which the statement above declined on that
-- ground. The other carries a list already and a scalar beside it, where the
-- scalar is the stale half the guard above refused to let win; taking it off is
-- what leaves that row with one answer instead of two.
--
-- IT CANNOT FIRE ON A ROW THE STATEMENT ABOVE CONVERTED, and the guard that
-- stops it is in that statement rather than in this one: json_remove takes the
-- old key off as part of the same write, so a converted row no longer has a
-- `$.selectivity` for IS NOT NULL to find.
--
-- THIS CHANGES NOTHING ANY READER SEES, which is the same correction 0021 and
-- 0022 both carry. The key is gone from STORED.etch_chemistry, and a non-strict
-- object strips a key it does not name whatever type that key holds, so a recipe
-- carrying a stray `selectivity` already reads as its rate and its gases and
-- still does.
--
-- So this is 0019's tidying pass: one spelling on disk rather than rows carrying
-- a key no schema names and no page shows. On the live database it matches
-- nothing, because the one row that carried the key is taken above.
UPDATE step_catalog_options
   SET details_json = json_remove(details_json, '$.selectivity')
 WHERE catalog_key = 'etch_chemistry'
   AND json_type(details_json, '$.selectivity') IS NOT NULL;
