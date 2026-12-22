-- Unit 125: the dicing request example, as two more things a notice line can
-- hang off.
--
-- The owner wrote the dicing notices himself and the third of them says a
-- designer must make a PDF explaining where the dicing marks sit and how many
-- cuts to make. He has now put his own example of that document in the sources
-- folder, as an editable pptx and as a PDF of the same pages, and wants the
-- notices page to hand both out the way it hands out base.gds. Neither file is
-- in this repository: it is public and both are his real process documents, so
-- they are placed on the live box by hand and deploy/README.md says where.
--
-- WHAT THIS FILE IS FOR, AND IT IS NOT THE PAGE. The two documents are served
-- by a route over a table in apps/web/lib/beta/design-rule-documents.ts and
-- nothing about them is a row. What is a row is WHICH SENTENCE each one hangs
-- off, which is the admin's to choose, and 0028's CHECK allowed exactly two
-- attachment values on exactly one list. So this file widens that column, and
-- it is the whole reason the schema moves for a unit that is otherwise a page
-- and a route.
--
-- AN ATTACHMENT NAMES ITS OWN LIST NOW, instead of every attachment naming the
-- same one. 0028 wrote `attachment IN (...) AND list_key = 'layout_rules'`,
-- which was true while both of them were facts about an e-beam layout. A
-- dicing request form is a fact about the dicing saw and belongs under the
-- dicing heading, beside the sentence that demands it, so the paired half of
-- the CHECK becomes one pair per value. NOTICE_ATTACHMENT_RULES in
-- notice-lists.ts carries the same pairs as its `listKey` field and
-- schema-notice-lines.test.ts checks the two statements against each other.
--
-- A TABLE REBUILD BECAUSE SQLITE CAN NEITHER DROP NOR WIDEN A CHECK. The shape
-- is 0013's and 0026's: build the table the column wants, copy, drop, rename.
-- Safe here in a way 0026 had to argue for at length, because nothing
-- references notice_lines and notice_lines references nothing, so the DROP
-- cannot cascade into anything and cannot leave an orphan behind.

CREATE TABLE notice_lines_new (
  -- Unchanged, comment and all, because a rebuild that paraphrases what it
  -- copied is a rebuild that can disagree with the file that wrote it.
  --
  -- Which of the four lists this sentence is in. The mirror of
  -- NOTICE_LIST_KEYS in apps/web/lib/beta/notice-lists.ts, checked against it
  -- by schema-notice-lines.test.ts so the two statements cannot drift.
  list_key TEXT NOT NULL CHECK (list_key IN ('ebeam', 'layout_rules', 'oxide', 'dicing')),

  -- Where it sits in its list, counted from zero.
  --
  -- THE WRITE PATH IS A WHOLE-LIST REPLACE, SO THIS IS THE ARRAY INDEX. That is
  -- what makes reordering need no endpoint and makes a gap or a duplicate
  -- position unrepresentable rather than merely unlikely: the rows for a list
  -- are deleted and reinserted in order inside one transaction, so the stored
  -- positions are 0..n-1 by construction.
  --
  -- The upper bound mirrors MAX_NOTICE_LINES. Positions being contiguous is
  -- what makes a bound on the position the same statement as a bound on the
  -- count, and this is the backstop for a caller that never reached the schema.
  position INTEGER NOT NULL CHECK (position >= 0 AND position < 20),

  -- BOTH LANGUAGES, BOTH NON-EMPTY. The surface is bilingual and the reader's
  -- language is a cookie, so a sentence saved in one language is a page that is
  -- blank for half the lab. The length bound mirrors MAX_NOTICE_BODY.
  body_ko TEXT NOT NULL CHECK (length(trim(body_ko)) > 0 AND length(body_ko) <= 600),
  body_en TEXT NOT NULL CHECK (length(trim(body_en)) > 0 AND length(body_en) <= 600),

  -- The things on this page that are not a sentence, each hung off the sentence
  -- it belongs to.
  --
  -- FOUR VALUES AND NOTHING TYPED. Three are documents, served out of
  -- design-rule-documents.ts, and the fourth is the e-beam field pitch, read
  -- from requirementSet('kanc_ebeam_v1'), which is the set the booking
  -- preflight measures a layout against. If the admin could type the pitch, the
  -- figure on the rules page and the figure the preflight enforces would be free
  -- to disagree, and a designer would get a refusal citing a number this page
  -- does not state. So the admin chooses which line each thing hangs off, and
  -- code renders it.
  --
  -- ONE PAIR PER VALUE, which is the registry's `listKey` field said in SQL.
  -- base.gds and the field pitch are facts about an e-beam layout, the dicing
  -- request forms are facts about the dicing saw, and no attachment is a fact
  -- about the oxide furnace at all.
  attachment TEXT CHECK (
    attachment IS NULL
    OR (attachment = 'base_gds' AND list_key = 'layout_rules')
    OR (attachment = 'field_pitch' AND list_key = 'layout_rules')
    OR (attachment = 'dicing_request_example_pptx' AND list_key = 'dicing')
    OR (attachment = 'dicing_request_example_pdf' AND list_key = 'dicing')
  ),

  PRIMARY KEY (list_key, position)
);

-- Every sentence as the admin last left it, this file's own two excepted. The
-- copy is unconditional: no stored value changes meaning here, because the two
-- values 0028 allowed are still allowed on the list it allowed them on.
INSERT INTO notice_lines_new (list_key, position, body_ko, body_en, attachment)
  SELECT list_key, position, body_ko, body_en, attachment FROM notice_lines;

DROP TABLE notice_lines;

ALTER TABLE notice_lines_new RENAME TO notice_lines;

-- One base.gds button per page, and one pitch. Two download buttons on one
-- rules list is not a state the lab has, and an index is what makes it
-- unwritable rather than something the route alone refuses.
CREATE UNIQUE INDEX notice_lines_one_attachment_per_list
  ON notice_lines (list_key, attachment)
  WHERE attachment IS NOT NULL;

-- THE TWO SENTENCES THAT CARRY THE NEW DOCUMENTS, so the page hands them out
-- the moment this ships rather than waiting for somebody to open the editor.
--
-- Mine and not the owner's, which is the one thing in this file he can disagree
-- with. He gave the files and not the wording, and a document on the box that
-- no sentence hangs off is one no designer can reach FROM THE PAGE, which is
-- the only way in they have; the route serves all three whatever these rows
-- say. So the choice was between a sentence of mine and a feature that does
-- nothing until he types.
-- They are the shortest sentences that say which file is which, they sit under
-- the one he wrote about the PDF of the cut plan, and 유의사항 is editable by
-- the process manager through the page itself, so rewording either one is a
-- form and not a deploy.
--
-- Two lines rather than one carrying both, because a line holds one attachment
-- and the partial unique index above holds that to one of each per list.
--
-- Appended at the end of the list the admin left rather than at a literal 3 and
-- 4. Read against the live database read-only before writing this: the dicing
-- list holds three rows and layout_rules position 5 is no longer the sentence
-- 0028 seeded, so this is a table somebody has been editing and the next
-- position is not a constant. COUNT(*) is the position because the write path
-- is a whole-list replace, so the stored positions are 0..n-1 by construction.
INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
  SELECT 'dicing',
         (SELECT COUNT(*) FROM notice_lines WHERE list_key = 'dicing'),
         '다이싱 의뢰서는 아래 예시를 참고해 작성하세요. 편집할 수 있는 pptx 양식입니다.',
         'Write the dicing request from the example below. This is the pptx form you can edit.',
         'dicing_request_example_pptx';

INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
  SELECT 'dicing',
         (SELECT COUNT(*) FROM notice_lines WHERE list_key = 'dicing'),
         '같은 예시의 pdf 본입니다. 내용만 확인할 때 쓰세요.',
         'The same example as a PDF. Use this one when you only want to read it.',
         'dicing_request_example_pdf';
