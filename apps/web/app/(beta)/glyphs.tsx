/**
 * Every glyph this surface draws, and the one place each shape is defined.
 *
 * Inline, because the site loads no icon font and no external asset.
 *
 * Twelve actions and two states. The sun and the moon, and the cards and the
 * list, are each the two faces of one control rather than four more gestures,
 * which is why those four are the only ones here that are never the subject of a
 * sentence like the ones below: 다크/라이트 모드 전환 버튼 (달모양이랑 해 모양
 * 아이콘으로 간단하게 보이게). design-system.css says which face of the theme
 * control is on screen and when; the view control renders one face at a time,
 * because its page knows which shape it is in and the theme's does not.
 *
 * Six of the twelve are the chrome the owner ordered down to six gestures:
 * 비슷하게, 저장은 작은 플로피디스크 버튼으로, 내려받기는 다운로드 아이콘 버튼으로,
 * 취소는 x 버튼으로 ... 파일 선택/올리기 이런것도 그냥 +버튼으로 퉁치고 공정편집
 * 이런것도 펜모양으로 가고, 조건추가나 이런것도 +버튼으로.
 * Two of the other six are the shelf's, which came later: "<", ">" 버튼으로
 * 레이아웃 카드들 왔다갔다 할 수 있음. The tenth is the ⁝ that holds a layout's
 * tools, and its own docblock says what it replaced.
 * The eleventh is the two sheets that copy a flow from the listing:
 * 내 플로우 목록에 duplicate 모양 아이콘을 추가해서.
 * The twelfth is the eye, which shows what is there without changing it: a
 * password box's typing, and a flow read from the listing, 수정 아이콘 오른쪽에
 * 눈동자 모양 아이콘 만들어서.
 *
 * HERE RATHER THAN IN THE BUTTON THAT WEARS IT, because three of them are
 * worn by something that is not a button and could not import one. The pen on a
 * chip's row is a <Link>, since what it does is open another page. Both arrows
 * are links for the same reason. The plus on a file box is the <label> standing
 * in front of a clipped <input type=file>. With each path private to its own
 * button component those three would each hold a second copy of the drawing, and
 * the owner changing the pen would change one pen out of two.
 */

/**
 * 14px in attributes rather than CSS, for every one of them. `.icon-btn` is a
 * 20px cell that centres an auto-sized child and nothing in the stylesheet sizes
 * an svg inside it, so with only a viewBox the box would come from the replaced
 * element's own default rather than from the button.
 *
 * `aria-hidden` on all of them, because a glyph is never the name. The name is
 * the `aria-label` of the control around it, spelled `<subject> · <action>`. A
 * page holds one of these per row, and without the subject every row answers to
 * "저장".
 */
function Glyph({
  strokeWidth,
  children,
}: {
  readonly strokeWidth: number;
  readonly children: React.ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function PlusIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M12 5.5v13" />
      <path d="M5.5 12h13" />
    </Glyph>
  );
}

/**
 * The alignment markers, which are a cross on the mask and a crosshair here.
 *
 * NOT `PlusIcon`, AND THE DIFFERENCE IS THE RING. A plus is what every 추가 on
 * this surface wears, and a marker control that wore one would read as a press
 * that adds a row. The ring with four arms breaking out of it is the picture an
 * alignment target has on every fab drawing there is, and nothing else in this
 * set uses a circle.
 *
 * 1.6, which is the pen's weight rather than the plus's: this glyph is five
 * shapes inside 14px and 1.8 closes the gaps between the ring and the arms,
 * which are the whole of what it is.
 */
export function TargetIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <circle cx="12" cy="12" r="4.6" />
      <path d="M12 3.5v4" />
      <path d="M12 16.5v4" />
      <path d="M3.5 12h4" />
      <path d="M16.5 12h4" />
    </Glyph>
  );
}

export function PenIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <path d="M4.2 19.8l4.3-1.1L19.3 7.9a2.1 2.1 0 0 0-3-3L5.3 15.5l-1.1 4.3Z" />
      <path d="M14.9 6.3l2.8 2.8" />
    </Glyph>
  );
}

export function TrashIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5.4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" />
      <path d="M6.6 7l.8 12.1a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.4 7" />
    </Glyph>
  );
}

/**
 * A 3.5-inch diskette: the cut corner, the shutter and the label.
 *
 * All three, because the cut corner alone is a rounded square and the outline
 * of a diskette is not what anybody recognises. The clear band between the
 * shutter's 8.5 and the label's 14.5 is what keeps the three shapes apart at
 * 14px, which is why this one is drawn at 1.6 rather than the plus's 1.8.
 */
export function FloppyIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <path d="M6 4.5h9.3L19.5 8.7V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5Z" />
      <path d="M9 4.5v4h5.2v-4" />
      <path d="M8 19.5v-5h8v5" />
    </Glyph>
  );
}

export function DownloadIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M12 4.5v10" />
      <path d="M7.9 10.6 12 14.7l4.1-4.1" />
      <path d="M5 19h14" />
    </Glyph>
  );
}

/**
 * The ⁝ that holds a layout's tools: 노광 시간 계산, 레지스트 타입 변환 and
 * 정렬 마크 추가. It replaced two glyphs of their own, a calculator and two
 * arrows, because the record had too many buttons and a third tool would have
 * made it worse.
 *
 * FILLED DOTS AND NOT ROUND CAPS. A zero-length path at this weight is a cap
 * 1.05px across at 14px, which is the smudge the calculator's keys were drawn as
 * rules to avoid. Radius 1.9 fills the trash's and the floppy's 4.5 to 19.5 box
 * top to bottom, so the cell reads at the weight of its neighbours.
 */
export function MoreIcon() {
  return (
    <Glyph strokeWidth={0}>
      <circle cx="12" cy="6.4" r="1.9" fill="currentColor" />
      <circle cx="12" cy="12" r="1.9" fill="currentColor" />
      <circle cx="12" cy="17.6" r="1.9" fill="currentColor" />
    </Glyph>
  );
}

/**
 * The cross that drops an edit in progress. 응 그래 x는 빨간 바탕도 넣지 마.
 *
 * CORNER TO CORNER, which overrules the arithmetic this used to carry.
 * x표시가 너무 작다. 사각형 대각선을 거의 꽉 채워서 명백하게 x표시처럼 보이게 해줘.
 * The arms were held to 10.4 units so that their diagonal read the same length
 * as the plus's 13-unit bar, which is true of the ink and false of the shape:
 * a cross that does not reach the corners reads as a small mark in a large box
 * rather than as a cross. 4.5 to 19.5 is the box the trash and the floppy
 * already use, so this now fills the same square they do.
 */
export function CrossIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M4.5 4.5 19.5 19.5" />
      <path d="M19.5 4.5 4.5 19.5" />
    </Glyph>
  );
}

/**
 * The two faces of the theme control, which is one button and not two.
 *
 * The glyph names where a press goes rather than where the reader is: on a
 * light page it is the moon, because the only thing to do from there is get
 * dark. The words beside it carry the state, so the pair reads
 * 밝은 화면 · 어둡게 and the picture and the sentence are not two answers.
 *
 * 1.6 for both, which is the floppy's weight and not the plus's: the sun is
 * nine separate shapes inside 14px and the crescent's tips meet at an acute
 * angle, so 1.8 fills in the gaps that are the whole of what either one is.
 */
export function SunIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 3.2v2" />
      <path d="M12 18.8v2" />
      <path d="M3.2 12h2" />
      <path d="M18.8 12h2" />
      <path d="M5.8 5.8 7.2 7.2" />
      <path d="M16.8 16.8 18.2 18.2" />
      <path d="M16.8 7.2 18.2 5.8" />
      <path d="M7.2 16.8 5.8 18.2" />
    </Glyph>
  );
}

/**
 * A crescent of two arcs, the rim at 8.6 and the bite at 6.7, which is the
 * ratio that keeps the shape a moon. With the bite's radius under half the
 * chord between the tips, SVG scales it back up to a semicircle and the glyph
 * reads as a thumbnail.
 */
export function MoonIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <path d="M20.6 12.8A8.6 8.6 0 1 1 11.3 3.4 6.7 6.7 0 0 0 20.6 12.8Z" />
    </Glyph>
  );
}

/**
 * The two ends of the shelf. 레이아웃 카드들 왔다갔다 할 수 있음.
 *
 * Buttons rather than the links both arrows in the file header are, which is the
 * one place in this file that pair is not a navigation: a press moves the window
 * over a list the reader is already on, so there is no URL to open.
 *
 * CORNER TO CORNER, which is the lesson the cross above had to be taught twice.
 * 4.5 to 19.5 vertically is the square the trash, the floppy and the cross all
 * fill, and a chevron held inside a smaller box reads at 14px as a tick rather
 * than as a direction.
 */
export function ChevronLeftIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M15 4.5 7.5 12l7.5 7.5" />
    </Glyph>
  );
}

export function ChevronRightIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M9 4.5 16.5 12 9 19.5" />
    </Glyph>
  );
}

/**
 * The two faces of the view control, which is one button and not two, for the
 * reason app/(beta)/BetaThemeToggle.tsx gives: a face that is not rendered
 * cannot hold focus, and a button per face drops a keyboard reader's focus on
 * the press they just made.
 *
 * Each face names where a press goes rather than where the reader is, the way
 * the moon does on a light page. On the shelf the button wears the list, because
 * the list is the only thing to go to from there.
 *
 * TWO CARDS SIDE BY SIDE AND NOT FOUR IN A GRID. The shape has to say
 * 가로나열, and a 2x2 grid is the one arrangement this page never takes. Two
 * tall cells at 1.6, which is the floppy's weight rather than the plus's: at
 * 14px the 3-unit channel between them is 1.75px, and at 1.8 the two strokes
 * meet in it and the pair reads as one divided box.
 */
export function CardsIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <path d="M4.5 5.5h6v13h-6z" />
      <path d="M13.5 5.5h6v13h-6z" />
    </Glyph>
  );
}

/**
 * Three rules, which is a list and is also a menu, and that ambiguity is priced
 * in: this glyph never appears except opposite the cards above it, and a pair of
 * faces is read against each other rather than alone. Bullets beside the rules
 * would say "list" on their own, and at 14px they close up into the rule.
 */
export function ListIcon() {
  return (
    <Glyph strokeWidth={1.8}>
      <path d="M4.5 7h15" />
      <path d="M4.5 12h15" />
      <path d="M4.5 17h15" />
    </Glyph>
  );
}

/** Two overlapping sheets, the back one showing only where the front does not cover it. */
/** Slashed is the password box's other face, while what was typed is showing. */
export function EyeIcon({ slashed = false }: { readonly slashed?: boolean }) {
  return (
    <Glyph strokeWidth={1.6}>
      <path d="M1.8 12C3.9 7.9 7.6 5.6 12 5.6S20.1 7.9 22.2 12c-2.1 4.1-5.8 6.4-10.2 6.4S3.9 16.1 1.8 12Z" />
      <circle cx="12" cy="12" r="3.1" />
      {slashed ? <path d="M4.2 19.8 19.8 4.2" /> : null}
    </Glyph>
  );
}

export function DuplicateIcon() {
  return (
    <Glyph strokeWidth={1.6}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
      <path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </Glyph>
  );
}
