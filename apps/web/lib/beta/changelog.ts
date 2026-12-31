/**
 * The update log, read on its own page at /changelog, which the version
 * badge beside the site's name links to.
 *
 * The owner, 2026-12-21: KIMGROUP PDK 옆에 조그맣게 version 표시를 … 그 아이콘
 * 누르면 업데이트 로그 볼 수 있게 하고. Later the same day: 팝업이 아니라
 * 업데이트 로그 페이지로 넘어가게 해서 그동안의 업뎃 사항 다 확인할 수 있게
 * 해줘. So it holds the whole history since the beta opened. When a version moves and what earns a
 * line is docs/versioning.md; changelog.test.ts holds the parts a gate can.
 *
 * Written for the lab members who read it, in the words of the screen they use,
 * never in commit language. This repository is public, so a line names no person
 * and quotes no figure from the live data.
 */

export type ChangeKind = "added" | "changed" | "fixed";

/** The order one day's lines are read in, whatever order they were written in. */
export const CHANGE_KINDS: readonly ChangeKind[] = ["added", "changed", "fixed"];

export interface ChangeLine {
  readonly kind: ChangeKind;
  readonly ko: string;
  readonly en: string;
  /** The day a line shipped. The page heads lines by it; a line without one files under its release's own date. */
  readonly date?: string;
}

export interface Release {
  readonly version: `${number}.${number}`;
  readonly date: string;
  readonly lines: readonly ChangeLine[];
}

/**
 * Newest first, and a release's lines newest first too, each dated with the day it shipped.
 * A new version goes on top; a new line goes at the top of the current one's lines.
 */
export const RELEASES: readonly Release[] = [
  {
    version: "1.2",
    date: "2026-12-30",
    lines: [
      // Process items, recipes and units, open to the operators
      {
        kind: "added",
        date: "2027-01-01",
        ko: "공정 항목 관리: 공정 항목, 레시피, 단위 탭 맨 아래의 ‘수정 기록’에서 누가 언제 무엇을 바꿨는지 볼 수 있습니다.",
        en: "Process items: Edit history at the bottom of the items, recipes and units tabs shows who changed what and when.",
      },
      {
        kind: "changed",
        date: "2027-01-01",
        ko: "공정 항목 관리: 공정 운영 권한이 있는 사람도 공정 항목, 레시피, 단위를 등록하고 고칠 수 있습니다. 위쪽 메뉴에 ‘공정 항목 관리’가 보입니다.",
        en: "Process items: anyone with process operation rights can now add and edit process items, recipes and units. Process items appears in their top menu.",
      },
      {
        kind: "changed",
        date: "2027-01-01",
        ko: "공정 항목 관리: 양식을 열어 둔 사이에 다른 사람이 같은 항목을 고쳤거나 고른 재료가 목록에서 빠졌으면 저장하지 않고 알려 줍니다. 삭제도 마찬가지입니다. 적어 둔 내용은 양식에 그대로 남습니다.",
        en: "Process items: if someone else edits an entry while you have its form open, or takes a material you picked off the list, the save is stopped and you are told. A delete is stopped the same way. What you typed stays in the form.",
      },
      {
        kind: "fixed",
        date: "2027-01-01",
        ko: "공정 항목 관리: 지운 레시피를 같은 이름으로 되살리면서 목록에서 고른 재료를 직접 입력으로, 또는 그 반대로 바꾸면 그 칸이 비던 문제를 고쳤습니다.",
        en: "Process items: bringing a deleted recipe back under its name while switching a material from a listed pick to a typed one, or the other way round, no longer leaves that box empty.",
      },
      {
        kind: "fixed",
        date: "2027-01-01",
        ko: "관리자 메뉴: 계정 관리의 마지막 로그인 시각을 한국 시간으로 보여 줍니다. 전에는 9시간 이르게 나왔습니다.",
        en: "Admin menu: the last login time in Accounts is now shown in Korean time. It used to read nine hours early.",
      },
      // The new-flow popup and the editor's ⁝ menu
      {
        kind: "changed",
        date: "2026-12-31",
        ko: "내 공정: 제목 옆 +를 누르면 새 공정 플로우 창이 열립니다. 파일로 만들 때는 그 창의 ‘파일 입력’을 누릅니다.",
        en: "My process: the + beside the heading now opens a new process flow window. To start from a file, press From file in it.",
      },
      {
        kind: "changed",
        date: "2026-12-31",
        ko: "공정 플로우 편집기: ‘플로우 PDF’, ‘링크 공유’, ‘JSON 받기’를 제목 줄 오른쪽 끝의 ⁝ 메뉴로 모았습니다.",
        en: "Flow editor: Flow PDF, Share link and Get JSON are now in the ⁝ menu at the right end of the title row.",
      },
      {
        kind: "changed",
        date: "2026-12-31",
        ko: "공정 설명과 안내 문구: ‘이 랩’, ‘랩’으로 적던 곳을 ‘우리 연구실’, ‘레이아웃 템플릿’처럼 알기 쉬운 말로 바꿨습니다.",
        en: "Process descriptions and hints: places that said “this lab” or “the lab template” now say “our lab” and “the layout template”.",
      },
      // ── 플로우 파일 ──
      {
        kind: "added",
        date: "2026-12-30",
        ko: "공정 플로우 파일: 내 공정에서 +를 누르고 ‘파일 입력’으로 JSON 파일을 넣어 새 플로우를 만들 수 있습니다. 같은 창에서 받은 설명서를 AI에 주면 원하는 플로우를 파일로 써 줍니다. 만들기 전에 오류와 스텝을 미리 봅니다. 있는 플로우는 편집기의 ⁝ 메뉴에서 ‘JSON 받기’로 받습니다.",
        en: "Flow files: in My process, press + and choose From file to create a flow from JSON. Give the guide from that window to your AI assistant and it can write the file for you. You see any errors and the steps before anything is made. Get JSON in the editor’s ⁝ menu saves a flow you already have.",
      },
      // The flow summaries and the recommended Jobs read a step as its editor shows it.
      {
        kind: "fixed",
        date: "2026-12-30",
        ko: "공정 플로우 요약: 내 공정과 공유·의뢰 플로우의 요약이 편집기와 같은 값을 보여 줍니다. 슬롯이나 재료가 정한 값과 자동으로 채운 값도 나오고, 숨긴 칸의 옛 값은 나오지 않습니다. 추천 Job은 슬롯이 정한 칩 크기를 씁니다.",
        en: "Flow summaries: My process, shared flows and commissioned flows show the same values as the editor, including automatic ones and those a slot or material sets. Old values in hidden fields no longer appear. Recommended Jobs use the slot’s chip size.",
      },
      // PDF downloads: a flow's own, and a slot's e-beam Jobs.
      {
        kind: "added",
        date: "2026-12-30",
        ko: "공정 플로우 PDF: 편집기의 ⁝ 메뉴에서 ‘플로우 PDF’로 스텝별 파라미터와 실측값을 정리한 문서를 받을 수 있습니다. 저장된 전자빔 Job도 함께 넣을 수 있습니다.",
        en: "Flow PDF: Flow PDF in the editor’s ⁝ menu saves a document of each step’s parameters and measurements. You can include saved e-beam Jobs.",
      },
      {
        kind: "added",
        date: "2026-12-30",
        ko: "전자빔 Job PDF: 공정 담당자는 ‘슬롯 Job PDF’로 슬롯에 저장된 Job을 모두 받을 수 있습니다. 첫 쪽에 빠진 노광처럼 확인할 것이 나오고, 창별 배치 그림, 칩과 패턴의 중심 좌표, 도즈, 마커가 이어집니다. 모의 JobMaker의 ‘Batch PDF’는 그 Batch만 담습니다.",
        en: "E-beam Job PDF: Slot Jobs PDF gives operators every Job saved in a slot. Page one lists what to check, such as missing exposures. Window diagrams, chip and pattern centres, doses and markers follow. Batch PDF in Mock JobMaker holds that Batch only.",
      },
      // flow-share: the read-only link
      {
        kind: "added",
        date: "2026-12-30",
        ko: "공정 플로우 공유: 편집기의 ⁝ 메뉴에서 ‘링크 공유’로 읽기 전용 링크를 만들 수 있습니다. 공용 비밀번호와 승인된 계정이 있으면 30일 동안 최신 내용을 볼 수 있고, GDS 원본은 받을 수 없습니다. ‘공유 중단’을 누르면 바로 닫힙니다.",
        en: "Flow sharing: Share link in the editor’s ⁝ menu makes a read-only link. With the shared password and an approved account, others can see the latest version for 30 days. They cannot download the GDS file. Stop sharing closes the link at once.",
      },
    ],
  },
  {
    version: "1.1",
    date: "2026-12-23",
    lines: [
      {
        kind: "added",
        date: "2026-12-28",
        ko: "정기 run 일정: run마다 정기 배치를 중단하고 다시 시작할 수 있습니다. 중단하면 예약이 없는 앞으로의 정기 슬롯이 함께 닫히고 예약이 있는 슬롯은 남으며, 닫은 슬롯은 다시 시작해도 열리지 않습니다. 중단한 공정은 담당자가 슬롯을 직접 열고, 공정 슬롯 페이지가 담당자에게 어느 공정인지 알려 줍니다.",
        en: "Standing runs: placement can be stopped and resumed for each run. Stopping also closes that run's coming slots nobody has reserved and keeps the reserved ones; a closed slot does not reopen on a resume. A stopped run's process manager opens its slots by hand, and the process slots page tells them which runs those are.",
      },
      {
        kind: "added",
        date: "2026-12-28",
        ko: "다음 런으로 미루기: 담당자가 직접 연 슬롯으로도 미룰 수 있고, 직접 연 슬롯의 의뢰도 미룰 수 있습니다. 옮길 슬롯을 고르거나 뒤 슬롯에 차례로 넣으며, 빔 전류나 레이아웃 규약이 다른 슬롯으로 옮기면 예상 노광 시간을 그 슬롯에 맞춰 다시 계산합니다. 옮길 슬롯을 고르면 그 시간을 옮기기 전에 보여 줍니다.",
        en: "Postpone to the next run: commitments can now move into a slot a process manager opened by hand, and out of one. Choose the slot to move to or fill the later slots in turn; a slot with another beam current or other layout rules gets its estimated exposure time calculated again. When you choose the slot, that time is shown before the move.",
      },
      {
        kind: "changed",
        date: "2026-12-28",
        ko: "정기 run 일정: 일정 고치기와 지금 배치하기는 이제 사이트 관리자만 할 수 있습니다. 공정 담당자가 슬롯을 직접 열고 닫는 일은 그대로입니다.",
        en: "Standing runs: only the site admin can now edit the schedules and place the slots. Process managers still open and close slots by hand as before.",
      },
      {
        kind: "fixed",
        date: "2026-12-28",
        ko: "다음 런으로 미루기: 옮기는 사이 담당자가 슬롯을 고치거나 의뢰자가 예약을 취소해도 시간이 넘치거나 다른 의뢰가 옮겨지지 않습니다. 기판 두께를 적지 않은 칩도 그 슬롯에 남은 윈도우만큼만 들어갑니다.",
        en: "Postpone to the next run: a slot edited or a booking cancelled in the middle of a move no longer overfills the slot or moves someone else's commitment. Chips with no substrate thickness entered now go in only as far as the slot has windows left.",
      },
      {
        kind: "added",
        date: "2026-12-26",
        ko: "사이트 링크를 메신저에 붙여 넣으면 사이트 이름과 그림이 담긴 미리보기가 나옵니다.",
        en: "A link to this site pasted into a messenger now shows a preview with the site's name and a picture.",
      },
      {
        kind: "fixed",
        date: "2026-12-26",
        ko: "공정 장비: 사용 불가 장비에는 평상시 직접 사용 표시를 숨기고 사용 불가와 그 사유만 보여 줍니다. 다시 사용 가능이 되면 직접사용 가능 표시가 돌아옵니다.",
        en: "Equipment: an unavailable machine no longer shows Normally self-service, only Unavailable and the reason. Direct use returns once the machine is available again.",
      },
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "내 공정에서 파일 이름과 진행 정보가 여러 줄로 표시될 때 공정 제목을 세로 가운데에 맞췄습니다.",
        en: "In My process, flow titles now align with the vertical center of the file name and progress details when they wrap.",
      },
      {
        kind: "added",
        date: "2026-12-23",
        ko: "첫 공정을 만들기 전에는 홈에서 소개 영상이 소리 없이 재생됩니다. 홈 제목 옆 ?나 로그인 화면의 소개 영상 보기를 누르면 언제든 볼 수 있습니다.",
        en: "Until you create your first flow, the home page plays a muted introduction video. Watch it any time from the ? beside the home heading, or from Watch the introduction at sign-in.",
      },
      {
        kind: "added",
        date: "2026-12-23",
        ko: "내 레이아웃 안내에 레이아웃 디자인 규약을 읽는 곳과 정렬 노광에 쓸 마크를 넣는 방법을 추가했습니다.",
        en: "The My layouts guide now shows where to read the layout design rules and how to add alignment marks for aligned exposure.",
      },
      {
        kind: "added",
        date: "2026-12-23",
        ko: "내 공정, 내 레이아웃, 공정 슬롯, 모의 JobMaker를 처음 열면 사용법이 보입니다. 제목 옆 ?를 누르면 다시 볼 수 있습니다.",
        en: "My process, My layouts, Process slots and Mock JobMaker each show a short guide on your first visit. Select ? beside the heading to see it again.",
      },
      // The etch step's target
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "공정 편집: 식각 대상 막을 공정 장비의 식각 가능 물질과 같은 이름(Si, Si3N4, SiO2 등)에서 고릅니다.",
        en: "Process editor: Film to etch now offers the same names as an etch machine's Etchable materials (Si, Si3N4, SiO2 and so on).",
      },
      // Sign-in, where it goes next
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "로그인: 로그인한 뒤에는 이 사이트 안의 주소로만 이동합니다.",
        en: "Login: logging in now only takes you to addresses on this site.",
      },
      // Sign-in, no connection
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "로그인: 연결이 끊기면 버튼이 멈춰 있지 않고, 비밀번호가 아니라 연결 문제라고 알려 줍니다.",
        en: "Login: when the connection drops, the button comes back and the page says it is the connection, not your password.",
      },
      // Small controls, unavailable
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "누를 수 없는 빈 체크박스는 흐리게 보여 누를 수 있는 것과 구별됩니다.",
        en: "An empty checkbox you cannot press is now fainter than one you can.",
      },
      // Equipment, after a delete
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "공정 장비: 장비를 지운 뒤 뒤로 가기를 눌러도 지운 장비가 다시 보이지 않습니다.",
        en: "Equipment: going back after deleting a machine no longer shows the deleted machine.",
      },
      // Booking
      {
        kind: "added",
        date: "2026-12-23",
        ko: "슬롯에 예약: 기판 두께나 레이아웃, 도즈가 없어 예약이 막히면 고칠 곳으로 바로 가는 버튼이 나옵니다. 칩 준비 스텝이 없으면 그 자리에서 추가할 수 있습니다.",
        en: "Book into a slot: when a missing substrate thickness, layout or dose stops the booking, a button takes you to where it is fixed. A missing chip prep step can be added from there.",
      },
      // Booking, unsaved values and the planned current
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "슬롯에 예약: 저장되지 않은 값이 칸에 남아 있으면 이전 값으로 예약하지 않고 어느 스텝인지 알려 줍니다. 확인한 뒤 값이나 슬롯이 바뀌면 확인 결과가 사라지고, 확인한 시간과 다른 시간으로는 예약되지 않습니다. 예약 중에 다른 값을 고쳐도 계획한 빔 전류는 바뀌지 않습니다.",
        en: "Book into a slot: when a box holds a value that is not saved, the booking no longer goes ahead on the old one, and the page names the step. The result of a check goes away once a value or the slot changes, and nothing is booked at a time other than the one you checked. Editing a booked exposure leaves its planned beam current as it was.",
      },
      // Editor, a page left open
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "공정 편집: 오래 열어 둔 화면에서 삭제하거나 값을 고쳐도 그사이 새로 만든 다른 스텝은 지워지거나 바뀌지 않습니다. 삭제가 거절되면 적던 값이 그대로 남습니다.",
        en: "Flow editor: deleting or editing from a page left open for a while no longer removes or changes a different step made since then. If a delete is refused, what you were typing stays.",
      },
      // Missing pages
      {
        kind: "added",
        date: "2026-12-23",
        ko: "없는 주소를 열면 안내와 함께 홈으로 돌아가는 링크가 보입니다.",
        en: "Opening an address that does not exist now says so and offers a link back home.",
      },
      // Every page
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "모든 페이지에서 제목 위의 빈 자리를 줄여 내용이 더 위에서 시작합니다.",
        en: "Every page starts higher up, with less empty space above its heading.",
      },
      // Sign-in
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "로그인: 첫 화면은 연구실 공용 비밀번호, 다음 화면은 개인 계정 로그인이라고 적어 둘을 구분합니다.",
        en: "Login: the first screen now asks for the shared lab password by name, and the next one says it is your personal account.",
      },
      // Home
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "홈: 최근 공정을 여는 '공정 편집' 버튼이 생겼고, 마지막 스텝까지 끝내고 최종 완료를 미룬 공정은 그렇게 표시됩니다.",
        en: "Home: a button opens your latest flow, and a flow whose last step is done but not closed now says so.",
      },
      // Flow list
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "내 공정: 공정 이름을 누르면 편집 화면이 열립니다. 새로 만든 공정도 바로 편집 화면으로 이어집니다.",
        en: "My process: a flow's name opens its editor, and a flow you have just created opens there too.",
      },
      // Flow list, progress dots
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "내 공정: 넓은 화면에서는 진행 점이 공정 이름과 같은 줄 오른쪽에 보입니다.",
        en: "My process: on wide screens the progress dots sit to the right of each flow name.",
      },
      // Flow list, closing
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "내 공정: 최종 완료를 미뤄도 스텝 완료 표시는 남고, 나중에 완료 처리를 다시 열 수 있습니다.",
        en: "My process: putting off the final close keeps every step marked done, and you can come back to close it later.",
      },
      // Editor, step list
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "공정 편집: 왼쪽 스텝 목록의 숫자에 단위가 붙고, 무엇의 답인지 알 수 없던 예·아니오는 빠졌습니다. 줄이 길어 잘리면 마우스를 올려 전체를 볼 수 있습니다.",
        en: "Flow editor: the figures in the step list on the left now carry their units, and a yes or no with no question beside it is gone. Point at a line that is cut off to read all of it.",
      },
      // Editor, a page left open
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "공정 편집: 스텝을 지우기 전에 적어 둔 값이 함께 지워진다고 알려 주고, 두 번째 버튼은 '삭제 확인'으로 바뀝니다.",
        en: "Flow editor: before a step is deleted, the page says the values entered on it go too, and the second button now reads Confirm delete.",
      },
      // Editor, booking card
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "공정 편집: 예약 카드의 초록 줄은 이제 예약된 스텝에만 붙습니다. 슬롯을 고르고 아직 예약하지 않았으면 카드가 그렇게 말합니다.",
        en: "Flow editor: the green line on the booking card now marks booked steps only. When a slot is picked but not booked yet, the card says so.",
      },
      // Slot picker
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "슬롯 고르기: 슬롯을 고르기 전에는 확인 버튼이 흐리고, 고르면 파랗게 바뀝니다. 누르면 펼쳐지는 줄에는 화살표가 붙습니다.",
        en: "Pick a slot: Confirm stays faint until a slot is picked and then turns blue. A row that opens now carries an arrow.",
      },
      // Slot calendar
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "공정 슬롯: 달력에 열린 슬롯이 더 눈에 띕니다. 슬롯 이름에 옅은 파란 배경이 붙고, 휴대폰에서는 막대가 채워집니다.",
        en: "Process slots: open slots stand out more on the calendar, with a pale blue background on their names and solid bars on phones.",
      },
      // Equipment
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "공정 장비: 사용 불가 장비는 사유를 따로 보여 주고, 장비를 지우기 전에 사진과 사용법 PDF도 함께 지워진다고 알려 줍니다.",
        en: "Equipment: a machine that is out of service gives the reason on its own line, and deleting a machine first says its photo and PDF manual go too.",
      },
      // Equipment, measured etches
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "공정 장비: 식각 실측 표를 옆으로 밀어도 날짜가 보이고, 숫자가 오른쪽으로 정렬됩니다.",
        en: "Equipment: the measured etches table keeps its date in view as you scroll sideways, and its numbers line up on the right.",
      },
      // Empty lists
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "내 공정, 내 레이아웃, 공정 장비 목록이 비어 있으면 시작하는 방법을 안내합니다.",
        en: "Empty process, layout and equipment lists now explain how to get started.",
      },
      // Small controls
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "작은 아이콘 버튼과 휴대폰의 진행 점을 누르기 쉬워졌고, 어두운 화면에서 빈 체크박스가 더 잘 보입니다.",
        en: "Small icon buttons, and progress dots on phones, are easier to press, and empty checkboxes are clearer in dark mode.",
      },
      // Admin pages
      {
        kind: "changed",
        date: "2026-12-23",
        ko: "담당자와 관리자 화면: 의뢰 상세, 정기 run, 공정 항목의 배치를 읽기 쉽게 다듬었습니다.",
        en: "Operator and admin pages: request details, recurring runs and process items are laid out to read more easily.",
      },
      // Editor, phone
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "휴대폰의 공정 편집: 스텝 목록에서 눌러도 아무 일이 없던 아래쪽 버튼이 이제 선택한 스텝을 엽니다.",
        en: "Flow editor on a phone: the bottom button, which did nothing on the step list, now opens the selected step.",
      },
      // Flow list, delete
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "내 공정: 맨 아래 공정을 지울 때도 삭제 경고와 확인, 취소 버튼이 화면 안에 보입니다.",
        en: "My process: deleting the last flow in the list now keeps the warning and both buttons on screen.",
      },
      // Editor, step text
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "공정 편집: 여러 줄로 이어지는 스텝 설명과 경고가 겹쳐 보이지 않습니다.",
        en: "Flow editor: step descriptions and warnings that run over several lines no longer overlap.",
      },
    ],
  },
  {
    version: "1.0",
    date: "2026-12-22",
    lines: [
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "의뢰 상세: 예약한 노광의 빔 전류가 그 슬롯의 전류로 나옵니다. 전에는 설계자가 저장해 둔 계획값이 나와, 슬롯과 다른 전류로 읽힐 수 있었습니다. 내 공정의 공정 정보 보기와 공정 편집의 왼쪽 스텝 목록도 같은 값을 보여 줍니다.",
        en: "Commissioned requests: a booked exposure's beam current is now its slot's current. It used to be the planned value the designer had saved, which could read as a different current from the slot's. The flow view in My process and the step list on the left of the flow editor show the same value.",
      },
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "관리자 전용 계정 관리에서 이름이 같으면 삭제 확인과 장비 담당자 이름 옆에 로그인 ID가 표시됩니다. 화면 읽기 프로그램도 버튼과 입력 칸이 어느 계정의 것인지 읽어 줍니다.",
        en: "On the admin-only Accounts page, login IDs now distinguish people with the same name in deletion prompts and equipment owner details. Screen readers identify the account for each button and input.",
      },
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "공정 편집: 예약이 막힌 슬롯을 확인할 때 '그래도 예약은 접수됩니다'라고 말하지 않습니다.",
        en: "Flow editor: checking a slot that refuses the booking no longer says the booking is accepted all the same.",
      },
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "공정 편집: 슬롯을 아직 잡지 않은 의뢰 노광에 저장된 전류가 있으면, 그 전류는 계획값이고 노광 시간은 그 값으로 계산한 예상이라고 알려 줍니다.",
        en: "Flow editor: a commissioned exposure with no slot yet that holds a saved current now says the current is a plan and the exposure time is an estimate from it.",
      },
      {
        kind: "fixed",
        date: "2026-12-23",
        ko: "내 공정 플로우에서 화면이 좁을 때 예약된 슬롯과 닫힌 슬롯의 날짜가 두 줄로 나뉘던 문제를 고쳤습니다.",
        en: "In My process flows, dates for booked and closed slots now stay on one line even on narrow screens.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "사이트 주소에서 /beta가 빠졌습니다. 예전 주소로 들어와도 새 주소로 넘어갑니다.",
        en: "The site's address no longer has /beta in it. An old address takes you to the new one.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "예전 사이트(칩 진행 상황, 레시피 위키, 노광 신청, 노광 큐)를 닫았습니다. 노광 의뢰는 공정 슬롯에서 합니다.",
        en: "The previous site (chip progress, recipe wiki, exposure requests and the exposure queue) is closed. Exposures are requested from Process slots.",
      },
    ],
  },
  {
    version: "0.9",
    date: "2026-11-17",
    lines: [
      {
        kind: "added",
        date: "2026-12-22",
        ko: "칩 준비: 기판 두께 칸이 생겼습니다. 목록에서 기판을 고르면 자동으로 채워지고, 기타(직접입력)는 직접 적습니다. 기판 두께가 15 µm 넘게 다른 칩은 한 윈도우에 고정할 수 없으므로, 들어갈 윈도우가 없는 슬롯에는 의뢰할 수 없습니다. 추천 Job은 두께가 다른 칩을 다른 윈도우에 놓고, 모의 JobMaker는 한 윈도우에 섞이면 알려 줍니다.",
        en: "Chip prep: there is now a substrate thickness box. A substrate from the list fills it in, and for Other you type it. Chips more than 15 µm apart cannot be held in one window, so a slot with no window left for a chip no longer takes it. Recommended Jobs put them in different windows, and the mock JobMaker says so when one window mixes them.",
      },
      {
        kind: "fixed",
        date: "2026-12-22",
        ko: "예상 노광 시간: 도즈 하나를 Job 하나로 보고, 준비 시간을 레이어마다가 아니라 Job마다 더합니다. 전자빔리소그래피 스텝, 슬롯 예약, 내 레이아웃의 노광 시간 계산에 같이 적용되고 모의 JobMaker와 같은 기준입니다.",
        en: "Estimated exposure: one dose is now one Job, and the setup time is added per Job rather than per layer. This covers the e-beam step, slot bookings and the calculator in My layouts, and matches the mock JobMaker.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "내 공정: 마지막 스텝까지 체크하고 최종 완료하지 않은 공정에 '완료 보류됨'이 표시되고, 옆의 '완료 처리' 버튼으로 바로 완료할 수 있습니다.",
        en: "My flows: a flow with every step checked but not closed now says 'Closing on hold', and the Close button beside it closes it from there.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "모의 JobMaker: 들어갈 때 입력한 노광 정보로 추천 Job을 생성할지 팝업으로 묻습니다. 따로 있던 추천 Job 생성 버튼은 없어졌습니다.",
        en: "Mock JobMaker: on the way in, a popup asks whether to create recommended Jobs from the exposure details you entered. The separate Recommend Jobs button is gone.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "공정 최종 완료: 비어 있는 파라미터가 있으면 스텝별 목록으로 먼저 알려 주고, 확인을 누르면 아직 비어 있는 실측값과 장비를 그 자리에서 입력한 뒤 완료합니다.",
        en: "Close the flow: if any parameters are empty, you first see them listed step by step. Press Confirm to enter any missing measured values and equipment right there, then close the flow.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "추천 Job 생성: 전자빔리소그래피 스텝과 담당 슬롯 페이지의 모의 JobMaker 옆에서 누르면, 적혀 있는 도즈, 빔 전류, 노광 레이어와 칩 크기로 window를 고르고 칩과 패턴을 배치한 새 Batch를 만듭니다. 만들기 전에 배치 그림과 빠진 노광의 이유를 먼저 보여 줍니다.",
        en: "Recommend Jobs: beside the mock JobMaker button on an e-beam lithography step and on the page of a slot you run. It picks the windows, places the chips and patterns from the recorded doses, beam current, exposed layers and chip size, and makes a new Batch. The arrangement, and why any exposure is left out, is shown before anything is made.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "JobMaker: 패턴 목록에 같은 패턴을 여러 줄 넣고 줄마다 노광할 레이어를 다르게 고를 수 있습니다. 도즈가 다른 레이어를 각각 다른 Job에 배치할 때 씁니다. 목록에 이미 있는 패턴을 + 로 다시 불러오면 한 줄이 더 생기고, 있는 줄은 연필로 고칩니다.",
        en: "JobMaker: the pattern list can hold one pattern on several lines, each with its own layers to expose, so layers that need different doses go in different Jobs. Loading a pattern the list already holds adds another line, and the pen changes a line that is there.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "내 공정 플로우: 목록에서 연필 오른쪽의 눈 아이콘을 누르면 스텝마다 장비, 재료, 조건, 실측값, 메모를 한 번에 읽을 수 있습니다.",
        en: "My process flows: press the eye to the right of the pen to read every step's equipment, materials, conditions, measured values and note in one place.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "내 공정: 전자빔리소그래피 한 스텝에서 같은 레이어를 여러 도즈로 노광할 수 있습니다. 도즈마다 한 번씩 노광하는 것으로 예상 노광 시간을 계산합니다. 레이어를 고르지 않은 도즈는 다른 도즈와 상관없이 패턴 레이어를 모두 노광합니다.",
        en: "My process: one e-beam lithography step can now write the same layer at several doses, and the estimated exposure time counts each write. A dose with no layers chosen writes every pattern layer, whatever the other doses write.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "공정 장비: 식각 장비의 피팅 그래프 아래에 목표 깊이를 적으면 식각 시간을 계산합니다.",
        en: "Equipment: type a target depth under an etcher's fit graph and the etch time is worked out.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "공정 장비: 식각 장비의 피팅 그래프에서 직선 옆 식각률 아래에 시작 지연도 나옵니다.",
        en: "Equipment: on an etcher's fit graph, the start delay is now written under the rate beside the line.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "공정 장비: 식각 장비의 피팅 그래프에서 점을 누르면 그 기록을 피팅에 넣거나 뺄 수 있습니다. 공정 운영 권한이 있으면 쓸 수 있고, 내 공정의 예상 식각 깊이도 바뀐 피팅을 따릅니다.",
        en: "Equipment: press a point on an etcher's fit graph to put that record in the fit or take it out. This is for anyone who can operate processes, and the predicted etch depth in My process follows the new fit.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "내 공정 플로우: 제목 아래 안내 문구를 지우고 태그 검색과 목록을 위로 올렸습니다.",
        en: "My process flows: the sentence under the heading is gone, and the tag search and the list moved up.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "공정 장비: 공정 장비 알아보는 법이 더 작은 글씨로 제목 오른쪽에 있습니다.",
        en: "Equipment: How to look up equipment is smaller and sits to the right of the heading.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "내 레이아웃: 레이아웃 디자인 규약 링크가 더 작은 글씨로 제목 바로 아래에 붙었습니다.",
        en: "My layouts: the Layout design rules link is smaller and sits right under the heading.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "공정 장비: 금속 증착 장비의 카드에는 증착 가능 금속이, 식각 장비의 카드에는 식각 가능 물질이 나와서 상세 페이지를 열지 않아도 됩니다. 둘 다 장비 수정 창에서 고르고, 아무것도 고르지 않은 장비는 카드와 상세 페이지 모두 지정 안 함으로 나옵니다.",
        en: "Equipment: a metal deposition machine's card now lists its depositable metals and an etcher's card its etchable materials, so there is no need to open its page. Both are ticked in the edit dialog, and a machine with none ticked says Not stated on both its card and its page.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "공정 장비: 식각 장비의 식각 실측에서 피팅한 식각률을 그래프로 볼 수 있습니다. 가로는 식각 시간, 세로는 깊이이고, 피팅에서 뺀 기록은 속이 빈 점으로 나옵니다. 점에 마우스를 올리면 어느 공정 플로우의 기록인지 나옵니다.",
        en: "Equipment: an etcher's measured etches now draw each fitted etch rate as a graph of depth against etch time. Records left out of the fit are hollow points, and hovering a point says which flow it came from.",
      },
      {
        kind: "added",
        date: "2026-12-22",
        ko: "공정 장비: 사용법 PDF가 있는 장비는 상세 페이지에서 바로 내려받을 수 있습니다. 장비를 수정할 수 있는 사람은 같은 자리에서 PDF를 올리거나 바꾸거나 지웁니다. 64 MiB까지 올라갑니다.",
        en: "Equipment: a machine with a manual now offers the PDF for download on its page. Anyone who can edit equipment can upload, replace or delete it there, up to 64 MiB.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "공정 장비: 위쪽 탭에서 공정을 고르면 그 공정의 장비가 사진이 담긴 카드로 나란히 나옵니다. 카드에는 대응 가능 사이즈와 기판, 주요 스펙이 적혀 있고, 카드를 누르면 상세 페이지로 들어갑니다. 카드에 나올 스펙은 장비 수정 창의 카드에 표시로 4개까지 고릅니다. 상세 페이지는 사진과 정보가 맨 위에 옵니다.",
        en: "Equipment: pick a process in the tabs at the top to see its machines side by side as photo cards. A card lists the sample sizes, substrates and main specifications, and pressing it opens the machine's page. Up to four specifications go on the card, chosen with Show on card in the edit dialog. The machine's page now leads with its photo and facts.",
      },
      {
        kind: "changed",
        date: "2026-12-22",
        ko: "공정 장비: 대응 가능 사이즈를 체크박스로 여러 개 고를 수 있습니다. 장비 페이지에는 고른 사이즈가 모두 나옵니다.",
        en: "Equipment: sample sizes are now checkboxes, so a machine can take several. Its page lists every size ticked.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 플로우 태그가 더 작아졌고, 양끝이 둥근 모양에 진한 실선 외곽선으로 바뀌었습니다. 공정 편집의 +태그추가 버튼도 작아졌습니다.",
        en: "Flow tags are smaller, with fully rounded ends and a solid, darker outline. The +Add tag button in the flow editor is smaller too.",
      },
      {
        kind: "added",
        date: "2026-12-21",
        ko: "내 공정 플로우: 태그 검색란이 맨 왼쪽으로 옮겨졌고, 그 옆의 만든 날짜순, 수정 날짜순, 이름순 버튼으로 목록 순서를 바꿀 수 있습니다. 같은 버튼을 한 번 더 누르면 내림차순과 오름차순이 바뀝니다. 태그가 조금 작아졌고, 공정 최종 완료한 플로우는 진행바 아래에 칩 제작 완료라고 나옵니다.",
        en: "My process flows: the tag search box is now at the far left, and the Created, Modified and Name buttons beside it reorder the list. Pressing the same button again switches between descending and ascending. Tags are a little smaller, and a closed flow says Chip complete under its progress chain.",
      },
      {
        kind: "added",
        date: "2026-12-21",
        ko: "공정 장비: 사용 이력에 그 스텝의 실측값과 메모가 함께 나오고, 식각 장비에는 식각 실측 표가 생겼습니다. 레시피와 식각 막별로 실측한 식각률과 선택비를 피팅해 보여 주며, full etch와 마스크가 다 깎인 기록은 피팅에서 뺍니다. 공정 플로우의 예상 식각 깊이는 이 피팅이 있으면 피팅 값으로 계산하고, 어느 값을 썼는지 옆에 적습니다.",
        en: "Equipment: each usage entry now shows the step's measured values and its note, and an etcher has a Measured etches table. It fits the measured etch rate and selectivity per recipe and etched film, leaving out full etches and records whose mask cleared. A flow's predicted etch depth uses that fit when there is one, and says which value it used.",
      },
      {
        kind: "added",
        date: "2026-12-21",
        ko: "공정 장비: 장비마다 직접사용 가능 여부, 대응 가능 사이즈, 대응 가능 기판을 적을 수 있습니다. NNFC 장비처럼 직접 쓰지 못하는 장비에는 직접사용 가능 표시가 붙지 않습니다.",
        en: "Equipment: each machine now says whether you can run it yourself, the largest sample it takes and which substrates it takes. Machines you cannot run yourself, such as NNFC's, carry no Direct use badge.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 장비: 식각 장비는 박막 대신 기판 목록에 적힌 물질 중에서 식각 가능 물질을 고릅니다. 식각 스텝의 식각 대상 막이 그 목록에 없으면 경고합니다.",
        en: "Equipment: an etcher's Etchable materials are now picked from the materials the substrate list names, not from films. An etch step warns when its Film to etch is not among them.",
      },
      {
        kind: "added",
        date: "2026-12-21",
        ko: "공정 장비 제목 아래 '공정 장비 알아보는 법'을 누르면 장비를 찾아볼 수 있는 사이트가 나옵니다. 내 레이아웃 제목 아래에는 '레이아웃 디자인 규약' 링크를 두었습니다.",
        en: "Under the Equipment heading, How to look up equipment lists the sites to search. Under the My layouts heading, Layout design rules opens the rules.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "사용 가능, 사용 불가 같은 상태 표시에 연한 배경색을 넣어 더 잘 보이게 했습니다.",
        en: "State badges such as Available and Unavailable now carry a light background in their own colour.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 플로우 목록 위에 날짜순과 작은 태그 검색칸을 나란히 두었습니다. 검색 버튼 없이 글자를 입력하는 대로 그 글자가 든 태그의 플로우만 바로 보이고, 태그를 누르면 그 태그로 바로 걸러집니다. 태그는 # 다음에 한 칸 띄워 보입니다.",
        en: "The flow list now has By date and a small tag search side by side above it. With no Search button, the list shows only the flows whose tags contain what you type as you type, and pressing a tag filters by it at once. A tag now reads with a space after the #.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 플로우에 태그를 여러 개 달 수 있고, 제목과 따로 #태그 모양으로 보입니다. 공정 편집 페이지에서는 스텝 수 오른쪽의 +태그추가로 태그를 넣고 뺍니다.",
        en: "A process flow can carry several tags, shown as #tag apart from its title. On the flow editor, +Add tag beside the step count adds and removes them.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 플로우 목록의 최근 순/태그별 정렬을 태그 검색으로 바꿨습니다. 태그를 누르면 그 태그로 검색됩니다.",
        en: "The flow list's Newest first / By tag sort is now a tag search. Pressing a tag searches for it.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 편집: 실측 칸을 공정마다 실제로 재는 값으로 바꿨습니다. 레지스트 도포는 레지스트마다 설정한 스핀 속도에서 잰 두께를, 식각은 strip 전 단차와 strip 후 단차를 적고 그 아래에 식각률과 선택비가 나옵니다. CVD와 금속 증착에는 두께, CMP에는 표면조도 칸이 생겼습니다.",
        en: "Flow editor: the measured boxes now ask for what each process actually measures. A resist coat takes each resist's thickness at the spin speed it was set to, and an etch takes the step height before and after the strip, with its etch rate and selectivity shown beneath. CVD and metal deposition gain a thickness box, and CMP a surface roughness box.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "업데이트 로그를 팝업 대신 페이지로 옮기고, 베타를 연 날부터 바뀐 점을 날짜별로 모두 적었습니다. 사이트 이름 옆 버전 표시도 조금 작게 했습니다.",
        en: "The update log is now its own page and lists every change since the beta opened, by day. The version beside the site's name is a little smaller.",
      },
      {
        kind: "added",
        date: "2026-12-21",
        ko: "사이트 이름 옆에 버전을 띄우고, 누르면 이 업데이트 로그가 열립니다.",
        en: "The version now sits beside the site's name, and pressing it opens this update log.",
      },
      {
        kind: "changed",
        date: "2026-12-21",
        ko: "공정 편집: 왼쪽 스텝 목록에 붙던 메모를 없앴습니다. 메모는 스텝 화면의 '이 스텝 메모'에 그대로 있습니다.",
        en: "Flow editor: the step list on the left no longer carries each step's note. The note is still in the step's own pane.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "공정 편집: 스텝마다 그 공정을 돌릴 장비를 고릅니다.",
        en: "Flow editor: choose the machine each step runs on.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "공정 장비: 장비마다 다룰 수 있는 항목을 적어 두고, 스텝에서 고른 항목이 그 장비와 맞지 않으면 공정 편집에서 경고합니다.",
        en: "Equipment: each machine lists what it can run, and the flow editor warns when a step's choices do not fit its machine.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "식각: 식각할 막을 고르는 칸이 생겼고, 고른 장비가 그 막을 식각할 수 있는지 확인합니다.",
        en: "Etch: a new box for the film being etched, checked against the films the chosen machine can etch.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "공정 장비: 최종 완료된 공정 플로우가 그 공정에 쓴 장비의 사용 이력으로 쌓입니다.",
        en: "Equipment: a closed process flow becomes part of the usage history of each machine it ran on.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "내 공정: 공정 플로우에 태그를 하나 붙이고, 목록을 태그별로 정렬합니다.",
        en: "My process: give a process flow a tag, and sort the list by tag.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "옛 사이트의 공정 이력을 공정 플로우로 옮겼습니다.",
        en: "The old site's process history now lives on as process flows.",
      },
      {
        kind: "changed",
        date: "2026-12-20",
        ko: "다음 런으로 미루기: 슬롯에 든 공정 플로우 가운데 미룰 것만 골라서 미룹니다.",
        en: "Postpone to the next run: choose which of a slot's process flows to move, rather than moving them all.",
      },
      {
        kind: "added",
        date: "2026-12-20",
        ko: "영어 화면에서 공정 정보의 설명 글을 영어 번역이 있는 글은 영어로 보여 줍니다.",
        en: "In English, Process info shows a process description in English wherever a translation exists.",
      },
      {
        kind: "fixed",
        date: "2026-12-20",
        ko: "영어 화면 곳곳에 남아 있던 한국어 문구를 영어로 바꿨습니다.",
        en: "Korean text left around the English site is now in English.",
      },
      {
        kind: "fixed",
        date: "2026-12-20",
        ko: "영어 화면에서 개수에 맞게 단수와 복수를 씁니다.",
        en: "The English site now puts each noun in the singular or plural its count calls for.",
      },
      {
        kind: "added",
        date: "2026-12-19",
        ko: "공정 장비: 연구실 장비 목록을 보는 탭이 생겼습니다.",
        en: "Equipment: a new tab listing the lab's machines.",
      },
      {
        kind: "added",
        date: "2026-12-19",
        ko: "레지스트 도포: 단계 팝업의 RPM 칸 옆에 그 레지스트의 스핀 커브를 보여 줍니다.",
        en: "Resist coating: a stage's popup shows the resist's spin curve beside the RPM box.",
      },
      {
        kind: "added",
        date: "2026-12-18",
        ko: "내 레이아웃: ⁝ 메뉴의 '정렬 마크 추가'로 정렬 마크를 그려 넣은 레이아웃을 새로 만듭니다.",
        en: "My layouts: 'Add alignment marks' in the ⁝ menu makes a new layout with your alignment marks drawn in.",
      },
      {
        kind: "added",
        date: "2026-12-18",
        ko: "내 레이아웃: 썸네일에 정렬 마크가 보입니다.",
        en: "My layouts: thumbnails show the alignment marks.",
      },
      {
        kind: "changed",
        date: "2026-12-18",
        ko: "내 레이아웃: 파일 정보와 이름 바꾸기를 '파일 정보' 창으로 모았고, 그 창에서 정렬 마크 위치도 봅니다.",
        en: "My layouts: the file facts and renaming moved into 'File info', which also shows where the alignment marks are.",
      },
      {
        kind: "added",
        date: "2026-12-18",
        ko: "레이아웃 그림과 모의 JobMaker 미리보기에서 커서가 가리키는 곳의 좌표를 보여 줍니다.",
        en: "Layout figures and the Mock JobMaker preview show the coordinates under the cursor.",
      },
      {
        kind: "changed",
        date: "2026-12-18",
        ko: "전자빔리소그래피: 스텝마다 정렬 노광인지 일반 노광인지 고르고, 정렬 노광이면 정렬 마크 좌표를 레이아웃 좌표로 직접 적습니다. 의뢰할 때는 노광 종류를 묻지 않습니다.",
        en: "E-beam lithography: each step says whether it is an aligned or a plain exposure, and an aligned one takes its alignment mark coordinates, typed in layout coordinates. Commissioning no longer asks for the exposure kind.",
      },
      {
        kind: "changed",
        date: "2026-12-18",
        ko: "모의 JobMaker: 각 줄이 고른 값을 바로 보여 줍니다. 칩 중심은 mm로, 레이어는 번호로 적고, 마커와 칩 마크도 줄에 나옵니다.",
        en: "Mock JobMaker: each row shows what was chosen: the chip centre in mm, the layer numbers, the markers and the chip marks.",
      },
      {
        kind: "changed",
        date: "2026-12-18",
        ko: "공정 정보: 공정 기록 페이지를 내렸습니다. 지난 기록은 공정 플로우로 옮깁니다.",
        en: "Process info: the process record pages are gone. Past records move into process flows instead.",
      },
      {
        kind: "changed",
        date: "2026-12-18",
        ko: "공정 복제를 공정 플로우 목록으로 옮겼고, 복제할 때 새 공정에 쓸 레이아웃을 고릅니다.",
        en: "Duplicate the flow moved to the flow list, and you choose the copy's layout as you duplicate.",
      },
      {
        kind: "changed",
        date: "2026-12-18",
        ko: "공정 항목 관리: 레지스트의 스핀 커브 사진과 그래프를 목록에 펼쳐 두지 않고 링크를 눌러 엽니다.",
        en: "Process items: a resist's spin curve photo and graph open from a link instead of filling the list.",
      },
      {
        kind: "added",
        date: "2026-12-17",
        ko: "공정 편집: 완료한 스텝에 실측값을 계획값 옆에 적습니다.",
        en: "Flow editor: record a finished step's measured values beside its plan.",
      },
      {
        kind: "added",
        date: "2026-12-17",
        ko: "전자빔리소그래피: 빔 전류 옆에 예상 노광 시간을 분 단위로 보여 줍니다.",
        en: "E-beam lithography: the estimated exposure time in minutes shows beside the beam current.",
      },
      {
        kind: "changed",
        date: "2026-12-17",
        ko: "금속 증착: 단계에서 증착 시간 칸을 뺐습니다.",
        en: "Metal deposition: stages no longer ask for a deposition time.",
      },
      {
        kind: "added",
        date: "2026-12-17",
        ko: "모의 JobMaker: 윈도우에서 고른 패턴을 키보드로 복사, 붙여넣기, 삭제합니다.",
        en: "Mock JobMaker: copy, paste and delete the patterns picked in a window with the keyboard.",
      },
      {
        kind: "added",
        date: "2026-12-17",
        ko: "모의 JobMaker: 들어온 화면으로 돌아가는 링크가 생겼고, '내 패턴 가져오기'는 제목 옆으로 옮겼습니다. Batch를 추가할 때 이름과 카세트를 팝업에서 정합니다.",
        en: "Mock JobMaker: a link back to where you came from, 'Import my pattern' beside the heading, and a popup for a new Batch's name and cassette.",
      },
      {
        kind: "added",
        date: "2026-12-17",
        ko: "모의 JobMaker: 패턴을 불러올 레이아웃 영역을 좌표로 정하고, 그 영역을 레이아웃 그림에 표시합니다. 패턴의 레이어와 영역은 그 줄에서 바로 고칩니다.",
        en: "Mock JobMaker: choose the region of the layout a pattern loads from by its corners, outlined on the layout. A pattern's layers and region are edited from its own row.",
      },
      {
        kind: "added",
        date: "2026-12-17",
        ko: "모의 JobMaker: 배치한 패턴마다 칩 마크를 정하고, 미리보기에 마크 중심을 점으로 찍습니다.",
        en: "Mock JobMaker: set chip marks on each placed pattern, with every mark centre dotted in the preview.",
      },
      {
        kind: "fixed",
        date: "2026-12-17",
        ko: "내 레이아웃: 레지스트 타입 변환 결과도 분석 대기열을 거쳐 썸네일이 붙습니다.",
        en: "My layouts: a resist tone conversion now goes through the analysis queue, so the result gets a thumbnail.",
      },
      {
        kind: "changed",
        date: "2026-12-16",
        ko: "내 레이아웃: 파일이 올라가면 업로드가 바로 끝나서, 큰 GDS도 분석을 기다리지 않습니다. 분석은 올린 순서대로 뒤에서 이어지고, 끝날 때까지 카드에 '분석 중...'이 뜹니다.",
        en: "My layouts: an upload finishes as soon as the file is stored, so a large GDS no longer waits on its analysis. Analysis follows in upload order, and the card reads 'Analyzing...' until it is done.",
      },
      {
        kind: "changed",
        date: "2026-12-16",
        ko: "패턴 미리보기와 레이아웃 그림을 끌거나 확대할 때 끊기지 않고 부드럽게 움직입니다.",
        en: "Pattern previews and layout figures now pan and zoom smoothly.",
      },
      {
        kind: "added",
        date: "2026-12-16",
        ko: "레이아웃 미리보기를 100 nm 축척까지 확대합니다.",
        en: "Layout previews zoom in as far as a 100 nm scale bar.",
      },
      {
        kind: "added",
        date: "2026-12-16",
        ko: "내 레이아웃: 카드를 길게 눌러 끌면 레이아웃 순서를 바꿉니다.",
        en: "My layouts: long-press a card and drag it to reorder your layouts.",
      },
      {
        kind: "fixed",
        date: "2026-12-16",
        ko: "내 레이아웃: 아주 큰 레이아웃도 패턴 그림을 버리지 않고 저장합니다.",
        en: "My layouts: a very large layout keeps its pattern drawing instead of losing it.",
      },
      {
        kind: "fixed",
        date: "2026-12-16",
        ko: "내 레이아웃: 썸네일과 카드 크기를 템플릿의 보조 레이어가 아니라 패턴 기준으로 잡고, 예전 썸네일도 다시 그렸습니다.",
        en: "My layouts: thumbnails and card sizes follow the pattern rather than the template's helper layers, and older thumbnails were redrawn.",
      },
      {
        kind: "fixed",
        date: "2026-12-16",
        ko: "내 레이아웃: 미리보기와 패턴을 내려받으면 파일 이름이 레이아웃 이름을 따릅니다.",
        en: "My layouts: downloaded previews and patterns are named after the layout.",
      },
      {
        kind: "fixed",
        date: "2026-12-16",
        ko: "노광 시간 계산과 모의 JobMaker의 패턴 고르기에서 필드 블록 레이어를 노광 레이어로 고를 수 없습니다.",
        en: "Estimate exposure time and the Mock JobMaker pattern picker no longer offer the field block layer as an exposure layer.",
      },
      {
        kind: "fixed",
        date: "2026-12-16",
        ko: "공정 슬롯 담당자가 의뢰받은 레이아웃의 패턴과 미리보기를 모의 JobMaker에서 봅니다.",
        en: "A slot's operator now sees the commissioned layout's pattern and preview in Mock JobMaker.",
      },
      {
        kind: "changed",
        date: "2026-12-15",
        ko: "모의 JobMaker: 화면을 정리했습니다. Batch 예상 노광 시간은 맨 위 띠에, 내역은 Job 카드에 두고, Batch 이름과 카세트는 글자로 보이며 오른쪽 펜으로 고칩니다. 패턴 미리보기는 윈도우 머리줄에서 엽니다.",
        en: "Mock JobMaker: a tidier screen. A Batch's estimated exposure time sits in the top band with the breakdown on the Job cards, the Batch name and cassette read as text with a pen to edit them, and the pattern preview opens from the window's header.",
      },
      {
        kind: "added",
        date: "2026-12-15",
        ko: "모의 JobMaker: 내가 올린 레이아웃에서 패턴을 가져옵니다.",
        en: "Mock JobMaker: import patterns from your own uploaded layouts.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "모의 JobMaker: 전자빔 노광 Job을 Batch와 윈도우 단위로 짜 봅니다. 카세트 그림 위에서 칩과 Job을 팝업으로 추가하고, 패턴을 윈도우에 끌어다 놓습니다.",
        en: "Mock JobMaker: rehearse e-beam exposure jobs by Batch and window. Add chips and Jobs from popups over the cassette drawing, and drag patterns into a window.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "공정 편집의 전자빔리소그래피 스텝과 공정 슬롯에서 '모의 JobMaker' 버튼으로 들어갑니다.",
        en: "A 'Mock JobMaker' button opens it from an e-beam lithography step in the flow editor and from a process slot.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "모의 JobMaker: Job이 정렬할 마커를 정합니다.",
        en: "Mock JobMaker: set the markers a Job aligns on.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "모의 JobMaker: 놓은 패턴은 100 µm 격자에 붙고, 끌어서 옮기거나 여러 개를 골라 한꺼번에 옮깁니다.",
        en: "Mock JobMaker: dropped patterns snap to a 100 µm grid, and placed ones can be dragged one at a time or picked and moved together.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "모의 JobMaker: 노광될 패턴을 미리보기로 보고 확대합니다.",
        en: "Mock JobMaker: preview the patterns that will be exposed, and zoom in.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "모의 JobMaker: Batch 전체의 예상 노광 시간을 보여 줍니다.",
        en: "Mock JobMaker: shows the estimated exposure time of the whole Batch.",
      },
      {
        kind: "added",
        date: "2026-12-14",
        ko: "공정 정보: 옛 사이트의 레시피 위키를 읽기 전용 공정 기록 화면으로 옮겼습니다.",
        en: "Process info: the old site's recipe wiki moved over as read-only process record pages.",
      },
      {
        kind: "changed",
        date: "2026-12-14",
        ko: "공정 슬롯: 날짜를 누르면 오른쪽 패널은 남은 자리까지만 보여 주고, 나머지는 슬롯 상세 페이지에서 봅니다.",
        en: "Process slots: pressing a day shows only the open seats in the side panel. Everything else is on the slot's own details page.",
      },
      {
        kind: "added",
        date: "2026-12-13",
        ko: "공정 정보: 포토리소그래피, 금속 증착, 칩 다이싱, 화학기계연마(CMP), 기타 공정 설명 글을 올렸습니다.",
        en: "Process info: descriptions for photolithography, metal deposition, chip dicing, CMP and other processes.",
      },
      {
        kind: "added",
        date: "2026-12-13",
        ko: "공정 정보: 설명 글 안에서 포토마스크 발주 양식 같은 파일을 바로 내려받습니다.",
        en: "Process info: download files such as the photomask order form right from a description.",
      },
      {
        kind: "added",
        date: "2026-12-13",
        ko: "레이아웃 디자인 규약에서 다이싱 마크 파일을 내려받습니다.",
        en: "Layout design rules: download the dicing mark file.",
      },
      {
        kind: "changed",
        date: "2026-12-13",
        ko: "금속 증착: 열 증착을 '증발 증착 (전자빔·열)' 선택지 하나로 합쳤습니다.",
        en: "Metal deposition: thermal evaporation is now part of the one 'Evaporation (e-beam or thermal)' option.",
      },
      {
        kind: "added",
        date: "2026-12-13",
        ko: "내 레이아웃: 카드 옆 버튼으로 레지스트 타입 변환을 하고, 결과는 새 레이아웃으로 남습니다. 변환 갭은 20 µm까지 넣을 수 있습니다.",
        en: "My layouts: convert a layout's resist tone from a button beside its card, and the result is kept as a new layout. The conversion gap goes up to 20 µm.",
      },
      {
        kind: "fixed",
        date: "2026-12-13",
        ko: "공정 슬롯: 정기 run으로 열린 전자빔 슬롯에도 담당자가 붙어, 담당자가 의뢰 내용을 봅니다.",
        en: "Process slots: e-beam slots placed by the standing runs now name their operator, who can read what was commissioned.",
      },
      {
        kind: "added",
        date: "2026-12-11",
        ko: "공정 정보: 식각과 화학기상증착(CVD) 설명 글을 올렸습니다.",
        en: "Process info: descriptions for etch and CVD.",
      },
      {
        kind: "changed",
        date: "2026-12-08",
        ko: "공정 정보: 설명 글의 수식을 제대로 그리고 제목을 키웠습니다. 긴 웨이퍼 다이싱 의뢰 절차는 접었다 펼칩니다.",
        en: "Process info: equations in the descriptions are typeset and headings are larger. The long wafer dicing procedure folds away.",
      },
      {
        kind: "added",
        date: "2026-12-08",
        ko: "공정 정보: 설명 글에서 다른 공정 글을 가리키는 문장을 누르면 그 글로 갑니다. 링크는 링크로 보입니다.",
        en: "Process info: a sentence pointing at another process description now links to it, and links look like links.",
      },
      {
        kind: "added",
        date: "2026-12-06",
        ko: "공정 정보: 칩 준비, 표면 세정, 레지스트 도포, 전자빔리소그래피의 자세한 설명 글을 올렸습니다.",
        en: "Process info: full descriptions for chip prep, surface cleaning, resist coating and e-beam lithography.",
      },
      {
        kind: "added",
        date: "2026-11-30",
        ko: "내 레이아웃: '노광 시간 계산'에서 빔 전류, 도즈, 레이어를 넣어 예상 노광 시간을 봅니다. PEC를 고려한 최대 시간도 함께 나옵니다.",
        en: "My layouts: 'Estimate exposure time' takes a beam current, a dose and the layers, and gives the expected time together with the maximum once PEC is allowed for.",
      },
      {
        kind: "added",
        date: "2026-11-29",
        ko: "내 공정: 예약한 공정 슬롯이 닫히면 척추에 철회된 슬롯으로 표시합니다.",
        en: "My process: a booked slot that has been closed shows on the progress spine as withdrawn.",
      },
      {
        kind: "fixed",
        date: "2026-11-28",
        ko: "표면 세정: 상온에서 하는 세정 단계는 온도를 적지 않아도 됩니다.",
        en: "Surface cleaning: a stage run at room temperature no longer asks for a temperature.",
      },
      {
        kind: "added",
        date: "2026-11-27",
        ko: "공정 편집: 왼쪽 스텝 목록과 의뢰 상세에서 아직 덜 채운 스텝을 바로 표시합니다.",
        en: "Flow editor: the step list and the commission details mark the steps that still need filling in.",
      },
      {
        kind: "added",
        date: "2026-11-27",
        ko: "레지스트 도포: 레시피에 탈수 베이크와 RF 애싱 전처리 조건이 들어가고, 레시피를 고르면 그 값이 채워집니다.",
        en: "Resist coating: a recipe now holds the dehydration bake and RF ashing pre-treatment, which fill in when the recipe is picked.",
      },
      {
        kind: "changed",
        date: "2026-11-27",
        ko: "칩 다이싱 스텝에 올린 의뢰서 파일도 저장 용량에 셉니다. 공정을 지우면 그 파일도 함께 지웁니다.",
        en: "A dicing request file attached to a chip dicing step now counts toward your storage, and goes when its flow is deleted.",
      },
      {
        kind: "fixed",
        date: "2026-11-27",
        ko: "칩 준비: 연구실이 더 이상 내놓지 않는 기판이라도 그 칩의 기판으로 그대로 보입니다.",
        en: "Chip prep: a chip's substrate still shows even after the lab stops offering it.",
      },
      {
        kind: "fixed",
        date: "2026-11-27",
        ko: "공정 항목 관리: 공정 플로우가 기판으로 쓰는 항목은 지울 수 없고, 레시피가 쓰는 보관 항목도 이름이 제대로 보입니다.",
        en: "Process items: an item a flow uses as its substrate cannot be deleted, and a retired item a recipe names shows by name.",
      },
      {
        kind: "added",
        date: "2026-11-25",
        ko: "내 공정: 공정 플로우를 만들 때 기판을 묻습니다.",
        en: "My process: a new process flow asks for its substrate.",
      },
      {
        kind: "changed",
        date: "2026-11-25",
        ko: "공정 슬롯: 달력이 슬롯이 있는 달에서 열리고, '고치기'를 누르면 그 슬롯으로 바로 갑니다.",
        en: "Process slots: the calendar opens on a month that has slots, and editing a slot lands on that slot.",
      },
      {
        kind: "added",
        date: "2026-11-24",
        ko: "정기 run 일정: 공정 관리자가 정기 run의 일정을 고쳐 저장하고, 버튼 하나로 달력에 슬롯을 다시 놓습니다.",
        en: "The standing runs: a process manager edits and saves the standing runs' schedule, and places their slots on the calendar with one button.",
      },
      {
        kind: "added",
        date: "2026-11-24",
        ko: "노광 레이어 팝업의 그림이 레이아웃에 실제로 그려진 패턴을 보여 줍니다.",
        en: "The exposure layer popup now draws the pattern the layout actually holds.",
      },
      {
        kind: "changed",
        date: "2026-11-24",
        ko: "첫 화면: 척추를 가로로 되돌리고 지금 스텝을 크게 강조합니다. 내 레이아웃과 내 공정 카드는 그림 오른쪽으로 옮겼습니다.",
        en: "Home: the progress spine runs across again with the current step enlarged, and the My layouts and My process cards sit to the right of the picture.",
      },
      {
        kind: "changed",
        date: "2026-11-24",
        ko: "관리자 메뉴: 공정 항목 관리와 계정 관리를 관리자 메뉴 하나로 모았습니다.",
        en: "Admin menu: process items and accounts now sit together under one admin menu.",
      },
      {
        kind: "added",
        date: "2026-11-24",
        ko: "공정 항목 관리: 단위를 항목으로 두고, SI 단위로 바꾸는 계수를 함께 적습니다.",
        en: "Process items: units are items of their own, each with its conversion to SI units.",
      },
      {
        kind: "changed",
        date: "2026-11-24",
        ko: "내 공정: 공정 플로우 목록을 카드로 바꾸고, CVD와 다이싱 슬롯 예약 여부를 척추 아래에 적습니다.",
        en: "My process: the flow list is now cards, with any CVD or dicing booking noted under the spine.",
      },
      {
        kind: "changed",
        date: "2026-11-24",
        ko: "레시피를 고른 뒤 레시피가 정한 값을 고치면 레시피 칸이 '기타(직접입력)'으로 바뀝니다.",
        en: "Changing a value a recipe set switches the recipe box to 'Other (type it in)'.",
      },
      {
        kind: "changed",
        date: "2026-11-24",
        ko: "공정 슬롯: 시작 시각을 없애고 날짜와 가용시간만 둡니다.",
        en: "Process slots: a slot has a day and its available time, and no start time.",
      },
      {
        kind: "added",
        date: "2026-11-24",
        ko: "식각: 마스크 두께를 넣으면 마스크가 식각을 버티는지 알려 줍니다. 마스크 타입의 기본값은 레지스트입니다.",
        en: "Etch: enter the mask thickness to see whether the mask survives the etch. The mask type starts at resist.",
      },
      {
        kind: "added",
        date: "2026-11-24",
        ko: "전자빔리소그래피: 도즈 칸 옆에 레시피의 표준 도즈를 보여 줍니다.",
        en: "E-beam lithography: the recipe's standard dose shows beside the dose box.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "공정 복제: 기존 공정 플로우를 통째로 복제합니다.",
        en: "Duplicate the flow: copy an existing process flow whole.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "공정 최종 완료: 척추를 끝까지 채우면 공정을 최종 완료할지 묻고, 공정 페이지에서 되돌릴 수 있습니다.",
        en: "Close the flow: filling the spine to the end asks whether to close the flow, and the flow's page can reopen it.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "첫 화면: 사이트 설명 페이지를 없애고, 가장 최근에 작업한 공정의 레이아웃 그림과 진행 상황을 보여 줍니다.",
        en: "Home: the page explaining the site is gone. Home shows the layout and progress of the flow you worked on last.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "표면 세정, 레지스트 도포, 화학기계연마(CMP): 단계를 한 줄 요약으로 보여 주고, 파라미터는 팝업에서 고칩니다.",
        en: "Surface cleaning, resist coating and CMP: each stage reads as a one-line summary, with its parameters edited in a popup.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "표면 세정: 세정 약품은 이름만 고르고, 시간과 온도는 레시피가 정합니다.",
        en: "Surface cleaning: a chemical is picked by name, and the recipe sets the time and temperature.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "전자빔리소그래피, 포토리소그래피: 노광 레이어를 체크박스 팝업에서 고르고, 고른 레이어가 레이아웃 어디에 있는지 그림으로 보여 줍니다.",
        en: "E-beam lithography and photolithography: exposure layers are picked in a checkbox popup that draws where the chosen layers sit on the layout.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "공정 항목 관리: 레지스트를 전자빔용과 포토용으로 나누고, 노광 스텝의 레지스트 칸에는 그 노광 방식에 맞는 레지스트만 나옵니다.",
        en: "Process items: resists are marked for e-beam or photo use, and an exposure step offers only the resists that fit it.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "식각: 마스크 타입과 하드 베이크 온도, 시간을 정합니다.",
        en: "Etch: set the mask type and the hard bake temperature and time.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "공정 항목 관리: 레지스트에 표준 하드 베이크 조건을, 박막에 하드마스크로 쓸 수 있는지를, 식각 레시피에 마스크 물질별 선택비를 적습니다.",
        en: "Process items: a resist carries its standard hard bake, a film says whether it can serve as a hard mask, and an etch recipe holds a selectivity per mask material.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "공정 항목 관리: 전자빔리소그래피와 포토리소그래피 레시피를 두고, 레시피를 고르면 스텝의 기본값이 채워집니다.",
        en: "Process items: e-beam lithography and photolithography recipes, which fill in a step's defaults when picked.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "기타 공정: 온도, 시간, 메모 칸 대신 파라미터 이름과 값을 직접 붙여 적습니다.",
        en: "Other process: instead of fixed temperature, time and note boxes, name your own parameters and give each a value.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "칩 준비와 칩 다이싱의 파라미터 메모 칸을 없앴습니다. 메모는 '이 스텝 메모'에 적습니다.",
        en: "Chip prep and chip dicing lost their parameter note box. Notes go in 'Note on this step'.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "의뢰 시 유의사항: 칩 다이싱 의뢰서 예시 파일을 내려받습니다.",
        en: "Commissioning notices: download an example chip dicing request.",
      },
      {
        kind: "changed",
        date: "2026-11-23",
        ko: "내 레이아웃: 미리보기가 정사각형 대신 레이아웃의 실제 비율로 보입니다.",
        en: "My layouts: previews keep the layout's own proportions instead of a square.",
      },
      {
        kind: "added",
        date: "2026-11-23",
        ko: "공정 슬롯: 달력 아래에 슬롯이 열린 달을 한 줄로 보여 줍니다.",
        en: "Process slots: a line under the calendar lists the months that have open slots.",
      },
      {
        kind: "fixed",
        date: "2026-11-23",
        ko: "내 레이아웃: 저장 용량 옆 레이아웃 수가 두 배로 세어지던 것을 고쳤습니다.",
        en: "My layouts: the layout count beside the storage figure no longer counts each layout twice.",
      },
      {
        kind: "fixed",
        date: "2026-11-23",
        ko: "스텝 안의 숫자와 노광 도즈에 단위를 붙였습니다.",
        en: "Figures inside a step and exposure doses now carry their units.",
      },
      {
        kind: "changed",
        date: "2026-11-22",
        ko: "공정 슬롯: 레이아웃이 규칙에 어긋나도 예약을 막지 않고 경고만 합니다.",
        en: "Process slots: a layout that breaks a rule now gets a warning rather than a refused booking.",
      },
      {
        kind: "added",
        date: "2026-11-22",
        ko: "공정 편집: 예약한 스텝의 파라미터도 고칠 수 있고, 확보한 시간이 모자라게 되면 경고합니다.",
        en: "Flow editor: a booked step's parameters can be edited, with a warning when the reserved time no longer covers them.",
      },
      {
        kind: "changed",
        date: "2026-11-22",
        ko: "다음 런으로 미루기를 의뢰 페이지로 옮겨, 닫힌 슬롯에서도 누를 수 있습니다.",
        en: "Postpone to the next run moved to the commission page, so it works on a closed slot too.",
      },
      {
        kind: "changed",
        date: "2026-11-22",
        ko: "식각: 시간만 적고, 식각 깊이와 마스크 여유는 레시피로 계산합니다.",
        en: "Etch: enter only the time, and the recipe works out the depth and the mask margin.",
      },
      {
        kind: "changed",
        date: "2026-11-22",
        ko: "전자빔리소그래피: 도즈를 여러 개 두고 도즈마다 레이어를 고릅니다. 현상 시간은 현상액 옆에 적습니다.",
        en: "E-beam lithography: a step holds several doses, each with its own layers, and the development time sits beside the developer.",
      },
      {
        kind: "changed",
        date: "2026-11-22",
        ko: "한 스텝 안에 단계를 여러 개 이어 적습니다. 표면 세정은 세정 단계, 레지스트 도포는 도포, 금속 증착은 금속층, 화학기계연마(CMP)는 슬러리와 패드 짝을 단계로 둡니다.",
        en: "A step can hold several stages in sequence: cleaning stages, coats of resist, metal layers, and slurry-and-pad pairs for CMP.",
      },
      {
        kind: "changed",
        date: "2026-11-22",
        ko: "공정 항목 관리: 레시피 탭과 물질 탭으로 나눴습니다.",
        en: "Process items: split into a recipes tab and a materials tab.",
      },
      {
        kind: "changed",
        date: "2026-11-21",
        ko: "공정 편집: 저장 버튼을 없앴습니다. 저장할 수 없는 값은 보내지 않고 '저장 보류'라고 알려 줍니다.",
        en: "Flow editor: the save button is gone. A value that cannot be saved is not sent, and the step reads 'Save held'.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "공정 편집: 입력을 멈추면 스텝을 자동으로 저장합니다.",
        en: "Flow editor: a step saves itself shortly after you stop typing.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "의뢰 시 유의사항: 장비마다 의뢰 전에 알아야 할 것을 한 페이지에 모았고, 관리자가 그 페이지에서 바로 문장을 고칩니다.",
        en: "Commissioning notices: what each machine needs before you commission, on one page that the admin edits in place.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "레이아웃 디자인 규약: 전자빔 의뢰용 레이아웃 규칙을 읽고 템플릿 GDS를 내려받습니다.",
        en: "Layout design rules: read the rules for an e-beam commission's layout and download the template GDS.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "관리자가 계정 관리에서 장비 담당자를 지정하고, 공정 슬롯에 담당자와 연락처가 보입니다.",
        en: "The admin assigns each machine's person in charge in Accounts, and process slots show who that is and how to reach them.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "공정 슬롯: 정기적으로 나가는 run은 아무도 슬롯을 열지 않아도 달력에 미리 올라 있습니다.",
        en: "Process slots: the runs that go out on a regular schedule are on the calendar without anyone opening a slot.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "공정 슬롯: 의뢰할 때 정렬 노광인지 일반 노광인지 고르고, 전자빔 로딩 한 번에 들어갈 자리가 없으면 예약을 받지 않습니다.",
        en: "Process slots: a commission says whether it is an aligned or a plain exposure, and a booking is refused when the e-beam loading has no seat left.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "공정 슬롯: 모든 구성원이 슬롯의 의뢰 제목과 의뢰자를 보고, 공정 관리자는 의뢰된 공정 플로우 전체를 보고 레이아웃을 내려받습니다.",
        en: "Process slots: every member sees each commission's title and who asked, and a process manager can open the whole commissioned flow and download its layout.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "다음 런으로 미루기: 장비 문제로 런을 못 하게 되면 의뢰받은 순서대로 다음 런으로 미룹니다.",
        en: "Postpone to the next run: when a run falls through, its commissions move to the next run in the order they came in.",
      },
      {
        kind: "changed",
        date: "2026-11-20",
        ko: "공정 슬롯: 슬롯의 시간을 '가용시간' 하나로 적고, 예약할 슬롯은 팝업에서 고릅니다.",
        en: "Process slots: a slot's time is one figure, its available time, and the slot to book is picked in a popup.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "내 공정: 의뢰한 스텝을 척추에 표시합니다.",
        en: "My process: commissioned steps are marked on the progress spine.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "다이싱한 웨이퍼 모양의 사이트 로고를 달았습니다.",
        en: "The site has its own logo, a diced wafer.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "내 공정: 공정 이름 옆에 레이아웃 이름이 보이고, 펜으로 레이아웃을 바꿉니다. 예약이 걸린 공정은 레이아웃을 바꿀 수 없습니다.",
        en: "My process: the layout's name shows beside the flow's, with a pen to change it. A flow with a booking keeps its layout.",
      },
      {
        kind: "added",
        date: "2026-11-20",
        ko: "전자빔리소그래피: 노광할 레이어와 레이어별 도즈를 고르고, 그 값으로 노광 시간을 계산합니다.",
        en: "E-beam lithography: choose the layers to write and a dose for each, and the exposure time is worked out from them.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "내 레이아웃: 큰 GDS도 올라갑니다. 파일 하나에 1 GiB까지입니다.",
        en: "My layouts: large GDS files upload now, up to 1 GiB each.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "내 레이아웃, 내 공정: 이름 옆 펜을 눌러 이름을 바꿉니다.",
        en: "My layouts and My process: rename from the pen beside the name.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "내 공정: 공정을 보관하는 대신 삭제합니다. 삭제하면 그 공정의 기록이 모두 지워집니다.",
        en: "My process: a flow is deleted rather than archived, and deleting it removes all of its records.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "내 공정: 목록에 공정마다 만든 날짜, 레이아웃, 현재 스텝과 척추 그래프로 그린 진행도를 보여 줍니다. 뒤쪽 스텝을 완료로 누르면 앞 스텝까지 모두 채워집니다.",
        en: "My process: the list shows each flow's creation date, layout, current step and a progress spine. Marking a later step done fills in every step before it.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "공정 편집: 스텝을 끌어서 순서를 바꾸고, 두 창의 너비를 조절합니다.",
        en: "Flow editor: drag steps to reorder them, and resize the two panes.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "공정 항목 관리: 항목 이름을 바꾸고 지우며, 항목 종류마다 필요한 칸을 적습니다. 레지스트의 스핀 커브와 사진, 현상액과 짝이 되는 레지스트는 펜을 눌러 고칩니다.",
        en: "Process items: rename and delete items, each kind with the fields it needs. A resist's spin curve and photo, and the resists a developer pairs with, are edited behind the pen.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "모든 선택 칸에 '기타(직접입력)'이 생겼습니다.",
        en: "Every choice box now offers 'Other (type it in)'.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "공정 편집: 스텝마다 장비가 정해 버리는 값 대신 설계자가 정하는 값을 묻습니다.",
        en: "Flow editor: each step asks for what the designer decides, not for what the equipment fixes.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "내 공정: 빈 공정에서 질문 두 개에 답하면 연구실 기본 공정 순서를 깔아 줍니다.",
        en: "My process: an empty flow can be laid out with the lab's standard sequence after two questions.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "추가는 + 아이콘, 삭제는 휴지통 아이콘으로 바꿨고, 지울 때 문구를 입력하는 대신 확인을 한 번 더 누릅니다. 다른 버튼 글자도 아이콘으로 바꿨습니다.",
        en: "Add is a + icon and delete a bin icon, and deleting asks for a second press instead of a typed phrase. Other word buttons became icons too.",
      },
      {
        kind: "added",
        date: "2026-11-19",
        ko: "식각: 레시피에 가스를 여러 개, 가스마다 유량과 함께 적습니다.",
        en: "Etch: a recipe lists several gases, each with its own flow.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "위쪽 바를 하나로 합치고, 밝은 테마와 어두운 테마를 직접 고릅니다.",
        en: "One bar across the top, and a light or dark theme of your choosing.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "내 레이아웃: 레이아웃을 가로 선반에 미리보기 카드로 늘어놓고, +를 눌러 파일을 고르면 바로 올라갑니다.",
        en: "My layouts: layouts sit on a horizontal shelf of preview cards, and picking a file from the + uploads it straight away.",
      },
      {
        kind: "changed",
        date: "2026-11-19",
        ko: "공정 슬롯: 이번 달 달력을 크게 보여 주고, 날짜를 누르면 그날의 슬롯이 옆 패널에 뜹니다.",
        en: "Process slots: this month's calendar is the page, and pressing a day shows its slots in a side panel.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "내 공정: 공정 플로우를 스텝 단위로 짭니다. 왼쪽 스텝 목록에 전체 공정이, 오른쪽에 편집 중인 스텝이 보입니다.",
        en: "My process: lay out a process flow step by step, with the whole flow in a list on the left and the step being edited on the right.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "첫 화면: 로그인하면 내 작업으로 바로 시작합니다.",
        en: "Home: signing in lands you on your own work.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "공정 편집: 스텝에 쓰는 레지스트, 용액, 박막 같은 재료를 공정 항목에서 고르고, 노광 스텝은 앞 도포 스텝의 레지스트로 시작합니다.",
        en: "Flow editor: pick a step's materials, such as resists, solutions and films, from the process items. An exposure step starts on the resist of the coating before it.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "레지스트 도포: 스핀을 여러 구간의 속도와 시간으로 나눠 적습니다.",
        en: "Resist coating: write the spin as several stages of speed and time.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "공정 편집: 전자빔 스텝을 공정 슬롯에 예약합니다. 고른 레이아웃이 슬롯 조건에 맞는지 판정하고 노광 시간을 계산합니다.",
        en: "Flow editor: book an e-beam step into a process slot. The chosen layout is checked against the slot's conditions and its exposure time is worked out.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "내 공정: 공정마다 전자빔 공정을 의뢰하는지 정합니다.",
        en: "My process: each flow says whether its e-beam work is commissioned.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "공정 정보: 공정 열한 가지를 카드로 보여 주고, 카드를 누르면 그 공정의 설명 페이지가 열립니다. 카드에 커서를 올리면 그림이 움직입니다.",
        en: "Process info: the eleven processes as cards, each opening a page of its own, with a drawing that plays under the pointer.",
      },
      {
        kind: "added",
        date: "2026-11-18",
        ko: "내 레이아웃: 레이아웃 이름을 바꾸고, 내려받을 때 그 이름을 씁니다.",
        en: "My layouts: rename a layout, and downloads take that name.",
      },
      {
        kind: "changed",
        date: "2026-11-18",
        ko: "저장 용량을 3 GiB로 늘렸습니다.",
        en: "The storage allowance is now 3 GiB.",
      },
      {
        kind: "changed",
        date: "2026-11-18",
        ko: "공정 슬롯: 전자빔, CVD, 다이싱 슬롯이 각 공정에 맞는 항목만 묻습니다.",
        en: "Process slots: e-beam, CVD and dicing slots each ask only for what fits their process.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "새 사이트를 열었습니다. 계정을 만들고 로그인, 로그아웃, 비밀번호 변경을 합니다. 비밀번호 칸에서 입력한 글자를 볼 수 있습니다.",
        en: "The new site opened. Create an account, log in and out, and change your password, with the option to show what you typed.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "계정을 만들 때 영어 이름도 적을 수 있고, 영어 화면에서는 영어 이름으로 보입니다.",
        en: "An account can carry an English name, which the English site shows.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "계정 관리: 관리자가 가입 신청을 승인하거나 반려하고, 계정을 정지하거나 삭제합니다. 삭제한 계정은 '지난 구성원'에 따로 모입니다.",
        en: "Accounts: the admin approves or declines sign-ups and suspends or deletes accounts. Deleted accounts gather under 'Past members'.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "내 레이아웃: GDS를 올리고 지우며, 레이어별 면적, 크기, 미리보기와 저장 용량을 봅니다.",
        en: "My layouts: upload and delete GDS files, and see each layout's layer areas, size, preview and your storage use.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "공정 슬롯: 열린 슬롯과 조건을 보고, 공정 관리자가 슬롯을 열고 고치고 닫습니다.",
        en: "Process slots: see the open slots and their conditions, and a process manager opens, edits and closes them.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "공정 정보: 공정 종류와 공정마다 고를 수 있는 항목을 봅니다. 레지스트는 스핀 커브를 그래프로 보여 줍니다.",
        en: "Process info: the process types and what can be picked in each, with a drawn spin curve for each resist.",
      },
      {
        kind: "added",
        date: "2026-11-17",
        ko: "공정 항목 관리: 관리자가 사이트 안에서 공정 선택지를 추가하고 보관합니다.",
        en: "Process items: the admin adds and retires process options from inside the site.",
      },
    ],
  },
];

export function currentRelease(): Release {
  const newest = RELEASES[0];
  if (newest === undefined) throw new Error("the update log has no release");
  return newest;
}

/**
 * What a reader has seen, as one string a browser can remember.
 *
 * The line count is in it because a fix adds a line without moving the version,
 * and a reader who opened the log yesterday has not seen today's fix.
 */
export function changelogStamp(release: Release = currentRelease()): string {
  return `${release.version}+${release.lines.length}`;
}
