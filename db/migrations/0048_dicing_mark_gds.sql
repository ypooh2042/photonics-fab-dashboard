-- The dicing mark, as a fifth thing a notice line can hang off.
--
-- The owner put mark.gds beside their dicing material and said where it has to be
-- reachable from: `생각해보니 mark.gds는 레이아웃 디자인 규약에도 넣어서 다운로드
-- 받을 수 있게 하는 게 좋겠다. 칩 다이싱이 필요한 경우에는 이 칩 다이싱 마크를
-- 사용하라고.` So a designer working down the layout rules reads that a chip
-- which has to be cut needs the mark drawn in, and takes the file from the line
-- that says so.
--
-- ON layout_rules AND NOT UNDER THE DICING HEADING, which is the one choice here
-- that is not mechanical, and the owner made it. The mark has to be IN THE
-- LAYOUT, on a layer that gets exposed, so by the time the dicing notices are
-- read the chip is fabricated and the mark is either in the pattern or it is
-- not. 0038 put the request forms under the dicing heading by the mirror of that
-- argument: a form is filled in when the commission goes out.
--
-- WHAT THIS FILE IS FOR, AND IT IS NOT THE BYTES. The file is served by the
-- route over apps/web/lib/beta/design-rule-documents.ts and nothing about it is
-- a row. What is a row is WHICH SENTENCE the download hangs off, and 0038's
-- CHECK closed the column at four values, each paired to one list. So this file
-- widens it by one pair and writes the sentence, for the reason 0038 wrote its
-- own two: a document no sentence carries is one no designer can reach FROM THE
-- PAGE, which is the only way in they have.
--
-- A TABLE REBUILD BECAUSE SQLITE CAN NEITHER DROP NOR WIDEN A CHECK. 0038's
-- shape, which is 0013's and 0026's: build the table the column wants, copy,
-- drop, rename. Safe for the reason 0038 argued at length, because nothing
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
  -- FIVE VALUES AND NOTHING TYPED. Four are documents, served out of
  -- design-rule-documents.ts, and the fifth is the e-beam field pitch, read
  -- from requirementSet('kanc_ebeam_v1'), which is the set the booking
  -- preflight measures a layout against. If the admin could type the pitch, the
  -- figure on the rules page and the figure the preflight enforces would be free
  -- to disagree, and a designer would get a refusal citing a number this page
  -- does not state. So the admin chooses which line each thing hangs off, and
  -- code renders it.
  --
  -- ONE PAIR PER VALUE, which is the registry's `listKey` field said in SQL.
  -- base.gds, the dicing mark and the field pitch are facts about an e-beam
  -- layout, the dicing request forms are facts about the dicing saw, and no
  -- attachment is a fact about the oxide furnace at all.
  attachment TEXT CHECK (
    attachment IS NULL
    OR (attachment = 'base_gds' AND list_key = 'layout_rules')
    OR (attachment = 'field_pitch' AND list_key = 'layout_rules')
    OR (attachment = 'mark_gds' AND list_key = 'layout_rules')
    OR (attachment = 'dicing_request_example_pptx' AND list_key = 'dicing')
    OR (attachment = 'dicing_request_example_pdf' AND list_key = 'dicing')
  ),

  PRIMARY KEY (list_key, position)
);

-- Every sentence as the admin last left it, this file's own one excepted. The
-- copy is unconditional: no stored value changes meaning here, because every
-- value 0038 allowed is still allowed on the list it allowed it on.
INSERT INTO notice_lines_new (list_key, position, body_ko, body_en, attachment)
  SELECT list_key, position, body_ko, body_en, attachment FROM notice_lines;

DROP TABLE notice_lines;

ALTER TABLE notice_lines_new RENAME TO notice_lines;

-- One base.gds button per page, one mark, one pitch. Two download buttons on
-- one rules list is not a state the lab has, and an index is what makes it
-- unwritable rather than something the route alone refuses.
CREATE UNIQUE INDEX notice_lines_one_attachment_per_list
  ON notice_lines (list_key, attachment)
  WHERE attachment IS NOT NULL;

-- THE SENTENCE THAT CARRIES THE MARK, so the rules hand it out the moment this
-- ships rather than waiting for somebody to open the editor.
--
-- The owner wrote this one, both the instruction and the reason a cut line
-- needs two of them, so it is their wording in Korean and a translation of it in
-- English. 유의사항 is editable by the process manager through the page itself,
-- so rewording it is a form and not a deploy.
--
-- Appended at the end of the list the admin left rather than at a literal 6.
-- The write path is a whole-list replace, so the stored positions are 0..n-1 by
-- construction and COUNT(*) is the next one. 0038 recorded that layout_rules
-- position 5 is no longer the sentence 0028 seeded, so this is a list somebody
-- has been editing and its length is not a constant.
INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
  SELECT 'layout_rules',
         (SELECT COUNT(*) FROM notice_lines WHERE list_key = 'layout_rules'),
         '칩 단위로 잘라야 하는 레이아웃은 아래 다이싱 마크를 노광할 레이어에 함께 그려 주세요. 자를 선마다 양 끝에 하나씩 필요합니다.',
         'A layout that has to be cut into chips needs the dicing mark below drawn into the layer you expose. Every line you want cut needs one mark at each of its ends.',
         'mark_gds';
