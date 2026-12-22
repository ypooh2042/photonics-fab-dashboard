# Phase 2 계획 (fab-dashboard)

> **전환의 코드 쪽은 v1.0에서 끝났다.** 구 화면·구 API·`packages/ingestion`을 지웠고
> 주소는 `/beta/x`에서 `/x`로 옮겼다. 아래에 적힌 구 파일과 `/beta` 주소는 커밋
> `85e9be6`까지의 것이다.
>
> **옛 데이터는 `data/legacy/`에 있다.** 마이그레이션 0076이 구 표면 전용 테이블
> 23개와 `chips.legacy_run_id`를 라이브 DB에서 뺐다. 행은 `data/legacy/old_site.sqlite`에,
> 업로드 폴더 넷은 그 옆에 있다. 어느 flow가 어느 옛 run에서 왔는지는 그 DB의
> `flow_of_run`이 갖고 있다. 아래에서 구 테이블을 세는 명령은 이제 그 파일에 돌린다.
> 남은 것은 연구실에 가입을 알리는 일이다.

> 이 문서는 **Phase 2만** 다룬다. Phase 1 잔여는 `docs/phase-1-tail.md`에 있다.
> 소유자가 11-30에 승인했다. 세션이 끊기면 이 문서와 `.claude/RUN-STATE.md`를 읽는다.

> **이 문서의 모든 수는 2026-12-14에 다시 쟀고, 수마다 그 수를 낸 명령이 맨 아래
> [측정](#측정)에 있다.** 적힌 수를 믿는 대신 명령을 다시 돌리는 쪽이 맞다. 열한 군데가
> 틀린 채로 오래 있었고, 그 열한 군데를 근거로 세운 계획이 같이 틀렸기 때문이다.
>
> **1번과 2번은 끝났다.** 11-30에 걸어 둔 `⛔ 1a 보류`도 같이 지웠다. 보류의 대상이던
> 초안 작업이 끝났으므로 자물쇠가 지킬 것이 없다. 태스크 #196도 같이 닫는다.

## 마이그레이션 원칙 — 공정 flow가 핵심 데이터다 (소유자, 2026-12-13)

**이 절이 아래 모든 절보다 위에 선다.** 소유자의 말이다.

> 이전에는 공정 대시보드/장비이력/의뢰슬롯 이런게 다 제각각이었고 하나하나
> 관리해주는 시스템이었잖아? 이걸 아예 공정 flow 중심으로 다 정리되는 형태로
> 변경하고 싶어. 그니까 공정 flow가 완료 처리가 되면 그게 이력으로 남아서 장비별
> 이력에도 남고, 공정 이력에서도 볼 수 있는거고, 이빔 Job을 짤 때도 의뢰된 공정 flow
> 또는 본인의 공정 flow를 불러와서 job을 짜서 할당한다던가 하는 식으로 말야. 이렇게
> 하면 관리가 편해질 것 같거든. 과제 보안사항도 지키면서 이력에는 이력만 남게 할
> 수도 있고 말이지.

**읽는 법.** 구 사이트는 대시보드·장비 이력·의뢰 슬롯이 각자 자기 테이블과 자기
관리 화면을 들고 있었다. 새 구조는 그 셋이 **공정 flow 하나에서 파생**된다.

- **이력은 만들어지는 게 아니라 완료에서 생긴다.** flow가 완료 처리되면 그것이
  이력이다. 공정 이력 화면도 장비별 이력 화면도 **그 완료 기록을 다른 축으로 본
  것**이지, 따로 관리하는 테이블이 아니다.
- **Job 빌더의 입력은 예약이 아니라 flow다.** 의뢰로 들어온 flow이거나 본인의
  flow이고, 예약은 전자가 담당자에게 도달한 경로일 뿐이다.
- **과제 보안.** 이력에는 이력만 남는다. 완료 시점의 기록이 남고 살아 있는 설계
  데이터가 이력 쪽으로 새지 않는다.
- **나중에.** 구 대시보드의 공정 사진 기능은 내 공정 플로우에 붙일 수 있다. 지금은
  아니다.

**이 원칙이 바꾸는 것은 각 절 안에 `[원칙]` 표시로 적는다.** 특히 4번(이력
마이그레이션)은 "구 행을 beta 테이블로 옮긴다"가 아니라 "구 이력은 flow가 없는
레거시 기록이므로 읽기 전용 아카이브로 둔다"로 바뀐다. 그러면 구 어휘를 beta
어휘로 매핑할 이유 자체가 사라진다.

## Context

한 Next.js 프로세스가 두 세대를 서빙한다. 구 세대 `apps/web/app/(dashboard)`, 현 세대
`apps/web/app/(beta)`. Phase 2는 **beta를 정식 사이트로 만드는 단계**다.

**구 사이트 두 기능은 코드가 멈춰 있다. 그러나 쓰이고 있다.** 마지막 기능 커밋은 job
빌더 `190ccae`(09-03), 이력 작성 경로 `28ccfbb`(09-17)로 그대로다 [M1]. 쓰임은 다르다.

- **job 빌더.** 마지막 배치 편집은 10-26이 아니라 **12-02**다. 그날 만들어진 배치 행이
  18초 뒤에 갱신됐고, 열어서 생긴 행은 `created_at = updated_at`이라 갱신분은 사람의
  손이다 [M2].
- **주간 큐는 cron이 쓴다.** `weekly_queue_weeks`가 **매주 월요일 23:05**에 한 행씩
  늘고 있고, 마지막은 12-08이다. 쓰는 것은 매시 5분의 `run-cutover-check` 하나다 [M3].
- **이력 절반은 11-13에 멈췄다.** `pipeline_stage_instances`·`chip_runs`·
  `recipe_entries`의 마지막 쓰기가 전부 `2026-11-13 01:37`이다 [M4]. **멈춘 이유는
  사람이 떠나서가 아니라 cron이 빠져서다.** crontab에 `노트 추출은 이제 on-demand`라고
  적혀 있고, 3시간마다 돌던 타이머가 편집 중인 노트를 다시 처리해서 없앴다고 적는다
  [M3]. 이 절반은 `관리자 > 자동추출 로그`의 버튼이나 `npm run ingest:update`로만
  움직인다.
- **사람이 구 표면에 들어온다.** nginx 로그가 가진 15일치(11-30~12-14) 안에서 구 페이지
  조회 **738건**, 출처 네트워크 **아홉 개**(여섯 개가 46~281건, 나머지 셋은 다섯 건
  이하), 마지막 조회 **12-10**이다 [M5]. `/chips` 452, `/recipes` 128, `/queue` 74 순이다.

**그래서 "급하지 않다"는 맞고 "아무도 안 쓴다"는 틀렸다.** 지우는 순서를 정할 때 구
표면은 비어 있는 방이 아니라 사람이 드나드는 방으로 센다.

## 소유자가 정한 것

1. **장비별 이력은 둘 다.** 정비 기록 + 그 장비를 지나간 공정 목록을 한 화면에.
2. **칩별 이력은 계획값과 실측값을 따로.** 단 `실측값을 항상 남길 필요는 없어.
   없으면 없는 대로 그냥 기록하는거야.`
3. **공정별 상세 설명은 코드에 고정.** 관리자 편집 화면도 테이블도 안 만든다.
   **구현은 이 결정의 절반만 지켰다.** 편집 화면도 테이블도 안 만든 것은 맞지만,
   본문은 코드가 아니라 박스의 마크다운 파일에 있다. 공개 저장소에 랩의 교육 자료를
   싣지 않으려고 그렇게 됐다. 1번 절에 적었다 [M26].
4. **상세 설명은 마크다운 문서로 먼저 짠다.** 소유자의 말이다 — `텍스트만으로
   소통하면 대화가 어려울것같고, 그렇다고 사이트 내용을 계속 수정 반복하는거는 너무
   토큰 낭비가 심해지고 시간이 오래걸릴 것 같아서, 마크다운 문서를 짜고 그걸로
   이야기하다가 최종 내용을 확정지으면 그걸 기반으로 사이트에 맞는 형식으로 바꾸는
   형태로 가자.`
5. **전환 방식은 4번 결과를 보고 정한다.**

### 2번이 함정을 미리 닫는다

**실측값의 공백은 `미입력` 배지를 올려서는 안 된다.** 배지는 `step-debt.ts:211,427`이
`need !== "optional"`을 센다. 같은 카운터를 실측에 쓰면 완료된 모든 스텝이 빚을 진다.
실측 칸은 `FieldNeed`를 공유하지 않는다. **침묵이 정답이다.**

## 측정이 내 짐작을 뒤집은 것 셋

**1번은 기계장치가 이미 있는 정도가 아니라 실렸다.** `StepTypeSpec.about`은
`step-registry.ts:1964`에, 열한 문단은 `i18n.ts:2702-2745`에 ko/en으로 있다. 그
위에 **긴 설명 체계가 따로 지어져 돌고 있다.** 자세한 것은 아래 1번 절에 적었다 [M26].

**3a도 반쯤 있다.** `flow_steps.actual_params`가 **이미 존재**하고 nullable이며
`StepView`·SELECT·`OPTION_REFERENCE_SOURCES`에 배선돼 있다. 라이브 32행 중 **0행**이
채워졌고 **쓰는 코드가 없다.** 마이그레이션이 필요 없다 [M25].

**2번은 포팅할 "job 파일"이 없다.** 측정: 구 기능이 **기계가 읽는 파일을 한 바이트도
안 만든다.** 산출물은 사람이 보는 preview SVG 하나(디스크 27장, 최신 09-22)이고,
**운영자가 `파라미터 요약` 화면을 읽어 장비에 손으로 입력한다** [M27]. `jbx`는 저장소에
세 번 나오지만 셋 다 장비 모델명을 적은 산문이고, 기계가 읽는 job 파일 형식을 쓰거나
읽는 코드는 0건이다 [M28]. (`cjob`은 0건이다.)

---

# 1. 공정별 상세 설명

**이 절은 끝났다. 아래는 실린 모양의 기록이다.** 1a/1b 두 단계로 나누자던 계획과 그
아래 의제 다섯은 더 이상 할 일이 아니다. 구현이 그 다섯을 전부 답하고 지나갔다 [M26].

## 실린 모양

- **긴 설명은 `i18n.ts`에 안 들어갔다.** 소유자가 쓴 마크다운이
  `docs/<타입>/step-descriptions.md`로 **박스에만** 놓이고 git에는 안 올라간다.
  공개 저장소에 랩의 교육 자료를 싣지 않으려는 결정이고, `lib/beta/step-descriptions.ts`
  머리글이 그 이유를 적는다.
- **파싱과 수식이 서버 안에 있다.** `step-description-markup.ts`가 문서를 읽고
  `step-description-math.ts`가 KaTeX를 돌린다. 캐시 열쇠는 파일의 `mtime`이라
  소유자가 Obsidian에서 저장하면 다음 요청에 바로 반영된다. `next build`가 끼지 않는다.
- **`about`은 남았고 역할이 갈렸다.** `/beta/steps/<type>`이 `spec.about` 한 문단을
  먼저 그리고 그 아래 긴 문서를 그린다. 긴 문서는 한국어 전용이라 **`about`이 영어
  독자가 읽을 수 있는 유일한 부분**이다. 페이지의 그 자리 주석이 이 분담을 적는다.
- **게이트가 생겼다.** `npm run docs:check-step-descriptions`
  (`scripts/check-step-descriptions.ts`)가 박스의 문서 전부를 파싱해 본다. 저장소에
  없는 글을 못 박는 테스트 대신 이 스크립트가 그 자리를 맡는다.
- **사진도 같이 간다.** `step-photos.ts`가 `(타입, 파일명)` 쌍으로만 열어 주고,
  경로를 이어 붙이지 않는다. 사진도 git에 없다.

## 남은 것 둘

- **문서 편수를 세는 주석이 낡았다.** `step-description-markup.ts`·
  `step-descriptions.ts`·`step-photos.ts`와 `deploy/README.md`가 아직 `여덟`이라고
  적는데 박스에는 described 타입 전부에 문서가 있다 [M26]. `steps/[type]/page.tsx`의
  같은 자리 주석은 `no count belongs here: this said seven and four through three
  publishes after that stopped being true`라고 이미 적어 뒀다. **세어서 적는 대신
  세지 않기로 한 그 결론을 나머지 자리에도 적용하는 것이 고칠 모양이다.** 이 문서도
  편수를 안 적는다.
- **`docs/step-descriptions.md`(초안 3)가 스스로를 반박한다.** 첫 줄이 `사이트는 아직
  한 줄도 바뀌지 않았습니다`인데 바뀌었다. 그 문서는 이 계획서의 범위 밖이라 안
  고쳤다.

**공개 저장소라는 점은 그대로다.** 설명 본문은 git에 없지만 이 계획서와 초안 문서는
커밋된다. **장비 실명·내부 도메인·라이브 수치**가 들어가면 안 된다.

---

# 2. 전자빔 job 기능 — 공간 쪽을 가져오고 주차 쪽을 버린다

**이 절도 대부분 끝났다. 유닛 207이 가져왔다.** 아래 표의 `beta 상태` 열은 다시
측정한 것이다 [M27]. 설계 근거는 `docs/ebeam-job-builder-spec.md`와
`db/migrations/0051_ebeam_job_builder.sql` 머리글에 있다.

| 구 기능의 반쪽 | beta 상태 (재측정) | 결론 |
|---|---|---|
| 시간 추정 (`estimateExposureTime`) | **같은 코어를 이미 쓴다.** `slot-fit.ts:541`이 `estimateExposureTimeFromCharge`를 부른다. beta 쪽이 **더 일반적**(도즈 그룹별 합) | 포팅 안 함 |
| 카세트 창 기하 (piece1/piece2, 창 A/B/D), 칩 블록, 배치 좌표 | **있다.** `ebeam_jobs.cassette_type`·`window_key`, `loading_chips.width_um`·`center_x_um`, `loading_placements.center_x_um`·`center_y_um` | **들어왔다** |
| `scan_step`과 dwell 바닥 (`computeMinPixelResolution`) | **있다.** `ebeam-jobs.ts:269`가 부르고 `ebeam_jobs.scan_step`에 적힌다. 호출부는 넷이고 그중 하나가 beta다 | **들어왔다** |
| 패턴 중복제거·레이어 합집합·슬롯 letter | **있다.** `ebeam-jobs.ts:245`의 `slotLetter`, `ebeam_batches.pattern_order` | **들어왔다** |
| 주차 모델 (동결 스냅샷, `지나간 노광 리스트`) | **beta에 주차가 없다.** `0043_slots_are_a_day.sql`이 일부러 없앴고, `ebeam_batches`는 주차 대신 `slot_id`를 든다 | **버렸다** |
| job 파일 출력 | 구 사이트에도 **없다** | 해당 없음 |

**그래서 남은 것은 구 표면 쪽을 지우는 일이지 새로 짓는 일이 아니다.** 입력은
`layout_submissions`가 아니라 flow 스텝이고(`loading_placements.flow_step_id`), 주차
대신 날짜 슬롯에 붙었다. 라이브 행은 `ebeam_batches` 1, 나머지 셋은 0이다 [M6].

## 구 표면을 지울 때까지 남는 위험 셋

- **페이지를 열면 라이브 DB에 쓴다.** `listJobs`가 활성 주차에 배치가 없으면 `Batch1`을
  자동 생성하고(`chip-layout.ts:115-131`, 쓰는 줄은 `:126`), `listExposureJobs`가
  `Job1`을 자동 생성한다. **지금 열린 주차는 `2026-12-09`이고 배치가 0개**다 [M29].
  12-02 배치가 바로 이렇게 생겼다.
- **읽기가 스냅샷을 변형한다.** 단순 열람이 `chip_layout_pattern_snapshots`를 넣거나
  지우고 슬롯 letter를 다시 매긴다. 그 파일 docblock(`:515-521`, `:592-599`,
  `:620-631`, `:707-714`)이 실제 사고 기록이고 네 자리 다 그대로다 [M27].
- **권한이 없다.** 사이트 비밀번호만 있으면 **누구나 남의 job을 고친다.** 보호는
  `window.confirm` 하나(`ChipLayoutEditor.tsx:321`). 테스트 0건.

---

## 2b. 레이아웃 변환(N형 → P형)도 가져온다 — 소유자가 12-01에 알려 줬다

`내 레이아웃으로 가져올거야 알아만 둬.` 지금 설계하지 않고 기록만 한다.

**무엇인가.** `services/gds-analyzer/app/gds.py:539`의 `convert_negative_to_positive`.
P형 레지스트로 도파로를 만들려면 주변을 노광해야 하는데 전체를 노광하면 쓰기 시간을
감당할 수 없다. 그래서 도파로를 둘러싼 폭 `isolation_gap_um`의 고리만 노광 영역으로
바꾼다. 고리는 `도형을 gap만큼 불린 것 − 원래 도형`이고 레이어마다 따로 계산하며,
고르지 않은 레이어는 그대로 통과한다. **이 랩은 gap을 보통 5 µm로 쓴다.**

**지금 어디 있나. 이것도 들어왔다.** 구 표면의 `/layout-convert` 페이지와
`lib/gds-client.ts:48`은 그대로 있고, **베타에도 생겼다**. `app/api/beta/layouts/convert`
라우트가 `lib/beta/layout-analysis.ts`를 거쳐 같은 분석기 함수를 부른다 [M28].

**걸릴 것으로 적어 뒀던 둘은 답이 났다.** gap이 너무 작으면 고리가 비어 거절하는데
(`gds.py:592`) 그 거절문이 한국어 평문인 건 그대로고, `layout-analysis.ts:291`이 그
평문과 죽은 서비스를 같은 빨간 글씨로 묶는 자리를 적어 뒀다. 변환 결과는 **새 레이아웃
행**으로 저장된다. `0050_layout_tone.sql`이 그 결정과 이유를 적는다 — 0004의
`레이아웃 행에 제약을 적지 않는다`를 여기서만 일부러 깬다, 톤은 사이트가 만들어 낸
것이라서.

**설명란과의 관계.** 레지스트 도포 설명이 이 기능을 이미 설명한다. 그 글은 이제
`docs/resist_coating/step-descriptions.md`로 박스에만 있으므로(1번 절), 가리키는 곳을
고치는 일도 저장소가 아니라 박스에서 한다.

# 3. 공정 이력 관리

## 3a. 칩별 실측값 — 칸은 있고 쓰는 코드가 없다

- `actual_params`에 **쓰는 경로**(명령 + 스키마 + 폼). **마이그레이션 불필요.**
- **위치는 완료 처리 근처.** 작업 전 계획, 작업 후 실측이 일의 순서다.
- **배지는 실측값을 안 센다.** 실측 리더가 `FieldNeed`를 안 읽는다.
- `actual_materials`는 0008이 미리 선언하고 답할 질문까지 적어 뒀다 — `계획이 안 고른
  항목을 실측이 이름 대면 무슨 뜻인가`. **이번엔 안 만든다.** 파라미터 쪽만.

**같이 메울 공백. 다만 이제는 공백이 아니라 결정이다.** `flows.ts`(**2,777줄**)가
`./audit`를 안 들여오는 것은 그대로고, 칩 생성·스텝 추가·파라미터 수정·진행 누름·완료
처리가 아무것도 audit에 안 남는 것도 그대로다 [M30]. 바뀐 것은 그 자리에 근거가
적혔다는 점이다. `flows.ts:2178`이 `No audit row, because nothing in this file writes
one. lib/beta/audit.ts is reached from the admin and account paths only, so a
designer's writes to their own flow leave no trail and this one matches its
neighbours`라고 적는다. **그러니 이 항목은 "빠뜨렸으니 메운다"가 아니라 "설계자가 자기
flow에 한 쓰기를 남길 것인가"라는 질문이다.** 소유자에게 물을 자리이고, 답이 예일 때만
일이 된다.

## 3b. 장비별 이력 — 장비라는 것이 없다

`slots`와 `equipment_owners`가 **스텝 타입 세 개**(`ebeam_litho`, `cvd`, `dicing`)로만
키가 걸려 있다. `equipment_users`는 **사람** 테이블이고 구 표면 전용이다.
`slot-step-types.ts:21-23`이 이미 초대장을 적어 뒀다 — `둘을 화해시키는 것은 나중의
마이그레이션 하나다.`

1. **`equipment` 테이블.** PE oxide와 LP oxide가 지금 `cvd` 하나를 공유하면서 실제로
   다른 장비라면 여기서 갈라진다.
2. **스텝 타입 → 장비 매핑.** `slots`에 **라이브 예약 30행**이 걸려 있다 [M6]. 가장
   조심할 부분이고 **`architect` 경유로 두세 안을 지어 보고 고른다.**
3. **`equipment_maintenance` 테이블.** 정비·교정·고장·수리.
4. **장비 페이지.** 정비 이력 + 그 장비를 지나간 칩 공정(후자는 새 저장이 아니라
   `flow_steps`를 장비 기준으로 다시 묶어 읽기).

구 사이트 선례. `recipe_events`(2행)가 **유일한 장비 수준 이벤트 마커**이고,
카테고리가 아니라 `(category, recipe_name)`으로 범위가 잡혀 있다. 같은 카테고리의
레시피가 다른 장비에서 돌 수 있기 때문이라고 `schema.sql:134-137`이 적는다.

---

# 4. 구 사이트 이력 마이그레이션 — 손실이 측정됐다

## 무엇이 있나

| 테이블 | 라이브 행 |
|---|---|
| `pipeline_stage_instances` (공정 이력 본체) | **236** |
| `recipe_entries` (레시피/장비 이력) | **186** |
| `chip_runs` | 36 |
| `chip_run_photos` (잇는 표) / `photos` (사진 자체) | 452 / **429** |
| `recipe_events` | 2 |
| 구 표면 전용 합계 | **1,945행 / 21테이블** |

행 수는 전부 [M6]이고 합계는 [M7]이다.

**합계의 정의를 적어 둔다. 적지 않으면 다음에 또 다른 수가 나온다.** 구 표면 전용은
`app/(beta)`·`lib/beta`·`components/` 어디에서도 이름이 안 나오는 테이블로 센다. 거기에
`recipe_entries`와 `layout_submissions` 둘을 더한다. 베타 쪽 유일한 언급이
스키마 테스트(`schema-catalog-delete.test.ts`, `schema-accounts.test.ts`)라서, 읽는
경로가 아니라 테이블이 있다는 확인이기 때문이다. **`equipment_users`는 뺐다. 구 표면
전용이라고 적혀 있었지만 `lib/beta/ids.ts`가 쓴다** [M7].

beta는 `flow_steps` 32, `chips` 2다. **실제 이력은 전부 구 사이트에 있다.**

## 파일은 사진과 GDS 두 덩이고, 큰 쪽은 GDS다

| 무엇 | 파일 | 크기 |
|---|---|---|
| `data/admin-photo-uploads/` (구 이력 사진) | 428 | **0.13 GB** |
| `data/gds-uploads/` (구 제출 레이아웃) | 204 | **1.45 GB** |
| 그중 사는 행이 없는 것 | 161 | **1.25 GB** |
| `data/` 전체에서 `backups/` 뺀 것 | 772 | 1.67 GB |

- 사진은 [M8], GDS는 [M9], 전체는 [M10]이다.
- **행은 429개인데 파일은 428장이다.** `photos` 한 행이 디스크에 없는 파일을 가리킨다.
  반대 방향(행 없는 파일)은 0이다 [M8]. 옮길 때 이 한 행이 어디로 가는지 정해야 한다.
- **881장이라는 수는 두 번 센 것이다.** `chip_run_photos` 452는 스테이지와 사진을 잇는
  표이고 사진 자체가 아니다. 452 + 429는 사진 수가 아니다.
- **고아 GDS가 전체 파도의 86%다.** 남는 행 없이 디스크만 차지하는 161개가 1.25 GB다.
  사는 행은 `layout_submissions`의 `gds_stored_path`·`svg_stored_path` 46개뿐이다 [M9].
  이력 마이그레이션은 이 1.25 GB를 옮길 이유가 없다.

## 손실이 어디서 나는가 (측정)

- **두 반쪽이 라이브에서 안 이어져 있다.** `recipe_entry_id`가 236행 전부 NULL,
  `recipe_entries.chip_run_id`가 186행 전부 NULL. 잇는 건 `params` 안의 자유 텍스트
  `chip` 키뿐이고 186행 중 **39행**에만 있으며 검증되지 않는다 [M13].
- **스텝 타입 어휘가 안 맞는다. 안 맞는 폭이 적혀 있던 것보다 두 배 넓다.** beta의
  `STEP_TYPES`가 그대로 받는 토큰은 `cleaning`·`resist_coating`·`dicing` 셋뿐이고
  **236행 중 72행**이다. 나머지 **164행(69%)**이 어휘 결정을 하나씩 기다린다 [M11].
  - **이름만 바뀌는 것 76행.** `e_beam_lithography`(38) → `ebeam_litho`,
    `etching`(38) → `etch`. 기계적이지만 매핑 표가 있어야 한다.
  - **대응 타입이 없는 것 73행.** `development`(32) · `delivery`(9) ·
    `completed_other`(16) · `other`(16). `custom`으로 밀어 넣을지, 타입을 늘릴지가
    소유자 질문이다.
  - **모호한 것 15행.** `deposition`이 `cvd`인지 `metal_deposition`인지 모른다.
- **`params`가 254개 키에 철자가 섞여 있다.** `current_na`(9)/`current_nA`(6)/
  `beam_current_nA`(7), `etch_time_s`(54)/`etch_time`(10)/`etch_time_h`(1) [M12].
  **기계적 매핑이 불가능하다.**
- **`params`는 `recipe_entries`의 칸이다. `pipeline_stage_instances`에는 `params`
  칸이 아예 없다** [M14]. 254개 키는 186행에서 나온 것이고 236행에서 나온 것이 아니다.
  가장 넓은 카테고리는 `recipe_categories.slug = 'cleaning_coating'`(id 5)으로,
  **46행에 서로 다른 키 102개**다 [M12]. 이 자리에 전에 `cleaning_coating 46행`이
  스텝 타입처럼 적혀 있었다. 스텝 타입이 아니라 레시피 카테고리 슬러그다.
- **`label`이 233행에 LLM이 쓴 산문으로 들어 있다** [M14]. beta엔 파라미터를 나르는
  산문 필드가 없다. **이 칸은 인용하지 않는다.** 다른 학생들의 실명이 들어 있다.
- **provenance가 beta에 아예 없다.** `pipeline_stage_instances.source_note_paths`
  203행, `recipe_entries.manually_edited` 60행 [M14].
- **`llm_confidence`는 옮길 것이 없다.** `pipeline_stage_instances`와 `recipe_entries`
  양쪽 다 **0행**이 채워져 있다. 채워진 곳은 `chip_runs` 33행뿐이다 [M14].
- **`note_ingestion_state`는 칸이 아니라 테이블이다.** 73행짜리 별도 테이블이고
  노트 경로를 키로 추출 상태를 든다. 이력 행에 붙은 provenance 칸이 아니므로 **행을
  옮기는 일과는 상관이 없다** [M14].

## 순서

1. **읽기 전용 대조표.** 위 손실을 행 수와 함께 표로. **손실 쪽은 다 측정됐다**(위
   목록과 아래 측정표). 남은 것은 164건 각각을 무엇으로 받을지 정하는 일이다.
2. **소유자에게 손실 목록을 보인다.** 여기가 5번을 정하는 자리다.
3. **사본에서만 리허설.** `VACUUM INTO`로 사본(`cp`는 WAL 때문에 행을 잃는다),
   `--db`로 사본 명시. `npm run db:migrate`는 `--db` 없으면 라이브로 떨어진다.
4. **라이브는 백업 후 단발.** 러너가 `db.backup()`으로 먼저 백업한다.

## 범위 판단

- **사진 428장(0.13 GB)과 GDS 1.45 GB는 별 파도고, 서로도 별 파도다.** 사진은 작고
  행과 거의 일대일이다. GDS는 크고 86%가 고아다. 한 파도로 묶을 이유가 없다 [M8][M9].
- **없는 값을 추측으로 채우지 않는다.** 2번 답의 규칙이 그대로 적용된다.
- **선례.** `0019_step_form_values.sql`(UPDATE 24개)이 가장 엄격한 모델이다 [M15].
  단위 변경과 모양 변경을 가르고 **쓰기 전에 라이브를 측정한 기록**을 헤더에 남겼다.
  `0042_unit_si_dimension.sql`이 타입 어휘를 새로 심은 선례다(CTE 한 개에 54행,
  `INSERT … SELECT`로 심는다) [M15].
- **`INSERT … SELECT` 선례가 없다는 말은 틀렸다. 열세 개 있다.** 그중 여럿이 바로 이력
  마이그레이션이 할 모양이다. `0023_slot_time_is_one_number.sql:101-105`가
  `slots` → 다른 모양의 `slots_new`로 행을 옮긴 뒤 원본을 지우고 이름을 바꾼다 [M16].
  **그러니 이 작업의 위험은 "선례 없는 모양"이 아니라 "어휘 결정 164건"이다.**
- 다음 마이그레이션 번호는 **0052**다. 0049·0050·0051이 들어와 있다 [M15].

---

# 5. beta 정식 전환 (4번 뒤로 미뤘다)

**소유자 결정 (2026-12-21).** 착수는 소유자가 말할 때다. 원문은 "정식 전환은 내가
말하면 시작하도록. 아직 고칠게 많다."이다. 그때까지 이 절은 계획으로만 둔다.

- **구 표면 전용 테이블과 파일은 백업한 뒤 legacy로 옮긴다.** 원문은 "옛 테이블하고
  파일 백업만 해두고 legacy로 옮겨버려"이다. 제자리에 남겨 두자던 기본값은 버렸다.
- **공유 비밀번호는 유지하고 `isAdminPath`만 좁힌다.** 기본값 그대로 승인됐다.
- **연구실 사람들에게 가입을 알리는 것은 맨 마지막이다.** 원문은 "그건 맨나중에"이다.

**좋은 소식.** 배포는 아무것도 안 바뀐다. 프로세스 하나, 포트 8001,
`WorkingDirectory` 하나. nginx도 환경변수도 유닛도 `/beta`를 모르고 `next.config.ts`에
rewrite가 없다. **전환 전체가 `apps/web` 안에서 끝난다.**

걸리는 것 넷.

1. **고칠 경로 문자열 395개 / 83개 파일.** 따옴표 다음에 바로 `/beta`가 오는 자리를
   센 것이다 [M17]. 핵심은 `page-frame.ts:96`의 `NAV`, `admin-menu.ts:96`의
   `catalogTabHref`, `session.ts`의 리다이렉트 **넷**(`:182`, `:184`, `:186`, `:192`) [M18].
   **전에 적혀 있던 `924개 / 81개 파일`은 정의가 같이 적혀 있지 않아 재현되지 않는다.**
   `/beta`라는 글자를 세면 `lib/beta/...` import 경로까지 들어와 1,141개가 되고, 그
   대부분은 고칠 것이 아니다. 그래서 세는 법을 [M17]에 적어 둔다.
2. **`/beta/login` → `/login` 충돌.** 공유 비밀번호 페이지가 거기 있고, 그 경로가
   `proxy.ts` matcher가 제외하는 유일한 페이지다(`:53-55`).
3. **`proxy.ts`가 beta 관리자를 공유 admin 비밀번호로 막기 시작한다.** 지금
   `isAdminPath`(`:18`)는 `/beta/admin/*`을 못 맞춘다. 루트로 올리면 맞는다.
4. **`app/globals.css`가 구 표면과 같이 나갈 수 없다.** Tailwind Preflight의 유일한
   출처이고 `design-system.css`가 두 자리(`:6006`, `:6216`)에서 적어 뒀다 [M24].
   **줄 번호로 찾지 말고 grep으로 찾는다.** 이 파일은 규칙이 뒤에 붙으면서 계속
   내려간다. 같은 두 자리가 `:5983`·`:6194` → `:5988`·`:6199` → `:6006`·`:6216`으로
   세 번 옮겨 적혔다. 다음에 읽는 사람은 [M24]의 grep을 돌린다.

구 표면을 지우는 경우의 발자국. 전부 재측정했다.

| 무엇 | 수 | 명령 |
|---|---|---|
| 페이지 (`app/(dashboard)`) | 23 | [M22] |
| API 라우트 (`app/api/beta` 밖 전부) | **65** | [M19] |
| `components/` 중 beta가 안 쓰는 것 | **22** (전체 25) | [M21] |
| 구 전용 `lib/*.ts` | **13개 / 4,291줄** | [M20] |
| `packages/scheduling` | 674줄 | [M23] |
| `packages/ingestion` | **1,620줄**, **매시 5분 cron**은 `run-cutover-check` | [M23][M3] |
| 구 표면 전용 행 | **1,945행 / 21테이블** | [M7] |
| 파일 | 사진 0.13 GB + GDS 1.45 GB | [M8][M9] |
| 세 번째 비밀번호 기계장치 | 전체 | — |

**구 전용 lib이 12개가 아니라 13개인 이유.** `lib/audit.ts`는 구 전용이 아니다.
`lib/beta`의 여섯 모듈이 `../audit`로 들여온다. 구 전용으로 남는 것은 `db.ts`·
`i18n.ts`·`i18n-server.ts`·`audit.ts` 넷을 뺀 나머지 열셋이다 [M20].

**`components/`는 23이 아니라 22다.** `LanguageContext`·`LayoutGridPreview`·
`WindowCanvas` 셋을 beta가 쓴다 [M21]. `WindowCanvas`는 beta job 빌더가 들어오면서
공유가 됐다. **그래서 이 수는 셀 때마다 다르다고 보는 쪽이 맞다**(추론이고 측정은
아니다). 발자국을 다시 셀 때는 [M21]을 돌린다.

**API 65개 중 beta가 부르는 것은 0개다.** `app/(beta)`와 `lib/beta`에서 `/api/beta`
밖 라우트를 가리키는 자리는 주석 두 줄뿐이다.

`ResistDoseAdmin`과 `EbeamCurrentAdmin`은 `/api/admin/resist-doses`와
`/api/admin/ebeam-currents`를 부르지만 [M19], **beta는 이 둘을 안 쓴다**. 라우트와
함께 지우면 된다. 측정은 ``grep -rl 'ResistDoseAdmin\|EbeamCurrentAdmin'
"apps/web/app/(beta)" apps/web/lib/beta``이고 양쪽 다 0건이다.

**경계가 `app/(beta)`가 아니라 `components/`를 지나간다는 것은 맞고, 위험은 반대
방향이다.** `components/` 25개 중 22개는 구 표면 전용이라 같이 지우면 되지만,
`LanguageContext`·`LayoutGridPreview`·`WindowCanvas` 셋은 beta가 쓴다. 디렉터리째
지우면 깨지는 건 그 셋이다. 라우트 그룹 단위로 지우는 계획은 `components/`를
파일 단위로 갈라야 한다.

---

## 전에 적어 둔 라이브 결함은 고쳐졌다

**`completed_other`가 생 토큰으로 찍히던 결함은 없다.** `STAGE_LABEL_KEY`가
`apps/web/components/PipelineTimeline.tsx`에서 `apps/web/lib/stage-constants.ts:36`으로
나왔고 타입이 `Record<StageType, DictKey>`라 열 타입 전부가 있어야 컴파일된다.
`i18n.ts:69`에 `stageCompletedOther` 키도 있다 [M31]. 그 파일 주석이 사고 기록을
남겼다 —
`It used to be a Record<string, DictKey> inside PipelineTimeline, so a stage type
with no entry compiled, fell through to the raw database token and shipped.`

**같은 수리가 하나 더 붙어 있다.** `CATCH_ALL_STAGE_TYPES`가 `completed_other`를
포함하게 돼서 `completed_other (2차)`로 찍히던 것도 같이 사라졌다. 타입 토큰 하나를
두 자리에서 빠뜨린 같은 모양의 결함이었다.

## 절대 규칙

- **`data/`는 라이브 연구 데이터이고 스테이징 사본이 없다.** 읽기는
  `sqlite3 'file:...?mode=ro'`만. `sqlite3`는 읽기 쿼리에도 파일을 만든다.
- **DB는 WAL.** `-wal` 없는 `cp`는 행을 잃는다. `VACUUM INTO`나 `.backup`.
- **`db/schema.sql`은 못 고친다.** sha256 `6785277e…`로 잡혀 있다. 변경은
  `db/migrations/`의 새 파일.
- **공개 저장소.** 커밋마다 실명·내부 도메인·시크릿·라이브 수치 재검사. 마이그레이션
  헤더 예시는 `0037`처럼 **모양은 랩의 것, 값은 가짜**로.
- **포트 8001은 라이브.** 검증은 다른 포트.
- **푸시는 명시 지시가 있을 때만.**
- **여섯 게이트를 커밋마다.** `test:web`, `test:web:clock`, `tsc`,
  `typecheck:scripts`, `eslint`(개수를 읽는다, 기준선 12), `next build`. 기준선은
  **146파일 / 2,779테스트**, eslint **12**다.
- **일곱째는 커밋 게이트가 아니다.** `npm run docs:check-step-descriptions`는 박스의
  설명 문서를 파싱해 보는 것이고, 그 문서들은 git에 없으므로 저장소 CI에 들어갈 수
  없다. 설명 문서를 건드린 날에만 박스에서 돈다.

## 순서

```
1  ✅ 끝남. 긴 설명 체계가 박스의 마크다운 + 서버 파싱으로 실렸다
2  ✅ 대부분 끝남 (유닛 207). 남은 것은 구 표면 쪽 제거뿐

3a actual_params 쓰기 경로 + 폼 + 배지 규칙 (+ flows.ts audit은 소유자 질문으로 분리)
3b equipment 테이블 → 매핑(architect 경유) → 정비 테이블 → 장비 페이지

4  어휘 결정 164건 확인 → 손실 목록 확인 → 사본 리허설 → 라이브 단발
   사진 0.13 GB와 GDS 1.45 GB(86% 고아)는 서로도 별 파도

5  4번 결과 보고 전환 방식 결정 → 구현
```

**3a가 첫 순서가 된다.** 마이그레이션이 필요 없어 가장 싸고, 4번이 밀어 넣을 자리를
미리 만들고, 혼자 갈 수 있다.

**4번을 5번보다 먼저.** 4번의 손실 목록이 5번을 정한다.

**2번이 급하지 않다던 근거는 반쯤 틀렸다.** 코드가 09-03부터 멈춘 것은 맞지만
`10-26 이후 아무도 안 썼다`는 틀렸다. 12-02에 배치가 편집됐고 12-10까지 사람이 구
페이지를 봤다 [M2][M5]. 이것이 2번의 순서를 바꾸지는 않는다. 어차피 beta 쪽은 들어왔고
남은 것은 제거이기 때문이다. 바꾸는 것은 **제거의 안전 조건**이다. 지우기 전에 구
표면을 쓰는 사람들에게 beta에 같은 것이 있다고 알려야 한다.

## 검증

- 항목마다 하네스로 실제 페이지를 몰고 `problems: []`와 가로 넘침 없음을 두 테마·두
  폭에서 확인한다.
- **3a의 불변량을 테스트로 못 박는다.** 실측값을 넣은 스텝과 안 넣은 스텝 둘 다에서
  **배지가 실측값을 안 센다.** 2번 답이 요구하는 유일한 불변량이다.
- 3b는 장비 페이지에서 정비 한 줄을 실제 라우트로 쓰고 읽어 되돌린다(#94 방식).
- 4는 사본에서 양쪽 행 수를 맞추고, 손실 목록의 각 항목이 그만큼만 손실인지 표본으로
  확인한다. `0043`처럼 **검증 스크립트를 마이그레이션 옆에 같이 낸다**
  (`scripts/check-slot-day-migration.ts`가 선례).

---

# 측정

**2026-12-14에 잰 것이고, 명령은 저장소 루트에서 돈다.** DB를 여는 명령은 전부
`mode=ro`다. `sqlite3`는 읽기 쿼리에도 파일을 만들기 때문에 이 URI 없이는 절대 열지
않는다. 아래에서 `$DB`는 `file:data/fab_dashboard.sqlite?mode=ro`, `$SITE`는 사이트
호스트다(공개 저장소라 여기 적지 않는다).

| 번호 | 무엇을 재는가 | 명령 |
|---|---|---|
| M1 | 구 두 기능의 마지막 기능 커밋 | `git log -1 --format='%h %ad %s' --date=short -- apps/web/lib/chip-layout.ts apps/web/components/ChipLayoutEditor.tsx` / 같은 꼴로 `-- apps/web/lib/admin-data.ts` |
| M2 | job 빌더의 마지막 쓰기와 그것이 사람의 손인지 | `sqlite3 "$DB" "SELECT created_at, updated_at, created_at=updated_at FROM chip_layout_jobs ORDER BY updated_at DESC LIMIT 6;"` |
| M3 | 주간 큐 cron의 주기와 그 cron의 정체 | `sqlite3 "$DB" "SELECT created_at FROM weekly_queue_weeks ORDER BY created_at DESC LIMIT 12;"` / `crontab -l` |
| M4 | 이력 절반이 멈춘 시각 | `sqlite3 "$DB" "SELECT MAX(updated_at) FROM pipeline_stage_instances;"` / 같은 꼴로 `chip_runs`, `recipe_entries.created_at` |
| M5 | 구 페이지를 사람이 언제까지 봤는가 | `zcat -f /var/log/nginx/access.log /var/log/nginx/access.log.1 /var/log/nginx/access.log.*.gz \| grep -E '"GET /(chips\|recipes\|queue\|submit\|chip-layout\|admin)' \| grep -F "\"https://$SITE/" \| grep -E '" (200\|304) '` 에 이어 날짜는 `\| grep -oE '\[[0-9]{2}/[A-Za-z]{3}/[0-9]{4}' \| sort -u`, 네트워크는 `\| awk '{split($1,n,"."); print n[1]"."n[2]"."n[3]}' \| sort \| uniq -c \| sort -rn`. **Referer가 사이트 자신인 요청만 센다.** 이 로그 안의 스캐너는 Referer를 안 보내서 이 한 조건이 사람과 스캐너를 가른다. 로그는 15일치만 남는다(11-30~12-14) |
| M6 | 테이블별 라이브 행 수 | `for t in $(sqlite3 "$DB" "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"); do echo "$t $(sqlite3 "$DB" "SELECT COUNT(*) FROM \"$t\";")"; done` |
| M7 | 구 표면 전용 테이블과 행 | 테이블마다 `grep -rl -F "$t" "apps/web/app/(beta)" apps/web/lib/beta apps/web/components \| wc -l`이 0인 것을 고르고, `recipe_entries`·`layout_submissions`를 더한다(베타 쪽 유일 언급이 스키마 테스트라서). 행 합은 그 21개에 대한 `SELECT COUNT(*)`의 합 |
| M8 | 구 이력 사진의 수와 크기, 행과 파일의 어긋남 | `find data/admin-photo-uploads -type f -printf '%s\n' \| awk '{s+=$1;n++} END {print n, s}'` / `sqlite3 "$DB" "SELECT resolved_path FROM photos;" \| sed 's#^'"$PWD"'/##' \| sort -u > /tmp/a` 와 `find data/admin-photo-uploads -type f \| sort -u > /tmp/b` 를 `comm -23 /tmp/a /tmp/b` 로 맞춰 본다 |
| M9 | GDS의 수와 크기, 그중 고아 | `find data/gds-uploads -type f -printf '%s\n' \| awk '{s+=$1;n++} END {print n, s}'` / 사는 행은 `sqlite3 "$DB" "SELECT gds_stored_path FROM layout_submissions WHERE gds_stored_path IS NOT NULL UNION SELECT svg_stored_path FROM layout_submissions WHERE svg_stored_path IS NOT NULL;"`, 고아는 두 목록의 `comm -23` 에 `xargs -d '\n' stat -c '%s'` |
| M10 | `data/`에서 백업을 뺀 크기 | `find data -type f -not -path 'data/backups/*' -printf '%s\n' \| awk '{s+=$1;n++} END {print n, s}'` |
| M11 | 스텝 타입 어휘가 갈리는 폭 | `sqlite3 "$DB" "SELECT CASE WHEN stage_type IN ('cleaning','resist_coating','dicing') THEN 'exact' ELSE 'needs-decision' END k, COUNT(*) FROM pipeline_stage_instances GROUP BY k;"` / 이름만 바뀌는 것은 `WHERE stage_type IN ('e_beam_lithography','etching')`, 대응 없는 것은 `IN ('development','delivery','completed_other','other')` |
| M12 | `params` 키의 수와 카테고리별 분포 | `sqlite3 "$DB" "SELECT COUNT(DISTINCT j.key) FROM recipe_entries r, json_each(r.params) j;"` / `sqlite3 "$DB" "SELECT c.slug, COUNT(DISTINCT r.id), COUNT(DISTINCT j.key) FROM recipe_categories c LEFT JOIN recipe_entries r ON r.category_id=c.id LEFT JOIN json_each(r.params) j GROUP BY c.slug;"` / 철자 변종은 `WHERE j.key IN ('current_na','current_nA','beam_current_nA','etch_time_s','etch_time','etch_time_h') GROUP BY j.key` |
| M13 | 두 반쪽을 잇는 `chip` 키가 있는 행 | `sqlite3 "$DB" "SELECT COUNT(*) FROM recipe_entries r WHERE EXISTS (SELECT 1 FROM json_each(r.params) j WHERE j.key='chip');"` |
| M14 | provenance 칸이 실제로 어디에 몇 행 있는가 | 칸 목록은 `sqlite3 "$DB" "PRAGMA table_info(pipeline_stage_instances);"` 와 `PRAGMA table_info(recipe_entries);`. 채워진 행은 `SELECT COUNT(*) FROM pipeline_stage_instances WHERE llm_confidence IS NOT NULL;` 같은 꼴로 각각. `note_ingestion_state`가 테이블이라는 것은 `PRAGMA table_info(note_ingestion_state);` 가 답한다 |
| M15 | 다음 마이그레이션 번호와 선례의 크기 | `ls db/migrations \| tail -4` / `sqlite3 "$DB" "SELECT MAX(version) FROM schema_migrations;"` / `grep -c 'UPDATE ' db/migrations/0019_step_form_values.sql` / `grep -cE "^\s*\('" db/migrations/0042_unit_si_dimension.sql` |
| M16 | `INSERT … SELECT` 선례 | `for f in db/migrations/*.sql; do n=$(tr '\n' ' ' < "$f" \| grep -oE 'INSERT[^;]{0,400}' \| grep -ciE '\bSELECT\b'); [ "$n" -gt 0 ] && echo "$f $n"; done` — 한 줄씩 보는 grep으로는 0건이 나온다. `INSERT`와 `SELECT`가 다른 줄에 있어서다 |
| M17 | 고칠 경로 문자열 | ``grep -rhoE '["'"'"'`]/beta' . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.next --exclude-dir=data \| wc -l`` / 파일 수는 같은 조건의 `grep -rlE … \| wc -l`. 비교용으로 따옴표 조건을 뺀 `grep -rho '/beta' apps/web --include=*.ts --include=*.tsx \| wc -l` 은 1,141이 나오고 그 대부분은 `lib/beta/` import다 |
| M18 | `session.ts`의 리다이렉트 | `grep -n '/beta' apps/web/lib/beta/session.ts` |
| M19 | API 라우트의 구/신 경계 | `find apps/web/app/api -name route.ts \| wc -l` / `find apps/web/app/api/beta -name route.ts \| wc -l` / beta가 밖을 부르는지는 `grep -rn -F "/api/" "apps/web/app/(beta)" apps/web/lib/beta \| grep -v '/api/beta'`, `components/` 쪽은 `grep -rn -F "/api/admin" apps/web/components` |
| M20 | 구 전용 `lib` 모듈과 줄 수 | 모듈마다 `grep -rl -E "(\"\|')(@/lib/\|\.\./\|\./)<이름>(\"\|')" apps/web/app apps/web/lib apps/web/components`로 들여오는 쪽을 전부 본다. **`lib/beta`가 `../audit`로 들여오므로 `lib/`를 요구하는 패턴으로는 놓친다.** 줄 수는 남은 열세 파일에 대한 `wc -l` |
| M21 | `components/` 중 beta가 쓰는 것 | 파일마다 `grep -rl -E "(\"\|')(@/components/\|\.\./\|\./)+<이름>(\"\|')" "apps/web/app/(beta)" apps/web/lib/beta \| wc -l` |
| M22 | 구 페이지 수 | `find "apps/web/app/(dashboard)" -name page.tsx \| wc -l` |
| M23 | 패키지 줄 수 | `find packages/ingestion -name '*.ts' -exec wc -l {} + \| tail -1` / 같은 꼴로 `packages/scheduling` |
| M24 | `globals.css` 의존을 적어 둔 두 자리 | ``grep -n 'imports `globals.css`' "apps/web/app/(beta)/design-system.css"`` |
| M25 | `actual_params`가 채워진 행 | `sqlite3 "$DB" "SELECT COUNT(*), SUM(actual_params IS NOT NULL) FROM flow_steps;"` |
| M26 | 긴 설명이 실렸다는 것 | `ls apps/web/lib/beta/step-description*.ts` / `grep -n 'DESCRIBED_STEP_TYPES' -A 14 apps/web/lib/beta/step-description-markup.ts` / 박스의 문서는 `ls docs/*/step-descriptions.md` / 낡은 편수 주석은 `grep -rn 'eight\|여덟' apps/web/lib/beta/step-description*.ts apps/web/lib/beta/step-photos.ts deploy/README.md` |
| M27 | beta job 빌더가 든 것 | `sqlite3 "$DB" "PRAGMA table_info(ebeam_jobs);"` 와 같은 꼴로 `ebeam_batches`·`loading_chips`·`loading_placements` / `grep -rn 'computeMinPixelResolution' apps/web --include=*.ts --include=*.tsx` / `grep -n 'slotLetter\|pattern_order' apps/web/lib/beta/ebeam-jobs.ts` / preview SVG는 `find data/chip-layouts -type f \| wc -l` 과 `-printf '%TY-%Tm-%Td\n'` |
| M28 | 레이아웃 변환이 beta에도 있다는 것, 그리고 job 파일이 없다는 것 | `ls apps/web/app/api/beta/layouts/convert/route.ts` / `grep -n 'isolation_gap_um' apps/web/lib/beta/layout-analysis.ts` / `grep -rino 'jbx\|cjob' . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.next` |
| M29 | 지금 열린 주차와 그 주차의 배치 수 | `sqlite3 "$DB" "SELECT week_id, status FROM weekly_queue_weeks ORDER BY created_at DESC LIMIT 3;"` / `sqlite3 "$DB" "SELECT week_id, COUNT(*) FROM chip_layout_jobs GROUP BY week_id ORDER BY week_id DESC;"` |
| M30 | `flows.ts`의 크기와 audit 자리 | `wc -l apps/web/lib/beta/flows.ts` / `grep -n 'audit' apps/web/lib/beta/flows.ts` |
| M31 | `completed_other` 결함이 고쳐졌다는 것 | `grep -n 'STAGE_LABEL_KEY' -A 12 apps/web/lib/stage-constants.ts` / `grep -n 'stageCompletedOther' apps/web/lib/i18n.ts` |

## 재지 못한 것

- **`라이브 레시피 62행`의 정체.** 1a의 근거로 적혀 있던 수인데 오늘 62인 테이블이
  없다. 문맥(카탈로그 옆)으로 보아 `step_catalog_options`이고 지금 **65행**이라고
  읽었지만, 그 수를 낸 원래 명령이 남아 있지 않아 확인하지 못했다. 1번이 끝나서
  이 수가 더 이상 아무것도 떠받치지 않으므로 본문에서는 뺐다.
- **`경로 리터럴 924개 / 81개 파일`의 정의.** 여섯 가지로 세어 봤지만 그 쌍이 나오는
  정의를 찾지 못했다. 그래서 새 정의와 새 수로 바꿨다([M17]).
