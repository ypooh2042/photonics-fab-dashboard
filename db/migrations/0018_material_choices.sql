-- Unit 43: an answer out of a list, or a name the designer typed.
--
-- WHAT WAS WRONG. Every box on a step form offered a closed list, so a material
-- nobody had published could not be named at all. The owner's words are 모든
-- 선택 항목에 "기타(직접입력)" 옵션이 있어야 한다, and the half that decides the
-- shape is the next sentence: 저장 모양은 선택지 id와 자유 입력 문자열 둘 중
-- 하나이고, 둘 다 들어가는 상태는 만들 수 없어야 한다.
--
-- THE VALUE BECOMES A TAGGED UNION, NOT A SECOND NULLABLE FIELD. 0008 made
-- planned_materials a JSON object keyed by catalog key whose values were option
-- ids. An id beside an optional string would make "one or the other" a rule
-- every route, every form and every later edit has to remember, and SQLite
-- cannot state it: the column's CHECK guarantees an object and nothing about
-- what is in it. A tagged union makes it a property of the type instead, which
-- lib/beta/choice.ts holds and refuses at the write boundary, and this file is
-- what makes it the only shape on disk:
--
--   {"resist": 7}  ->  {"resist": {"kind": "listed", "optionId": 7}}
--
-- WHY A MIGRATION RATHER THAN A READER THAT ACCEPTS BOTH. The reader accepts
-- both anyway, because this surface holds that a row on disk is history and a
-- reader must not throw over one. The migration is for the other reader. A
-- catalog delete is allowed or refused by counting the records that name an
-- entry, and that count is SQL rather than TypeScript: json_each over the
-- column handed back the id when the id was the whole value, and would hand
-- back the JSON text of an object now. With two shapes live, that count would
-- have to match an id at the top level and under an `optionId` key, in two
-- tables, forever. With one shape it is one condition. step-catalog.ts keeps
-- the second arm as a backstop and says so; this file is what makes it
-- unreachable.
--
-- ON THE CAST. better-sqlite3 binds a JavaScript number as a REAL, so an id
-- written through json_object('resist', ?) is stored as 7.0 rather than 7.
-- Those rows are indistinguishable to every numeric comparison and not to
-- json_each's `type` column, which is what made a filter on 'integer' count
-- nothing. CAST leaves one spelling behind.
--
-- ON `member.type` RATHER THAN `json_type(member.value)`, WHICH WAS MEASURED.
-- json_each hands back a JSON string as bare SQL text, so json_type on it
-- re-parses `SU-8` as JSON and raises `malformed JSON`. Inside the WHERE EXISTS
-- below that aborted the whole file for a row carrying one, and inside the CASE
-- it silently read `"12"` as the id 12 and `true` as the id 1, because both of
-- those ARE valid JSON. The `type` column is json_each's own answer about the
-- member and parses nothing.
--
-- NOTHING IS LOST AND NOTHING IS INVENTED. Every id that was there is still
-- there under its own key, and a value that is already an object or an array is
-- carried through by json(), which is what makes the file safe to apply to a
-- database that has already had it.
--
-- A ROW CARRYING ANYTHING ELSE IS LEFT EXACTLY AS IT WAS, rather than rebuilt
-- around it. Rebuilding would have to decide what a text, a boolean or a null
-- member becomes, and there is no answer: those are not values this surface
-- ever wrote, the stored reader drops each of them, and a file that guessed
-- would be a validation pretending to be a change of spelling. So the row is
-- skipped whole and its ids stay bare. storedStepMaterialsSchema reads a bare
-- id, and step-catalog.ts keeps the arm of its count that matches one; both say
-- this is why.
UPDATE flow_steps
   SET planned_materials = (
     SELECT json_group_object(
              member.key,
              CASE
                WHEN member.type IN ('integer', 'real')
                  THEN json_object('kind', 'listed', 'optionId', CAST(member.value AS INTEGER))
                ELSE json(member.value)
              END)
       FROM json_each(flow_steps.planned_materials) AS member
   )
 WHERE EXISTS (
   SELECT 1
     FROM json_each(flow_steps.planned_materials) AS member
    WHERE member.type IN ('integer', 'real')
 )
   AND NOT EXISTS (
   SELECT 1
     FROM json_each(flow_steps.planned_materials) AS member
    WHERE member.type NOT IN ('integer', 'real', 'object', 'array')
 );

-- The same column under another name. 0011 keyed a published condition's
-- materials the same way 0008 keyed a step's, deliberately, and
-- OPTION_REFERENCE_SOURCES in lib/beta/step-catalog.ts is the list of both.
UPDATE step_presets
   SET materials = (
     SELECT json_group_object(
              member.key,
              CASE
                WHEN member.type IN ('integer', 'real')
                  THEN json_object('kind', 'listed', 'optionId', CAST(member.value AS INTEGER))
                ELSE json(member.value)
              END)
       FROM json_each(step_presets.materials) AS member
   )
 WHERE EXISTS (
   SELECT 1
     FROM json_each(step_presets.materials) AS member
    WHERE member.type IN ('integer', 'real')
 )
   AND NOT EXISTS (
   SELECT 1
     FROM json_each(step_presets.materials) AS member
    WHERE member.type NOT IN ('integer', 'real', 'object', 'array')
 );
