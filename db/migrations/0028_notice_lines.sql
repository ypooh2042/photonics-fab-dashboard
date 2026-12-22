-- Unit 87: 의뢰 시 유의사항 as rows the site admin edits, not literals in a build.
--
-- 아 그리고 그 유의사항 페이지 내용은 관리자가 수정할 수 있도록 해줘. 사이트에
-- 맞는 형식의 작성폼을 생각해 보면 좋을듯? 너무 많은 자유도를 줄 필요는 없어.
--
-- Every sentence on /beta/slots/notices is the lab's own procedure and two of
-- them changed inside a week. Each one was a key in apps/web/lib/i18n.ts, so
-- changing a sentence was a code change and a deploy. The rows below are the
-- same fifteen sentences, byte for byte off those keys, which is what lets the
-- page come off the dictionary without the page changing.
--
-- A LINE IS THE STORED UNIT, NOT A SECTION AND NOT A PAGE. What the admin edits
-- is one sentence at a time, and a section is three machines' worth of fact that
-- nobody adds a fourth of without a new step type existing first.
--
-- THE LIST KEYS ARE CLOSED AND THE CHECK IS WHAT CLOSES THEM. 너무 많은
-- 자유도를 줄 필요는 없어. There are three equipment sections because the lab
-- has three machines, and a fourth machine starts at slot-step-types.ts rather
-- than on a form. A table that could hold a fifth list is a form that can
-- produce one. The section headings stay in the dictionary for the same reason
-- and are not columns here: the admin edits the lab's procedure, not the shape
-- of the page.
--
-- NO updated_at AND NO updated_by. audit_log is already the table that answers
-- "what has been done to this row", and lib/beta/audit.ts writes the whole list
-- before and after on every save, so a second record of the same fact could
-- only ever disagree with it. The page shows no "last updated" line either; the
-- owner did not ask for one and it would be the one sentence on that page no
-- reader came for.

CREATE TABLE notice_lines (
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

  -- The two things on this page that are not a sentence, each hung off the
  -- sentence it belongs to.
  --
  -- TWO VALUES AND NOTHING TYPED. base.gds is a download and the field pitch is
  -- read from requirementSet('kanc_ebeam_v1'), which is the set the booking
  -- preflight measures a layout against. If the admin could type the pitch, the
  -- figure on the rules page and the figure the preflight enforces would be free
  -- to disagree, and a designer would get a refusal citing a number this page
  -- does not state. So the admin chooses which line the figure hangs off, and
  -- code renders it.
  --
  -- The paired half of the CHECK is the registry's `attachments` field said in
  -- SQL: the three equipment lists are plain sentences about a machine's
  -- cadence, and neither a GDS file nor an e-beam field pitch is a fact about
  -- the dicing saw.
  attachment TEXT CHECK (
    attachment IS NULL
    OR (attachment IN ('base_gds', 'field_pitch') AND list_key = 'layout_rules')
  ),

  PRIMARY KEY (list_key, position)
);

-- One base.gds button per page, and one pitch. Two download buttons on one
-- rules list is not a state the lab has, and an index is what makes it
-- unwritable rather than something the route alone refuses.
CREATE UNIQUE INDEX notice_lines_one_attachment_per_list
  ON notice_lines (list_key, attachment)
  WHERE attachment IS NOT NULL;

-- The fifteen sentences as they stand, so the page is byte-identical the moment
-- this ships. Generated off the dictionary values rather than retyped: the
-- owner's wording is the content.
--
-- The two sentences that carried a bold run were three dictionary keys each,
-- because `translate` returns a string and the dictionary holds no markup. Each
-- is one row here carrying `**`, which is the only markup the renderer
-- interprets and the only one the form offers.
INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment) VALUES
  ('ebeam', 0, '담당자가 2주에 30분씩은 의무적으로 슬롯을 열지만, 장비 이슈 등으로 변동이 발생할 수 있습니다.', 'The process manager is required to open at least 30 minutes of slots every two weeks, but equipment trouble and the like can change that.', NULL),
  ('ebeam', 1, '전류 조건은 20nA 조건이 기본이지만, 담당자 사정에 따라 전류 조건이 변경될 수 있습니다.', '20 nA is the default beam current, but the process manager may change it to suit their circumstances.', NULL),
  ('ebeam', 2, '전자빔 공정 의뢰 시에는 **반드시** 레이아웃 디자인 규약을 준수해야 합니다. 규약에 벗어난 레이아웃일 경우 담당자가 공정을 진행하지 않습니다.', 'An e-beam commission **must** comply with the layout design rules. The process manager will not run a layout that departs from them.', NULL),
  ('layout_rules', 0, '칩 크기는 22mm x 22mm 고정입니다.', 'The chip is fixed at 22 mm x 22 mm.', NULL),
  ('layout_rules', 1, '레이아웃 디자인은 base.gds 위에서 디자인해 주셔야 합니다. **base.gds의 패턴은 수정하지 마세요.** 레이아웃을 완성한 뒤 base.gds와 병합하는 것을 추천합니다.', 'Draw your layout on top of base.gds. **Do not modify the patterns in base.gds.** Merging with base.gds once your layout is finished is the recommended way.', 'base_gds'),
  ('layout_rules', 2, 'base.gds는 정렬 마커(99번 레이어)와 전자빔 필드 블록(100번 레이어)으로 구성되어 있습니다. 레이아웃 디자인 시 99번 레이어와 100번 레이어는 비워 두세요.', 'base.gds holds the alignment markers (layer 99) and the e-beam field blocks (layer 100). Leave layer 99 and layer 100 empty when you design your layout.', NULL),
  ('layout_rules', 3, '전자빔 필드 블록 영역 (-7500, -7500) ~ (7500, 7500)이 칩 디자인에 할당된 공간입니다. 모든 패턴이 이 안에 들어오도록 해야 합니다.', 'The e-beam field block area, (-7500, -7500) to (7500, 7500), is the space allotted to the chip design. Every pattern has to fall inside it.', NULL),
  ('layout_rules', 4, '전자빔 필드 블록이 1개 전자빔 필드에 대응합니다. 필드 블록 사이에는 스티칭 에러(패턴이 엇갈려 틀어지는 현상)가 발생할 수 있습니다. 중요한 패턴은 필드 경계에 걸치지 않도록 하는 것을 권장합니다.', 'One e-beam field block corresponds to one e-beam field. Stitching error, where patterns come out offset against each other, can occur between field blocks. Keeping an important pattern off a field boundary is recommended.', 'field_pitch'),
  ('layout_rules', 5, '같은 레이어는 동일한 도즈로 노광됩니다. 패턴마다 다른 도즈를 주고 싶으면 레이어를 다르게 하세요.', 'Everything on one layer is exposed at the same dose. Put patterns on different layers when you want to give them different doses.', NULL),
  ('oxide', 0, 'LP oxide와 PE oxide는 격주로 번갈아 NNFC 의뢰가 나갑니다. NNFC 장비 사정에 따라 변동이 발생할 수 있습니다.', 'LP oxide and PE oxide go out to NNFC in alternating fortnights. NNFC''s own equipment situation can change that.', NULL),
  ('oxide', 1, '클린룸 내 지정된 칩 트레이에 증착할 칩을 넣어 두면, 담당자가 공정 당일에 취합하여 NNFC에 의뢰합니다.', 'Leave the chip to be deposited in the designated chip tray in the cleanroom, and the process manager collects it on the day and sends the commission to NNFC.', NULL),
  ('oxide', 2, 'PE oxide의 경우 칩 트레이에 보관하고 네임펜으로 증착할 두께를 적어둬야 합니다.', 'For PE oxide, keep the chip in the chip tray and write the thickness to deposit in marker pen.', NULL),
  ('dicing', 0, '칩 다이싱은 2주마다 NNFC 의뢰가 나갑니다. NNFC 장비 사정에 따라 변동이 발생할 수 있습니다.', 'Chip dicing goes out to NNFC every two weeks. NNFC''s own equipment situation can change that.', NULL),
  ('dicing', 1, '클린룸 내 지정된 칩 트레이에 다이싱할 칩을 넣어 두면, 담당자가 공정 당일에 취합하여 NNFC에 의뢰합니다.', 'Leave the chip to be diced in the designated chip tray in the cleanroom, and the process manager collects it on the day and sends the commission to NNFC.', NULL),
  ('dicing', 2, 'NNFC에서 원활히 공정이 진행될 수 있도록 다이싱 마크의 위치와 다이싱 횟수에 대해 설명한 pdf 파일을 만들어 함께 첨부해야 합니다.', 'So that NNFC can run the job smoothly, you must make a PDF explaining where the dicing marks sit and how many cuts to make, and attach it as well.', NULL);
