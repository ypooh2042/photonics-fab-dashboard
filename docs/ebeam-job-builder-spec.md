# e-beam Job 빌더 이식 사양

> 구 사이트 코드는 v1.0에서 지웠습니다. 이 문서가 인용하는 구 파일과 줄은 커밋 `85e9be6`에서 볼 수 있습니다.
>
> 구 사이트 `app/(dashboard)/chip-layout` 두 화면을 beta 표면으로 옮기기 위한 구현
> 브리프입니다. 소유자가 읽고 고칩니다. 고쳐진 뒤의 이 문서가 사양입니다.
> 이 문서는 손으로 씁니다. 생성 문서가 아닙니다.

## 이 도구가 무엇인가

소유자의 말입니다.

> 이빔 job 빌더는 어디까지나 이빔 노광 시에 편의성을 위해서 만들어 둔거야. 이게
> 실제 KANC 이빔 장비에서 Job 짤 때 UI랑 똑같거든. 그래서 그때 고생하지 않도록
> 미리 job 짜볼 수 있게 만들어 둔 거야.

**연습 도구입니다.** 실제 KANC JEOL 이빔 장비의 Job 설정 화면을 흉내 내서, 장비 앞에
서기 전에 Job을 미리 짜 볼 수 있게 한 것입니다. 이 한 가지 사실이 아래 모든 결정을
지배합니다. 장비에 있는 칸은 중복이어도 남습니다. 연습이 실물처럼 보여야 하기
때문입니다.

### 화면의 출처는 구 빌더뿐입니다

소유자의 말입니다.

> JEOL쪽 화면은 내가 보여줄 수가 없어. 근데 UI는 거의 같다고 보면 되니까 지금 옛
> 사이트 기능을 새 사이트 UI에 맞게 충실히 구현해서 일단 옮겨보면 좋을 것 같아. 그
> 다음에 내가 수정을 하면 되니까.

**JEOL 화면 캡처는 없고 앞으로도 없습니다.** `docs/ebeam_litho/`에는 JEOL 참조가 한
장도 없습니다. 거기 있는 사진 여덟 장은 공정 설명용이고, 같은 폴더의
`step-descriptions.md`도 공정 설명입니다. 그러므로 **화면에 관한 한 구 빌더가
존재하는 유일한 사양입니다.** 글자 그대로 베끼고, 그다음에 소유자가 고칩니다.

구현이 판단해야 할 것으로 보이는 자리를 만나면, 그 자리는 판단할 자리가 아니라 구
빌더를 다시 읽을 자리입니다. 구 빌더가 답하지 않는 자리만 소유자에게 묻습니다.

### 예외가 하나 있습니다. 카세트 창 배치

**`docs/chip_prep/cassette-windows.svg`가 카세트에 관해서는 구 빌더보다 많이
압니다.** 소유자가 2026-12-02에 알려 준 내용을 담은 그림이고, 구 빌더의 상수에 없는
창까지 그려 놓았습니다. 5절이 둘을 나란히 적습니다. **카세트 기하에서 두 자료가
어긋나면 그 그림이 맞습니다.** 구 빌더의 상수는 칩만 배치하기 때문에 좁은 것이지
틀린 것이 아닙니다.

### 어휘 규칙과, 어느 낱말이 장비 것인지 가리는 기계적인 방법

**장비의 낱말은 번역하지 않고 글자 그대로 옮깁니다.** beta의 어휘로 바꾸지 않습니다.
연습용 화면은 라벨 하나를 "개선"하는 순간 연습이 아니게 됩니다.

구 빌더에는 그 둘을 가리는 기계적인 표시가 이미 들어 있습니다.

- **사전에 없는 문자열은 장비의 낱말입니다.** `apps/web/lib/i18n.ts`를 거치지 않고
  JSX에 그대로 박혀 있습니다. `cassette: piece2`, `Window`, `window`, `current(nA)`,
  `dose(µC/cm²)`, `scan step`, `center_x (µm)`, `center_y (µm)`, `A`, `B`, `D`가
  그렇습니다.
- **사전에 있는데 로마자가 남아 있으면 그 로마자가 장비의 낱말입니다.**
  `addNewBatchLabel`은 `{ ko: "새 Batch 추가", en: "Add New Batch" }`입니다. `Batch`는
  한국어 쪽에도 로마자로 남아 있습니다. `Job`도 같습니다.
- **나머지 한국어는 화면 치장입니다.** `슬롯`, `패턴 이름`, `가로(mm)`, `이름`,
  `삭제`는 beta의 어휘를 따라도 됩니다. 단 그 칸에 들어가는 **값**은 장비 것입니다.
  열 머리글이 `슬롯`이어도 그 안의 글자는 `a`, `b`, `c`입니다.

---

## 1. 화면 두 개

### 1.1 빌더

`apps/web/app/(dashboard)/chip-layout/[equipmentUserId]/page.tsx` (18줄)은 서버
컴포넌트입니다. `getEquipmentUser(Number(equipmentUserId))`를 읽어 없으면
`notFound()`, 있으면 `ChipLayoutEditor`에 `equipmentUserId`, `equipmentUserName`,
`equipmentUserAlias`, `defaultLoadingCostMinutes` 넷을 넘깁니다. 화면의 전부는
`apps/web/components/ChipLayoutEditor.tsx` (1282줄)입니다.

들어오는 길은 하나입니다. `apps/web/components/QueueTable.tsx:174`의 장비 사용자별
링크이고, 라벨은 `jobSettingsLink` (`Job 설정`, i18n.ts:182)입니다.

사용자가 보는 순서대로 적습니다.

**머리줄** (711-771).

1. `← 노광 큐` 뒤로 링크 (711-713).
2. `h1`. `{이름} ({별명}) · e-beam Job 설정` (715-717). 뒷부분이
   `ebeamJobSettingsHeading` (i18n.ts:470)입니다.
3. `지나간 노광 리스트` 버튼 (720-725). 누르면 `GET /api/queue/weeks`를 한 번만
   읽어 주차 목록을 드롭다운으로 폅니다 (244-251). 현재 주차에는 `(현재)` 꼬리표가
   붙습니다 (745). 주차를 고르면 그 주차를 읽기 전용으로 보여주고 편집 모드를
   끕니다 (253-258).
4. `로딩 시간 설정` 버튼 (753-759). 편집 모드에서만 눌립니다.
5. `수정` / `보기 모드로` 토글 (760-769). 현재 주차를 볼 때만 그려집니다. `수정`을
   누르면 `window.confirm`이 `confirmEditModeWarning` (i18n.ts:449)을 띄웁니다.
   `장비 사용자 전용 기능입니다. 장비 사용자가 아니라면 수정하지 말아주세요!`
   확인해야 편집 모드가 켜집니다 (315-324).

**지난 주차 배너** (773-780). 지난 주차를 보고 있으면 호박색으로
`지나간 주차를 보고 있습니다 — 읽기 전용`과 `현재 주차로 돌아가기` 링크가 뜹니다.

**Batch 줄** (782-826). 가로로 한 줄입니다.

| 컨트롤 | 줄 | 하는 일 |
| --- | --- | --- |
| Batch 선택 `select` | 783-793 | 이 주차 이 사용자의 Batch 목록. 편집 모드와 무관하게 늘 쓸 수 있습니다 |
| 이름 `input` | 794-802 | `onBlur`에 이름 변경. 값이 그대로면 요청하지 않습니다 (343-353) |
| `cassette: piece1` / `cassette: piece2` `select` | 803-811 | 카세트 종류 변경 |
| `새 Batch 추가` | 812-818 | 이름 없이 POST. 서버가 `Batch{n}`을 붙입니다 |
| `Batch 삭제` | 819-825 | 확인 후 삭제. 오른쪽 끝에 붙습니다 (`ml-auto`) |

이름 입력과 카세트 선택과 두 버튼은 편집 모드에서만 활성화됩니다.

**요약 한 줄** (828-847). 예를 들어
`Batch1 총 예상 노광 시간: 3시간 20분 (범위: 2시간 10분 ~ 4시간 5분) + 로딩 시간 0시간 40분`.
`unresolvedPlacementCount`가 0보다 크면 호박색으로
`— 사라진 패턴 2개가 배치에 남아 있어 이 시간에 포함되지 않았습니다`가 붙습니다
(838-845). 시간 표기는 `formatHm` (36-41)이고 한국어는 `{h}시간 {m}분`입니다.

**본문 2열** (853-1233). 큰 화면에서 `lg:grid-cols-2`입니다.

왼쪽 열에 네 상자가 위에서 아래로 놓입니다.

1. **`칩 추가/삭제`** (857-949). 폭 입력(mm, 기본값 문자열 `"22"`, 141)과
   `mm 가로` 단위 글자, 그리고 `칩 추가 (현재 window: B)` 버튼입니다. 버튼의 괄호
   안은 지금 캔버스가 보여주는 window입니다. 목록 열은
   `색칩 | 이름 | window | 가로(mm) | center_x (µm) | 삭제`이고 (881-888), 각 행의
   값은 `onBlur` 또는 `onChange`에 바로 저장됩니다. 높이 40 (`max-h-40`)로 잘리고
   세로로 스크롤합니다.
2. **`Job 추가/삭제`** (951-1052). `Job 추가` 버튼 하나와 목록입니다. 열은
   `라디오 | 이름 | current(nA) | dose(µC/cm²) | scan step | window | 삭제`
   (965-973). 라디오가 "지금 편집 중인 Job"을 고릅니다. 라디오에는
   `disabled`가 없어 보기 모드에서도 고를 수 있습니다 (978-983). 이름은 읽기
   전용입니다. 시스템이 `Job1`, `Job2`로 붙이고 사용자가 못 고칩니다.
   current/dose/scan step 세 칸은 **어느 칸에서 빠져나오든 셋을 함께 커밋합니다**
   (455-467). 오류 메시지는 Job별로 따로 쌓입니다 (1043-1051). 한 Job을 고쳤다고
   다른 Job의 미해결 오류가 지워지지 않습니다 (145-148).
3. **`패턴 목록`** (1056-1113). 안내문이
   `노광 큐에서 불러온 패턴 목록입니다. "배치"를 누르면 Job에 배치가 추가됩니다`
   입니다 (i18n.ts:488). 열은 `슬롯 | 패턴 이름 | (손잡이) | 배치`입니다. 슬롯
   글자는 소문자 `a`, `b`, `c`이고 위치에서 파생됩니다. 편집 모드에서만 `⠿`
   손잡이가 나오고, 드래그해서 순서를 바꿉니다. 목록이 `max-h-56`으로 잘려 있어
   가장자리 28px 안에서 자동 스크롤합니다 (544-573). `배치` 버튼은 편집 모드이고
   Job이 선택돼 있어야 눌립니다.
4. **`패턴 배치 · {Job 이름}`** (1115-1164). 선택된 Job의 배치만 나옵니다. 열은
   `슬롯 | center_x (µm) | center_y (µm) | 삭제`입니다. 좌표 두 칸은 `onBlur`에
   저장합니다.

오른쪽 열은 상자 하나입니다 (1170-1231).

- 머리줄에 `cassette: piece2`와 `Window` 라벨 + window 선택 `select`가 있습니다
  (1171-1187). 이 선택은 **편집 모드와 무관하게** 늘 쓸 수 있습니다.
- `WindowCanvas` (`apps/web/components/WindowCanvas.tsx`, 200줄). 고른 window의
  실제 치수를 1mm = 12px로 그린 SVG입니다 (1191-1211).
  - 창 테두리는 중심이 (0,0)인 직사각형입니다.
  - 칩은 window 높이를 꽉 채우는 연한 파스텔 사각형이고 왼쪽 위에 이름을 씁니다.
    색은 `chipFillColor(index)` = `hsl(index*47 % 360, 55%, 94%)`입니다.
  - 배치된 패턴은 테두리만 있는 사각형 + 가운데 슬롯 글자입니다. 색은
    `jobAccentColor(Job 순번)`이고, **선택된 Job의 것만 굵은 선(0.12)과 굵은
    글자**이며 나머지는 가는 선(0.06)과 보통 글자입니다 (1180, 1189).
  - **캔버스는 이 window의 모든 Job 배치를 함께 그립니다.** 선택된 Job 것만이
    아닙니다 (128-133, 706). Job끼리 겹치는 것을 피하는 게 한 Job만 보는 것보다
    중요하기 때문입니다.
  - 자 눈금. X는 위아래 변 모두에 1mm 간격이고, 모든 눈금이 창 안쪽으로 회색 점선을
    뻗습니다. 5mm 배수와 0만 바깥쪽으로 실선과 `+5mm` 꼴 라벨을 더 답니다. Y는 왼쪽
    변에만 1mm 간격이고 안쪽으로만 뻗으며 라벨이 없습니다 (92-100).
- 캔버스 아래 오른쪽에 `Window: 18mm` (높이만) (1214-1218).
- 그 아래 안내문
  `이 창에는 이 window에 배치된 모든 Job이 함께 표시됩니다 — 선택된 Job(굵게)은 "Job1"입니다`
  (1219-1222).
- 맨 아래 파란 버튼. 편집 모드면 `전체 패턴 뷰`, 보기 모드면
  `전체 패턴 뷰 & 파라미터 요약` (1224-1230).

**전체 패턴 뷰 버튼이 두 갈래입니다** (683-703). 먼저
`POST /api/chip-layout/jobs/{id}/preview`로 SVG 파일을 만들고, **편집 모드면
`ChipLayoutPreviewModal` 오버레이**를, **보기 모드면 `/chip-layout/{사용자}/preview/{batch}`
전체 페이지**를 엽니다. 편집은 상태가 있는 작업이라 페이지를 떠나면 선택과 입력
중인 칸이 날아가므로 오버레이이고, 보기 모드는 지킬 상태가 없는 대신 파라미터
요약까지 붙으므로 전체 페이지입니다.

**로딩 시간 모달** (1246-1279). 분 단위 숫자 한 칸입니다. 안내문이 기본 로딩 시간
분값을 끼워
`로딩 횟수와 calibration 시간 등을 고려하여 ... 기본적으로 설정된 로딩 시간은 {n}분 입니다. 이 로딩 시간은 노광 큐에 반영되어 레이아웃 의뢰자들이 알 수 있게 됩니다`
라고 말합니다 (i18n.ts:508-515). `onBlur`에
`PUT /api/equipment-users/{id}/week-loading`을 보냅니다.

**편집 오버레이** (`ChipLayoutPreviewModal.tsx`, 86줄). 제목이
`{Batch 이름} · 전체 패턴 뷰`, 오른쪽에 `Window` 선택과 `닫기`입니다. Escape로도
닫힙니다. 본문은 `LayoutGridPreview`에 `showFieldGrid={false}`로 넘긴 SVG
하나뿐입니다 (82). 필드 격자 안내문은 GDS 패턴 뷰 전용이라 여기선 끕니다.

### 1.2 전체 패턴 뷰 (읽기 전용 리뷰)

`apps/web/app/(dashboard)/chip-layout/[equipmentUserId]/preview/[jobId]/page.tsx`
(22줄)이 서버에서 `getJob(Number(jobId))`을 읽고, 없으면 `notFound()`,
있으면 `ChipLayoutPreviewViewer`에 `equipmentUserId`, `jobId`, `jobName`,
`cassetteType`을 넘깁니다. **소유자가 남기라고 콕 집어 말한 화면입니다.**

`apps/web/components/ChipLayoutPreviewViewer.tsx` (227줄)이 위에서 아래로 그립니다.

1. `← 뒤로가기` (116-118). 빌더로 돌아갑니다.
2. `h1`. `{Batch 이름} · 전체 패턴 뷰` (120-122). 오른쪽에 `Window` 선택
   (123-136). 카세트 종류가 window 후보를 정합니다.
3. `LayoutGridPreview` (140). `GET /api/chip-layout/jobs/{id}/preview/{window}`가
   돌려준 SVG를 팬/줌으로 봅니다. `showFieldGrid={false}`입니다.
4. `파라미터 요약` 제목 (143).
5. `cassette piece2` 한 줄 (145-147).
6. **`슬롯 사전`** 표 (149-178). 열은 `슬롯 | 패턴 이름 | 크기 (µm)`이고,
   `{sizeX} × {sizeY}`를 천 단위 구분 쉼표로 찍습니다. **이 Batch의 어느 Job에든
   한 번이라도 배치된 패턴만** 들어갑니다 (101-112). 고를 수 있는 전체 후보가
   아닙니다. 슬롯 글자 오름차순입니다.
7. **Job 카드** 목록 (180-223). Job 하나마다 상자 하나입니다. 제목은 Job 이름,
   그 아래 한 줄이
   `window B · current 5nA · dose 350µC/cm² · scan step 8` (186-191).
   표 열은 `슬롯 | 패턴 이름 | center_x (µm) | center_y (µm)`이고 슬롯 글자
   오름차순입니다. 비면 `배치된 패턴이 없습니다.`
8. Job이 없으면 `Job이 없습니다.`

`LayoutGridPreview.tsx` (234줄)는 두 화면이 함께 씁니다. `viewBox`를 정규식으로
뜯어 다시 그리고, `react-zoom-pan-pinch`로 0.1배에서 50배까지 팬/줌하며,
`처음 위치로` 버튼과 왼쪽 아래 축척 막대를 답니다. 축척 막대는 컨테이너 실측
픽셀과 현재 배율에서 µm/px를 구해 1/2/5 × 10^n으로 내림한 눈금을 씁니다
(23-95). 이 컴포넌트는 beta에서 다시 쓸 수 있습니다.

---

## 2. 장비 어휘, 글자 그대로

**이 절이 이 문서에서 가장 중요합니다.** 아래 문자열은 번역·개선·축약 대상이
아닙니다. 그대로 찍습니다.

### 2.1 구조 낱말

| 문자열 | 어디 | 뜻 |
| --- | --- | --- |
| `Batch` | i18n.ts:473 `새 Batch 추가`, 474 `Batch 삭제` | 카세트 한 번 로딩 전체. DB 테이블 이름은 `chip_layout_jobs`지만 **화면 낱말은 Batch입니다** |
| `Job` | i18n.ts:470 `e-beam Job 설정`, 484 `Job 추가/삭제`, 485 `Job 추가`, 486 `Job이 없습니다.`, 182 `Job 설정` | (current, dose, scan step, window) 묶음 하나. 장비가 한 번에 쏘는 단위 |
| `Batch1`, `Batch2`, ... | `chip-layout.ts:138` | 자동으로 붙는 Batch 이름. `nextDefaultName(.., "Batch")` |
| `Job1`, `Job2`, ... | `chip-layout.ts:943` | 자동으로 붙는 Job 이름. **사용자가 못 고칩니다** |
| `chip1`, `chip2`, ... | `chip-layout.ts:279` | 자동으로 붙는 칩 이름. 소문자 `chip` 접두사입니다 |
| `cassette` | `ChipLayoutEditor.tsx:809, 810, 1172`, `ChipLayoutPreviewViewer.tsx:146` | 카세트 |
| `piece1`, `piece2` | 같은 줄들, `chip-layout.ts:24, 28` | 카세트 조각 두 종류. 고를 수 있는 window가 다릅니다 |
| `Window`, `window` | `ChipLayoutEditor.tsx:885, 971, 1174`, `ChipLayoutPreviewModal.tsx:59`, `ChipLayoutPreviewViewer.tsx:124, 187`, i18n.ts:480 `현재 window` | 카세트 위 창. 칩이 올라가고 패턴을 쏘는 자리 |
| `A`, `B`, `D` | `chip-layout.ts:12, 24-32` | window 글자. **코드에 `C`가 없습니다. 장비에는 있고 2″ 웨이퍼 자리입니다.** 5절을 보세요 |
| 슬롯 글자 `a`, `b`, `c`, ... | `chip-layout.ts:343-345` | `String.fromCharCode(97 + index)`. **소문자**이고 목록에서의 위치에서 파생됩니다 |

### 2.2 파라미터 낱말

| 문자열 | 어디 | 뜻 |
| --- | --- | --- |
| `current(nA)` | `ChipLayoutEditor.tsx:968` | 빔 전류 열 머리글 |
| `dose(µC/cm²)` | `ChipLayoutEditor.tsx:969` | 도즈 열 머리글. `µ`와 `²`까지 그대로입니다 |
| `scan step` | `ChipLayoutEditor.tsx:970` | 스캔 스텝 열 머리글. 6절을 보세요 |
| `center_x (µm)` | `ChipLayoutEditor.tsx:886, 934, 1124, 1141`, `ChipLayoutPreviewViewer.tsx:197` | 중심 X. **밑줄이 들어간 스네이크 표기 그대로입니다** |
| `center_y (µm)` | `ChipLayoutEditor.tsx:1125, 1149`, `ChipLayoutPreviewViewer.tsx:198` | 중심 Y |
| `current 5nA · dose 350µC/cm² · scan step 8` | `ChipLayoutPreviewViewer.tsx:186-191` | 리뷰 화면 한 줄 표기. 가운뎃점으로 잇습니다 |
| `Window: 18mm` | `ChipLayoutEditor.tsx:1216` | 캔버스 아래 높이 표기 |
| `(사라진 패턴)` | `chip-layout.ts:1050` | 패턴이 사라진 배치의 자리 표시 라벨 |

### 2.3 그대로 옮길 화면 문장

| 키 | 한국어 | 어디서 뜨나 |
| --- | --- | --- |
| `confirmEditModeWarning` | `장비 사용자 전용 기능입니다. 장비 사용자가 아니라면 수정하지 말아주세요!` | 편집 모드를 켤 때 `window.confirm` |
| `patternListHint` | `노광 큐에서 불러온 패턴 목록입니다. "배치"를 누르면 Job에 배치가 추가됩니다.` | 패턴 목록 상자 |
| `windowShowsAllJobsHint*` | `이 창에는 이 window에 배치된 모든 Job이 함께 표시됩니다 — 선택된 Job(굵게)은 "{이름}"입니다.` | 캔버스 아래 |
| `confirmDeleteExposureJobGeneric` | `Job을 삭제할까요? 배치된 패턴도 함께 삭제됩니다.` | Job 삭제 확인 |
| `confirmDeleteJobGeneric` | `job을 삭제할까요? 되돌릴 수 없습니다.` | Batch 삭제 확인 |
| `unresolvedPlacementsWarning*` | `사라진 패턴 {n}개가 배치에 남아 있어 이 시간에 포함되지 않았습니다.` | 요약 줄 |
| `loadingTimeModalHint*` | `로딩 횟수와 calibration 시간 등을 고려하여 ... 기본적으로 설정된 로딩 시간은 {n}분 입니다. ...` | 로딩 시간 모달 |

### 2.4 그대로 옮길 거절 문장

전부 `apps/web/lib/chip-layout.ts`에 있습니다. 장비 제약을 사람 말로 적은
문장이므로 beta에서도 같은 뜻을 같은 말로 돌려줍니다.

| 문장 | 줄 | 언제 |
| --- | --- | --- |
| `현재 카세트 타입에서 사용할 수 없는 window입니다` | 59 | 없는 window를 고를 때 |
| `현재 카세트 타입에 없는 window에 이미 배치된 칩/패턴이 있어 변경할 수 없습니다. 먼저 해당 배치를 옮기거나 삭제해주세요.` | 176-178 | 카세트 종류를 바꾸려는데 남은 칩/Job이 있을 때 |
| `current는 0보다 커야 합니다` | 894 | |
| `dose는 0보다 커야 합니다` | 895 | |
| `scan step은 자연수여야 합니다` | 896 | |
| `장비 스펙상 이 current/dose 조건에서 scan step은 최소 {n} 이상이어야 합니다` | 899 | 6절의 바닥 미만일 때 |
| `패턴 목록이 최신 상태와 일치하지 않습니다. 새로고침 후 다시 시도하세요.` | 579 | 순서 바꾸기 중 목록이 바뀌었을 때 |
| `이 window의 미리보기가 아직 생성되지 않았습니다` | `preview/[windowKey]/route.ts` | SVG 파일이 없을 때 (404) |

---

## 3. 조작 순서와 부르는 라우트

`apps/web/app/api/chip-layout/` 아래 **라우트 파일 13개, 핸들러 22개**입니다.
빌더가 그 바깥 라우트 둘도 부릅니다.

사용자가 하는 순서대로 적습니다.

**1단계. 페이지를 엽니다.**

- `GET /api/chip-layout/jobs?equipmentUserId={n}[&week={id}]` → `jobs/route.ts` →
  `listJobs`. 첫 Batch를 고릅니다 (`ChipLayoutEditor.tsx:186-197`).
  **읽기가 쓰기입니다.** 현재 주차에 행이 없으면 `Batch1`을 만들고 다시 읽습니다
  (`chip-layout.ts:115-130`). 지난 주차는 비어 있으면 비운 채 돌려줍니다. 과거를
  지어내지 않기 위해서입니다.
- `GET /api/equipment-users/{id}/week-loading[?week=]` → 이번 주 로딩 분값.

**2단계. Batch가 정해지면 네 가지를 함께 읽습니다** (266-274).

- `GET /api/chip-layout/jobs/{batch}/chips` → `listChips`.
- `GET /api/chip-layout/jobs/{batch}/patterns` → `listPatternCandidates`.
  **이것도 읽기가 쓰기입니다.** `chip_layout_pattern_slots`를 후보 집합에 맞춰
  정리하고 (`ensurePatternSlotsForBatch`, 522-555),
  `chip_layout_pattern_snapshots`를 거울처럼 맞춥니다 (`mirrorPatternSnapshot`,
  733-748). 주차가 닫혀 있으면 스냅샷을 **얼리고 그 뒤로는 그것만 읽습니다**
  (`getOrCreateFrozenPatternSnapshot`, 715-725).
- `GET /api/chip-layout/jobs/{batch}/exposure-jobs` → `listExposureJobs`.
  **읽기가 쓰기입니다.** 행이 없으면 기본값 Job 하나를 만듭니다 (909-919).
- `GET /api/chip-layout/jobs/{batch}/exposure-summary` →
  `computeBatchExposureSummary`.

**3단계. Job을 고르면** `GET /api/chip-layout/exposure-jobs/{job}/placements`
(276-282). 동시에 Batch의 **모든** Job 배치를 각각 읽어 캔버스용으로 합칩니다
(288-304).

**4단계. 카세트와 칩을 세웁니다.**

| 조작 | 호출 | 보내는 것 |
| --- | --- | --- |
| 카세트 종류 바꾸기 | `PATCH /api/chip-layout/jobs/{batch}` | `{cassetteType}` |
| Batch 이름 바꾸기 | 같은 라우트 | `{name}` |
| Batch 추가 | `POST /api/chip-layout/jobs` | `{equipmentUserId}` |
| Batch 삭제 | `DELETE /api/chip-layout/jobs/{batch}` | 없음 |
| 칩 추가 | `POST /api/chip-layout/jobs/{batch}/chips` | `{windowKey, widthUm}`. 늘 (0,0)에서 시작합니다 |
| 칩 고치기 | `PATCH /api/chip-layout/chips/{chip}` | `{name}`, `{windowKey}`, `{widthUm}`, `{centerXUm}` 중 바뀐 것 |
| 칩 삭제 | `DELETE /api/chip-layout/chips/{chip}` | 없음 |

**5단계. Job을 만들고 파라미터를 넣습니다.**

| 조작 | 호출 | 보내는 것 |
| --- | --- | --- |
| Job 추가 | `POST /api/chip-layout/jobs/{batch}/exposure-jobs` | **빈 본문**. 서버가 기본값을 채웁니다 |
| current/dose/scan step | `PATCH /api/chip-layout/exposure-jobs/{job}` | **셋을 항상 함께** `{currentNa, doseUcCm2, scanStep}` |
| window 바꾸기 | 같은 라우트 | `{windowKey}` |
| Job 삭제 | `DELETE /api/chip-layout/exposure-jobs/{job}` | 없음. 배치도 같이 지웁니다 |

세 칸을 함께 보내는 이유는 **최소 scan step이 current와 dose에 함께 걸려 있기**
때문입니다. 하나씩 커밋하면 아직 저장 안 된 형제 칸의 옛 값으로 검증하게 됩니다
(`ChipLayoutEditor.tsx:179, 455-467`).

**6단계. 패턴을 배치합니다.**

| 조작 | 호출 | 보내는 것 |
| --- | --- | --- |
| 슬롯 순서 바꾸기 | `POST /api/chip-layout/jobs/{batch}/patterns/reorder` | `{patternKeys: [...]}` 현재 집합의 순열이어야 합니다 |
| `배치` 누르기 | `POST /api/chip-layout/exposure-jobs/{job}/placements` | `{patternKey, centerXUm: 0, centerYUm: 0}` |
| 좌표 고치기 | `PATCH /api/chip-layout/placement-instances/{instance}` | `{centerXUm}` 또는 `{centerYUm}` |
| 배치 삭제 | `DELETE /api/chip-layout/placement-instances/{instance}` | 없음 |

배치/수정/삭제마다 `exposure-summary`를 다시 읽습니다.

**7단계. 전체 패턴 뷰.**

- `POST /api/chip-layout/jobs/{batch}/preview` → `generateJobPreviewSvgs`.
  **카세트의 window마다 SVG 파일 하나를 디스크에 씁니다.** 경로는
  `data/chip-layouts/svg/job-{batchId}-{window}.svg`
  (`chip-layout.ts:1234-1238`). 지금 카세트에 없는 window의 묵은 파일은
  지웁니다.
- `GET /api/chip-layout/jobs/{batch}/preview/{window}` → 그 파일을
  `{svg: "..."}`로 돌려줍니다. 없으면 404입니다.

**부르지 않는 핸들러가 하나 있습니다.** `GET /api/chip-layout/jobs/{jobId}`
(`jobs/[jobId]/route.ts`)는 화면에서 호출하는 곳이 없습니다. 리뷰 페이지는
서버에서 `getJob`을 직접 부릅니다. 이식할 때 옮길 필요가 없습니다.

---

## 4. 데이터

여섯 테이블입니다. `db/schema.sql:273-382`.
행 수는 2026-12-13에 라이브 DB를 읽기 전용으로 읽은 값입니다.

```
sqlite3 'file:data/fab_dashboard.sqlite?mode=ro' 'SELECT COUNT(*) FROM ...'
```

| 테이블 | schema.sql | 라이브 행 수 | 무엇을 담나 | 누가 쓰나 |
| --- | --- | --- | --- | --- |
| `chip_layout_jobs` | 273 | 13 | **Batch**. 화면 낱말과 테이블 이름이 어긋난 유일한 자리입니다. `equipment_user_id`, `week_id`, `name`, `cassette_type`, `display_order` | 빌더의 Batch 줄. `listJobs`가 읽으면서도 만듭니다 |
| `chip_layout_chips` | 290 | 22 | 창 안에 놓인 칩. **높이는 늘 window 전체**라서 `center_y`가 없고 `width_um`과 `center_x_um`만 사용자 것입니다 | 빌더의 `칩 추가/삭제` |
| `chip_layout_exposure_jobs` | 309 | 34 | **Job**. `current_na`, `dose_uc_cm2`, `scan_step`, `window_key`. `window_key`가 배치가 아니라 **여기** 있습니다. 한 Job은 창 하나에 한 번에 쏘기 때문입니다 | 빌더의 `Job 추가/삭제`. `listExposureJobs`가 읽으면서도 만듭니다 |
| `chip_layout_pattern_slots` | 329 | 147 | Batch 안 패턴의 `slot_index`. 글자 `a`/`b`/`c`는 저장하지 않고 인덱스에서 파생합니다. `UNIQUE(batch_id, pattern_key)` | 드래그 순서 바꾸기. `listPatternCandidates`가 읽으면서도 정리합니다 |
| `chip_layout_placement_instances` | 346 | 55 | 배치 하나. `exposure_job_id`, `pattern_key`, `center_x_um`, `center_y_um`. **`pattern_key`에 유일성 제약이 없습니다.** 같은 패턴을 한 Job 안에서도 여러 번 놓을 수 있습니다 | 패턴 목록의 `배치` 버튼과 패턴 배치 표 |
| `chip_layout_pattern_snapshots` | 363 | 126 | 닫힌 주차의 패턴 후보 동결본. 라벨·크기·면적·SVG 경로·그리드 경계·layer/datatype까지 | 어느 화면도 직접 쓰지 않습니다. 패턴을 읽을 때 따라 써집니다 |

**라이브 `piece1` Batch는 0건입니다.** 13건이 전부 `piece2`입니다. piece1의 기하는
코드에 있지만 실제로 쓰인 적이 없다는 뜻이므로, 이식본의 piece1 경로는 **실측
근거가 없는 자리**입니다.

**`pattern_key`는 외래 키가 아닙니다.** 매번 이번 주 큐에서 다시 계산하는
결정적 문자열입니다. 꼴은 `{레이아웃이름}::L{layer}D{datatype}`이고
(`chip-layout.ts:496`), 표시 라벨은 `{레이아웃이름}_layer{layer}[.{datatype}]`
입니다 (497). 같은 이름의 제출 여러 건은 한 후보로 합치고 레이어는 합집합을
씁니다 (449-510).

**패턴이 사라진 배치가 남을 수 있습니다.** 그래서 요약이
`unresolvedPlacementCount`를 따로 셉니다 (1146-1185). 읽기 경로는 그것을 지우지
않습니다. 예전에 한 번 평범한 페이지 열람이 진짜 배치를 지운 적이 있어서, 정리는
제출이 실제로 줄어드는 조작에서만 명시적으로 부릅니다 (620-655, 810-824).

---

## 5. 카세트 기하

### 5.1 장비의 실제 창 배치

`docs/chip_prep/cassette-windows.svg`입니다. 소유자가 2026-12-02에 알려 준
내용입니다. 창은 **왼쪽 위에서 시계 방향으로 A·B·C·D**라서 윗줄이 A·B, 아랫줄이
D·C입니다.

| 카세트 | A (왼쪽 위) | B (오른쪽 위) | C (오른쪽 아래) | D (왼쪽 아래) |
| --- | --- | --- | --- | --- |
| 카세트 1 (`piece1`) | 칩 8mm | 칩 18mm | 2″ 웨이퍼 | 2″ 웨이퍼 |
| 카세트 2 (`piece2`) | 칩 28mm | 칩 18mm | 2″ 웨이퍼 | 칩 18mm |

칩 창은 모두 폭 50mm입니다. **오른쪽 열(B·C)만 OM으로 얼라인할 수 있습니다.** 칩
창 중에서 OM 얼라인이 되는 것은 **B 하나뿐**이라는 뜻입니다. 18mm 창에는 22mm 칩
두 장이 창 위아래로 걸쳐 앉습니다.

그림의 주석은 치수 출처를 `apps/web/lib/chip-layout.ts:23-33`의 `CASSETTE_WINDOWS`로
바르게 적고 있습니다. 이 자리에 원래 "주석이 없는 경로를 인용한다"는 지적이 있었는데,
`e9c3d98`이 이미 고쳤으므로 틀린 지적이었습니다 (유닛 207 발견, 2026-12-14).

이식본에서는 치수가 `apps/web/lib/beta/cassette.ts`의 `SEATS` 한 군데로 모였고, 그림의
주석도 그걸 가리킵니다. 칩 창은 거기서 파생되므로, **자리 넷이 카세트마다 다 있고
그중 어느 것이 웨이퍼냐만 다릅니다.** `C`가 없는 게 아니라 `C`가 웨이퍼라는 뜻입니다.

### 5.2 구 빌더가 아는 창

**하드코딩이고 두 곳에 중복돼 있습니다.** 칩을 놓을 수 있는 창만 들어 있습니다.
웨이퍼 자리인 `C`는 없고, `piece1`의 `D`도 웨이퍼라서 없습니다.

| 카세트 | window | 폭 | 높이 |
| --- | --- | --- | --- |
| `piece1` | `A` | 50mm (50000µm) | **8mm** (8000µm) |
| `piece1` | `B` | 50mm | 18mm |
| `piece2` | `A` | 50mm | **28mm** (28000µm) |
| `piece2` | `B` | 50mm | 18mm |
| `piece2` | `D` | 50mm | 18mm |

5.1의 표와 맞습니다. 좁을 뿐 어긋나지 않습니다. 모든 창의 원점은 가운데 (0,0)
입니다.

- `apps/web/lib/chip-layout.ts:23-33` (`CASSETTE_WINDOWS`)
- `apps/web/components/ChipLayoutEditor.tsx:18-28` (같은 이름, 같은 값)

**서버 쪽(`lib/chip-layout.ts`)이 정본입니다.** 두 가지 이유입니다. 거절을 내리는
쪽이고 (`validateWindowKey`, 57-60), 미리보기 SVG를 그리는 쪽입니다
(`generateJobPreviewSvgs`, 1312-1404). 클라이언트 복사본은 캔버스를 그리고
`select` 후보를 채우는 데만 씁니다. **이식본은 이 표를 한 군데에만 둡니다.**

기본 window도 두 곳에 중복입니다. `piece2`는 `B`, `piece1`은 첫 창인 `A`입니다
(`chip-layout.ts:40-43`, `ChipLayoutEditor.tsx:31-34`,
`ChipLayoutPreviewViewer.tsx:16-18`).

**세 가지를 같이 적어 둡니다.**

1. **코드의 글자는 연속하지 않습니다.** piece2는 `A`, `B`, `D`입니다. 인덱스에서
   글자를 만들면 틀립니다. 빠진 `C`는 번호가 비어서가 아니라 웨이퍼 자리라서
   빠진 것입니다.
2. **`A`는 카세트마다 다른 창입니다.** piece1에서 8mm, piece2에서 28mm입니다.
   글자가 창을 가리키지 않습니다. (카세트, 글자) 쌍이 가리킵니다. `D`도 마찬가지로
   piece2에서는 18mm 칩 창이고 piece1에서는 웨이퍼입니다.
3. **미리보기 SVG도 자기 여백 상수를 따로 듭니다.** 위아래 4mm, 왼쪽 10mm,
   오른쪽 3mm (`chip-layout.ts:1242-1250`). 캔버스 쪽 여백은 3.5mm와 바깥 3mm
   입니다 (`WindowCanvas.tsx:33-34`). 둘은 서로 다른 그림이고, 같게 맞추지
   않습니다.

---

## 6. scan step 칸

### 측정한 사실

라이브 `chip_layout_exposure_jobs` **34행 전부**가
`computeMinPixelResolution`이 내는 바닥값과 **정확히 같습니다.** 미만 0건, 초과
0건입니다. 2026-12-13에 읽기 전용으로 읽어 재계산했습니다. 라이브
`weekly_schedule_settings`의 `min_dwell_ns`는 8, `dwell_margin_ratio`는 0.2이고,
`stepUnitNm`은 설정에 없는 코드 기본값 0.5입니다.

`packages/scheduling/src/resolution.ts:29-45`는 순수 함수입니다.

```
requiredDwellNs = minDwellNs * (1 + dwellMarginRatio)
areaMinNm2      = requiredDwellNs * currentNa / (0.01 * doseUcCm2)
stepSize        = ceil( sqrt(areaMinNm2) / stepUnitNm )
```

### 그래서 칸을 빼지 않습니다

**빼지 않습니다.** 소유자의 목적 문장이 이 결정을 끝냅니다. 장비에 그 칸이 있으니
연습에도 있습니다. 34행이 전부 바닥값이라는 사실은 "칸이 쓸모없다"가 아니라
**"사람들이 늘 바닥값을 넣는다"**는 뜻이고, 이식본이 할 일은 그 계산을 대신해 주는
것이지 칸을 없애는 것이 아닙니다.

### 구 화면이 이 칸으로 하는 일

- **기본값을 준다.** 새 Job은 `5nA / 350µC/cm² / 8`로 태어납니다
  (`chip-layout.ts:904-906`). 그 조합의 바닥값이 8입니다.
- **바닥 미만을 거절한다.** `validateExposureJobInput` (893-901)이 자연수인지
  보고, 바닥값 미만이면
  `장비 스펙상 이 current/dose 조건에서 scan step은 최소 {n} 이상이어야 합니다`로
  막습니다.
- **채워 넣지는 않는다.** 구 화면은 바닥값을 계산해 칸에 미리 적어 주지
  **않습니다.** 사용자가 직접 넣고 틀리면 거절당합니다. 34행이 전부 바닥값인
  것은 사람이 매번 계산해서 맞춘 결과입니다.

### 이식본이 할 일

**바닥값을 미리 채우지 않습니다. 바닥값을 옆에 띄우고, 그 아래를 거절합니다.**
사용자가 더 큰 값을 넣는 것은 막지 않습니다. 장비에서 더 성긴 스텝으로 쏘는 것은
정당하기 때문입니다.

이 절은 원래 미리 채우라고 적혀 있었고, 2026-12-14에 뒤집었다. 윗 문단의 논증은
**칸을 빼지 말라**는 주장이지 **칸을 채우라**는 주장이 아니다. 둘은 다른 말인데 한
문단 안에서 미끄러졌다. 채우는 쪽의 실제 비용은 이렇다. 바닥값은 current와 dose가
움직이면 같이 움직이므로, 다시 채워 넣는다는 것은 **사람이 일부러 적어 넣은 값을
지운다**는 뜻이다. 유닛 207이 `scanStep 40`이 바닥값 8 아래서 정상 저장되는 것을
측정했으니, 바닥값보다 큰 값은 사람이 고르는 실제 값이다. 그걸 dose 한 번 건드렸다고
8로 되돌리면 안 된다.

대신 바닥값을 **보여 준다.** Job마다 자기 `minScanStep`을 들고 다니고,
아직 저장 안 된 (current, dose) 쌍은 `scan_step_floor` 명령이 답한다. 적힌 값이
바닥값 아래면 **제출 전에** 그 자리에서 말해 준다. 구 화면은 거절당하고 나서야
숫자를 알려줬으므로, 이쪽이 구 화면보다 더 알려주면서 아무것도 덮어쓰지 않는다.

**추천 Job 생성은 바닥값을 적어 넣는다.** 새로 만드는 Job에는 지울 사람의 값이
없으므로 위의 이유가 닿지 않는다. 만든 뒤에는 사람이 고치는 칸이고, 추천은 그
Job을 다시 건드리지 않는다.

---

## 7. beta에 이미 있는 것

**다시 만들지 말고 가져다 씁니다.**

### `estimateExposureTimeFromCharge`는 beta가 이미 부릅니다

`apps/web/lib/beta/slot-fit.ts:1`에서 `@fab-dashboard/scheduling/fcfs`를
수입합니다. **덮는 것.** 면적과 도즈의 곱의 합(전하)과 전류에서 노광 시간을
계산합니다. 계산값과 상한값을 함께 냅니다.

**덮지 않는 것.** 구 빌더의 `computeBatchExposureSummary`는
`estimateExposureTime`(전하가 아니라 면적·도즈·전류를 따로 받는 쪽)을 쓰고,
calibration과 레이어당 비용을 설정에서 읽어 더합니다
(`chip-layout.ts:1146-1185`). **Batch 합계를 그대로 옮기려면 그 차이를 메워야
합니다.**

**2026-12-14, 그 차이는 메우지 않고 다시 셈했습니다.** 위 문단의 "beta 쪽
`reserveExposure`에는 그 두 더하기가 없습니다"는 이제 틀렸습니다.
`estimateExposureTimeFromCharge`가 그 둘을 품고 있고, beta는 설정이 아니라 코드에
120초·30초로 들고 있습니다(구 화면의 `weekly_schedule_settings`는 오늘 2.0분·30.0초
이므로 상수는 같고 세는 단위만 다릅니다). 다른 것은 **무엇마다 세느냐**입니다.

| 화면 | 고정 보정 | 항목당 30초 |
| --- | --- | --- |
| 이빔 스텝과 예약 `reserveExposure` | 스텝 하나마다 한 번 | 노광하는 도즈마다 (도즈 하나가 Job 하나) |
| beta Batch 합계 `reserveExposedJobs` | Batch 하나마다 한 번 | 노광하는 Job마다 |
| 구 빌더 `computeBatchExposureSummary` | 배치 인스턴스마다 | 배치 인스턴스마다 |

소유자 기준은 가운데 줄이고, 첫 줄은 2026-12-22에 같은 기준으로 맞췄습니다
(그 전에는 레이어마다 30초였습니다). `노광은 Batch 단위로 되는거고`, 그리고 시간이 느는
것은 `여러 Job이 있는 경우에 그 사이사이에 cal 시간이 들어가서`입니다. 구 빌더는
Job이 아니라 배치를 세므로 소유자 기준으로는 틀렸고, 이 유닛은 그 파일을 건드리지
않았습니다. 같은 Batch에서 두 숫자가 얼마나 벌어지는지는 커밋 메시지에 있습니다.

### `checkLayoutFit`은 레이아웃 하나당 규칙 셋을 냅니다

`apps/web/lib/beta/slot-fit.ts:446`. 순수 함수이고, 올릴 때 저장해 둔 레이어별
면적과 바운딩 박스, 그리고 예약한 전자빔 스텝이 정렬 노광인지만 읽습니다.

| 규칙 | 묻는 것 |
| --- | --- |
| `marker_layer` | 정렬 노광인데 정렬 마커 레이어가 하나라도 있나 (일반 노광에는 묻지 않음) |
| `pattern_extent` | 패턴의 긴 변이 정해진 정사각형 안에 드나 |
| `pattern_centre` | 패턴 중심이 원점 근처인가 (허용 0.1mm) |

**통과한 규칙도 전부 돌려줍니다.** 셋 중 둘을 고친 사람이 고친 둘을 보고 싶어하기
때문입니다. 마커가 어디에 있는지는 묻지 않습니다. 정렬 노광 스텝이 마크 중심을
직접 적습니다.

**덮지 않는 것.** 창 안에서 칩끼리, 패턴끼리 겹치는지는 묻지 않습니다. 좌표를 전혀
다루지 않습니다. 빌더가 필요로 하는 "이 창의 이 자리에 놓을 수 있나"에는 답이
없습니다.

### `reserveExposure`는 beta의 용량이 시간임을 보여줍니다

`apps/web/lib/beta/slot-fit.ts:526`. 슬롯이 예약하는 것은 **분**입니다. 상한값을
올림해서 잡습니다. 중간값을 잡으면 예약의 절반이 창을 넘기기 때문입니다. 전류는
슬롯의 것이고 스텝이 적은 것이 아닙니다.

**빌더에 주는 뜻이 큽니다.** beta의 슬롯은 자리가 아니라 시간을 나눠 줍니다.
빌더는 반대로 **공간**을 다룹니다. 어느 창의 어느 좌표에 무엇이 놓였는지가
전부입니다. 두 모형은 겹치지 않으므로, 빌더를 슬롯 용량 모형 안에 끼워 넣으려는
시도는 처음부터 접습니다.

### `loading-seats.ts`는 자리를 세지만 누가 어느 자리인지는 적지 않습니다

`apps/web/lib/beta/loading-seats.ts`. `SEATS_PER_LOADING = 4`이고, 정렬 노광은 한
로딩에 2자리, 일반 노광은 4자리입니다. 한 종류의 자리가 다른 종류의 부분집합이라
`a ≤ 2N`과 `a + p ≤ 4N` 두 부등식이 **가능성 그 자체**이고 매칭이 필요 없습니다
(파일 머리 주석 21-33).

**일부러 칩과 자리의 짝을 기록하지 않습니다** (33번째 줄,
`there is no matching in this file on purpose`). 로딩 몇 번에 몇 개가 들어가는지만
압니다.

**빌더가 필요로 하는 것은 정확히 그 짝입니다.** 어느 칩이 어느 창의 어느 좌표에
있고, 어느 Job이 그것을 쏘는가. **자리 세기와 배치는 서로를 대신하지 못합니다.**
둘 다 있어야 합니다.

자리 수의 근거는 소유자의 문장입니다 (`exposure-alignment.ts:141-142`).

> 정렬 노광 칩 2칸은 일반 노광 칩도 들어갈 수 있음. 즉, 정렬 노광 칩은 로딩당
> 최대 2개, 일반 노광 칩은 1로딩당 최대 4개임.

**정렬 2칸과 창 `B`가 맞아떨어집니다.** 5.1에 따르면 OM 얼라인이 되는 칩 창은 `B`
하나이고, 18mm 창 하나에 22mm 칩 두 장이 앉습니다. 둘을 이은 것은 **추론입니다.**
어디에도 적혀 있지 않습니다.

**전체 4칸과 창의 대응은 추론조차 안 됩니다.** piece2의 칩 창은 셋이고 창마다 두
장이면 여섯입니다. piece1의 `A`는 높이 8mm라 22mm 칩이 아예 안 들어갑니다.

**소유자가 12-13에 닫았습니다. 대응시키지 않습니다.**

> 로딩당 4자리라는건 그냥 의뢰 시 조건이고, 직접사용하는 경우엔 칩 사이즈 맞춰서
> 32mm나 8mm 윈도우를 쓸 수도 있으니까 열어두는거야.

4는 **의뢰를 받을 때 거는 조건**이지 장비의 기하가 아닙니다. 직접 쓰는 사람은 칩
크기에 맞는 창을 고릅니다. piece1의 8mm 창도 32mm 창도 고를 수 있는 자리로 남습니다.
**빌더는 창을 자리 수로 제한하지 않습니다.** 의뢰 경로가 세는 4와 빌더가 고르는 창은
서로 다른 것을 말하며, 둘을 잇는 표는 만들지 않습니다.

---

## 8. beta에 대응물이 전혀 없는 것

**구현의 실제 작업이 여기 있습니다.**

1. **카세트와 window.** beta 전체에 `cassette`도 `window_key`도 없습니다. 검색해
   나오는 것은 공정 사진(`step-photos.ts`)과 설명 문서와 CSS뿐입니다. 창의 기하,
   창 고르기, 창별 그림이 전부 새로 짭니다. 기하의 출처는 5절 두 자료뿐이고,
   그중 `docs/chip_prep/cassette-windows.svg`가 더 넓습니다.
2. **좌표.** beta는 µm 좌표를 저장하는 테이블이 없습니다. 레이아웃의 바운딩 박스는
   올릴 때 측정한 값이지 사람이 놓은 자리가 아닙니다. `center_x_um` /
   `center_y_um`에 해당하는 것이 없습니다.
3. **창 캔버스.** `WindowCanvas.tsx`에 대응하는 beta 컴포넌트가 없습니다. 자
   눈금 규칙(X는 위아래 1mm 간격에 5mm 배수만 바깥 실선과 라벨, Y는 왼쪽 안쪽만)
   까지 포함해 새로 짭니다. `LayoutGridPreview.tsx`는 beta에서도 쓸 수 있지만, 그건
   팬/줌/축척 막대이지 배치 편집기가 아닙니다.
4. **scan step.** `computeMinPixelResolution`을 beta는 아무 데서도 부르지
   않습니다. 수입하는 곳은 구 사이트 셋
   (`lib/chip-layout.ts`, `app/(dashboard)/submit/page.tsx`,
   `app/(dashboard)/queue/[id]/page.tsx`)과 자기 테스트뿐입니다. beta의
   `ebeam_litho` 스텝 파라미터는 `exposures`(도즈별 레이어), `beamCurrentNa`,
   `developS`이고 **scan step이 없습니다** (`step-registry.ts:2130-2153`).
5. **슬롯 글자 a/b/c.** 패턴에 사람이 읽을 짧은 이름을 붙이고 그것을 끌어서 순서를
   바꾸는 개념이 beta에 없습니다.
6. **같은 패턴을 여러 번 놓기.** beta의 노광 그룹은 (도즈, 레이어들) 묶음이지
   "같은 패턴 세 번"이 아닙니다.
7. **Job 단위.** (current, dose, scan step, window) 하나로 묶인 "한 번 쏘는 단위"가
   beta에 없습니다. 스텝은 전류 하나에 도즈 여럿입니다. 빌더는 Job 여럿이고 각
   Job이 전류와 도즈를 하나씩 듭니다. **모양이 뒤집혀 있습니다.**
8. **전체 패턴 뷰 SVG 생성.** 디스크에 창별 파일을 쓰고 읽는 경로
   (`data/chip-layouts/svg/`)가 beta에 없습니다. 원본 GDS SVG에서 레이어 그룹
   하나를 정규식으로 뜯어 평행이동해 붙이는 `extractTranslatedPatternShape`
   (`chip-layout.ts:1209-1232`)도 없습니다. **이 파일들이 DB 밖의 상태입니다.**

   **즉석에서 그립니다. 파일로 두지 않습니다.** 이건 소유자 결정이 아니라 이
   저장소가 이미 배운 것입니다. 디스크의 바이트를 아무도 안 세면 레이아웃 수의
   두 배가 뜨고(#126), 할당량 밖으로 새고(0047), 공정이 지워져도 남습니다.
   창별 SVG는 패턴과 창에서 언제든 다시 나오는 **파생물**이므로, 아무도 세지
   않아도 되는 유일한 모양은 저장하지 않는 것입니다.
9. **읽기가 쓰기인 자리 넷.** `listJobs`, `listExposureJobs`,
   `ensurePatternSlotsForBatch`, `mirrorPatternSnapshot` / 동결. GET이 행을
   만듭니다. beta는 이런 모양이 없습니다.

   **가져가지 않습니다.** GET이 행을 만들면 같은 화면을 두 번 그린 것만으로 행이
   둘이 되고, 그 중복은 쓴 사람이 아무것도 안 했는데 생깁니다. beta에 이 모양이
   없는 것은 공백이 아니라 beta가 옳은 자리입니다. 치르는 값은 "Batch가 없는
   화면"과 "Job이 없는 Batch"의 빈 상태를 화면이 직접 그리는 일이고, 그건 싸고
   또 더 낫습니다.

---

## 9. 이미 기록된 설계 결정

**적되 다시 다투지 않습니다.**

### Job은 슬롯이 아니라 사람의 것입니다

```
ebeam_jobs(id, owner_user_id FK, slot_id FK nullable, name, cassette_type, ...)
```

소유자가 본인 공정은 의뢰 슬롯에 넣지 않는다고 했습니다.

> 이게 본인이 직접 공정하는 경우엔 의뢰 슬롯에 따로 넣지 않잖아?

슬롯에 매달면 본인 공정 경로가 예외가 됩니다. 그래서 `slot_id`는 nullable이고
주인은 `owner_user_id`입니다.

### 배치는 `flow_step_id`를 가리킵니다. `booking_id`가 아닙니다

```
loading_placements(id, job_id FK, flow_step_id FK, window_key, center_x_um, center_y_um, ...)
```

공정 flow 스텝 하나가 칩과 레이아웃과 노광 레이어와 도즈를 한꺼번에
풀어 줍니다. 한 flow가 이빔 스텝을 둘 들 수도 있습니다. `docs/phase-2-plan.md`
맨 위의 소유자 원칙을 따릅니다. **공정 flow가 핵심 데이터이고 나머지가 거기서
파생됩니다.** 같은 문서의 문장입니다.

> Job 빌더의 입력은 예약이 아니라 flow다. 의뢰로 들어온 flow이거나 본인의
> flow이고, 예약은 전자가 담당자에게 도달한 경로일 뿐이다.

### 들어오는 길이 둘, 빌더는 하나

공정 flow 편집 화면의 이빔 스텝(본인 공정 경로)과 슬롯의 보유 목록(의뢰 경로)
입니다. 앞의 것은 소유자가 먼저 제안했습니다.

> 이를테면 공정 플로우 편집 페이지에서 짠다던지?

두 자리 모두 들어갈 때 추천 Job을 생성할지 팝업으로 묻습니다 (#333, #336). 생성하면
적혀 있는 도즈, 빔 전류, 노광 레이어와 칩 크기로 새 Batch를 만들고, 이미 있는
Batch는 건드리지 않습니다.
배치 규칙은 `lib/beta/recommended-loading.ts`가 소유자의 말과 함께 들고 있습니다.

### 편집 권한은 Job 주인에게만 있습니다

그래서 `SlotRunner`에 쓰기 권한을 더할 필요가 없습니다. `equipment_owners`는
권한을 주지 않습니다. 그 마이그레이션이 직접 그렇게 적고 있습니다
(`db/migrations/0024_equipment_owners.sql`,
`THIS TABLE GRANTS NOTHING`). 이름만 주고 자격은 주지 않으므로 문지기로
쓰자는 안은 기각됐습니다.

### 테이블 여섯이 넷이 됩니다. 그건 저장 얘기뿐입니다

`chip_layout_*` 여섯이 `ebeam_batches`, `ebeam_jobs`, `loading_chips`,
`loading_placements` 넷이 됩니다. **화면 어휘는 그 뺄셈과 무관하게 글자 그대로
옮깁니다.** 그 낱말들은 장비의 것이기 때문입니다. 여섯이 줄어드는 것은
`chip_layout_pattern_slots`와 `chip_layout_pattern_snapshots`가 flow에서
파생되기 때문이지, 화면에서 슬롯 글자나 패턴 목록이 사라져서가 아닙니다.

**이 절은 원래 "둘이 된다"고 적혀 있었고, 2026-12-14에 넷으로 고쳤다.** 둘로는
표현할 수 없는 것이 있었다. 위 두 스케치는 `ebeam_jobs` 한 줄에 Batch의 속성
(`owner_user_id`, `slot_id`, `cassette_type`)을 싣고 `loading_placements` 줄에
`window_key`를 싣는데, 10번의 4항은 창이 배치가 아니라 Job의 것이라고 못 박는다.
테이블이 둘이면 Job 행 자체가 없으므로 창을 배치마다 들게 할 수밖에 없고, 그러면
**한 Job이 창 두 개에 동시에 쓰는, 물리적으로 불가능한 배열을 표현할 수 있게 된다.**
이 절 자신의 산수도 넷을 가리킨다. 여섯에서 둘을 빼면 넷이다. (유닛 207 발견)

아래 두 스케치의 **결정은 그대로다.** Job은 사람의 것이고 배치는 `flow_step_id`를
가리킨다. 바뀐 건 그 칸들이 앉는 줄이다. `owner_user_id`·`slot_id`·`cassette_type`은
`ebeam_batches`로, `window_key`는 `ebeam_jobs`로 갔고, `loading_placements`는 창을
들지 않는다. 실제 모양은 `db/migrations/0051_ebeam_job_builder.sql`이 주석과 함께
들고 있다.

---

## 10. 구현이 틀리기 쉬운 자리

1. **`A`는 카세트마다 다른 창이고, 글자는 연속하지 않습니다.** piece1의 A는 8mm,
   piece2의 A는 28mm입니다. 코드에 `C`가 없는 것은 번호가 빈 게 아니라 거기가
   웨이퍼 자리이기 때문입니다 (5.1). window 글자를 인덱스에서 만들거나 A/B/C로
   적으면 연습이 거짓말을 합니다. (카세트, 글자) 쌍만이 창을 가리킵니다.
2. **scan step 칸은 남고, 미리 채우지는 않습니다.** 34행 전부가 바닥값이라는
   측정이 칸을 빼라는 근거처럼 보입니다. 아닙니다. 장비에 있는 칸이므로 남습니다.
   그렇다고 채우지도 않습니다. 바닥값은 current·dose를 따라 움직이므로 다시 채우는
   것은 사람이 적어 넣은 값을 지우는 일입니다 (6). 바닥값은 옆에 띄우고, 그 아래는
   제출 전에 알려준 뒤 서버가 거절합니다.
3. **슬롯 글자는 위치에서 파생되고 배치 행에 없습니다.** 순서를 바꾸면
   `slot_index`만 다시 쓰고, 배치의 표시 글자는 다음 읽기에서 저절로 따라옵니다.
   글자를 배치 행에 저장하면 순서 바꾸기가 깨집니다. a/b/c를 beta의 번호 체계로
   바꿔도 깨집니다.
4. **`window_key`는 Job에 있지 배치에 있지 않습니다.** 한 Job은 창 하나에 한 번에
   씁니다. 배치마다 창을 들게 하면 물리적으로 불가능한 Job을 표현할 수 있게
   됩니다.
5. **캔버스는 그 창의 모든 Job을 함께 그립니다.** 선택된 Job만 그리면 Job끼리
   겹치는 것을 사용자가 볼 수 없습니다. 선택 표시는 선 굵기와 글자 굵기로
   합니다.
6. **current/dose/scan step은 함께 커밋합니다.** 하나씩 보내면 아직 저장 안 된
   형제 칸의 옛 값으로 바닥값을 검증하게 됩니다.
7. **GET 넷이 행을 만듭니다.** 그 동작을 가져갈지 말지 정하지 않으면, 이식본은
   "Batch가 자동으로 생기지 않아 빈 화면"이거나 "목록을 볼 때마다 Job이 하나씩
   늘어나는" 둘 중 하나가 됩니다.
