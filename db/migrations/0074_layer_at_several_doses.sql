-- The layout rule that said one layer runs at one dose, taken off its line.
--
-- The owner, 2026-12-22: 똑같은 레이어 여러 번 다른 도즈로 노광할 수 있도록 해줄 수
-- 있어? 그니까 여러 레이어 중복으로 노광 스텝에 둘 수 있도록. A step may now name one
-- layer at several doses, so 같은 레이어는 동일한 도즈로 노광됩니다 is false.
--
-- GUARDED ON 0037'S OWN TEXT AND NOT ON ITS POSITION. The site admin edits and
-- reorders these rows, so the line has moved on some databases, and one they
-- have rewritten is theirs.
UPDATE notice_lines
   SET body_ko = '하나의 노광 스텝에 도즈를 여러 개 지정할 수 있고, 도즈마다 노광할 레이어를 고릅니다. 같은 레이어를 여러 도즈에 넣으면 도즈마다 한 번씩 노광합니다.',
       body_en = 'One exposure step can name several doses, and each dose names the layers it writes. A layer named by several doses is written once at each of them.'
 WHERE list_key = 'layout_rules'
   AND body_ko = '하나의 노광 스텝에 도즈를 여러 개 지정할 수 있고, 도즈마다 노광할 레이어를 고릅니다. 같은 레이어는 동일한 도즈로 노광됩니다.';
