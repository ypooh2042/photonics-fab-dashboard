# fab-dashboard 공통 규칙

모든 에이전트가 읽는 규칙의 원본이다. Codex는 이 파일을 바로 읽고, Claude는 `CLAUDE.md`를 통해 읽는다. 같은 규칙을 다른 파일에 옮겨 적지 않는다.

Next.js 16과 SQLite로 만든 포토닉스 연구실 사이트다. 화면은 `apps/web/app/(beta)`, 로직은 `apps/web/lib/beta`, API는 `apps/web/app/api/beta`에 있다. 공용 비밀번호(`/login`)와 개인 계정(`/signin`)이 앞을 막고, GDS를 읽는 FastAPI 분석기가 옆에서 돈다. 코드 이름에 남은 `beta`는 v1.0 전의 이름이고 주소에는 나오지 않는다.

## 먼저 볼 것

- **워커라면**(지시문 앞에 Task ID와 Dispatch ID가 있다) 지시서와, 지시서가 가리키는 `playbook/roles/`의 역할 파일을 읽는다.
- **소유자와 직접 대화하는 코디네이터라면** `playbook/PLAYBOOK.md`를 읽는다.
- `apps/web`을 고치기 전에 `apps/web/AGENTS.md`를 읽는다. 이 Next.js는 학습 데이터의 것과 다르다.

## 1. 라이브 데이터

**`~/fab-dashboard/data/`는 연구실이 지금 쓰는 데이터베이스와 업로드 파일이다. 사본이 없다.** 이 규칙은 다른 모든 규칙보다 앞선다. 이 PC에서는 Codex의 샌드박스가 뜨지 않으므로 이 글 말고는 막아 주는 것이 없다.

- 쓰지 않는다. 읽을 때도 반드시 `mode=ro`로 연다. `sqlite3`는 조회만 해도 파일을 만든다.
  `sqlite3 'file:<경로>/fab_dashboard.sqlite?mode=ro' 'SELECT ...'`
- 화면을 확인할 때는 검증 하네스가 만드는 빈 데이터베이스를 쓴다(5절).
- `npm run db:migrate`와 `npm run slots:place`에는 항상 `-- --db <사본>`을 붙인다. 빼면 기본 경로의 데이터베이스를 연다.
- 데이터베이스는 WAL이다. `.sqlite`만 `cp`하면 커밋된 행이 말없이 빠진다. 복사는 `VACUUM INTO`나 `.backup`으로 한다.
- `apps/web/.env.local`은 돌고 있는 사이트의 비밀값이다. 읽어서 옮기지도, 쓰지도 않는다.

## 2. 공개 저장소

커밋은 메시지 본문까지 전부 공개된다. 사람 이름, 계정, 메일, 내부 주소, 비밀값, 칩 이름, 라이브 데이터의 수치를 코드, 주석, 테스트, 문서, 커밋 메시지에 넣지 않는다. 예시가 필요하면 지어낸 값을 쓴다. `new_site_sources/`와 `docs/<공정>/`은 실제 데이터라 git 밖에 있다.

## 3. 어디서 일하는가

| 자리 | 무엇인가 |
|---|---|
| `~/orca/workspaces/fab-dashboard/KIMGROUP-fab-dashboard` | 작업 브랜치. 코디네이터가 있는 곳 |
| `~/orca/workspaces/fab-dashboard/<이름>` | 워커용 워크트리. Orca가 만든다 |
| `~/fab-dashboard` | 메인 체크아웃. **운영 사이트가 여기서 돈다** |

- **메인 체크아웃에서는 아무것도 고치거나 빌드하지 않는다.** 거기서 `next build`를 돌리면 그것이 곧 배포다. 2026-12-14에 워커가 게이트를 거기서 돌려 운영 사이트가 깨졌다.
- 메인 체크아웃에만 있는 것: `data/`, `.env`와 `.env.local`, `docs/<공정>/`(사이트가 요청마다 읽으므로 고치면 바로 반영된다), `new_site_sources/`, `services/gds-analyzer/venv`(klayout이 든 파이썬), `apps/web/public/intro/`(소개 영상과 표지. 없으면 화면에 영상 자리가 안 나온다).
- 워크트리의 `node_modules`는 `orca.yaml`이 만들 때 복사해 넣는다. 없으면 워크트리 루트에서 `scripts/setup-worktree.sh`를 돌린다.
- 병합, 푸시, 배포, 서비스 재시작, 라이브 마이그레이션은 코디네이터만 한다.
- `git stash`는 모든 워크트리가 함께 쓰는 더미다. 쓰지 말고 임시 커밋으로 대신한다.

## 4. 여섯 게이트

커밋 전에 전부 통과해야 한다. **`scripts/gates.sh`가 여섯을 순서대로 돌리고 한 줄씩 결과를 낸다.** 일부만 돌릴 때는 이름을 준다(`scripts/gates.sh tsc eslint test`). 이 PC에서는 운영 사이트와 다른 워크트리가 함께 돌므로, 스크립트가 한 번에 하나만 돌게 줄을 세운다. 기다린다고 나오면 기다린다. 안에서 돌리는 것은 이렇다.

```
npm run test:web
npm run test:web:clock                          # 같은 테스트를 900일 뒤의 시계로
npx tsc --noEmit -p apps/web
npm run typecheck:scripts
(cd apps/web && npx eslint .)                   # 종료 코드가 아니라 개수를 본다. 기준은 0
(cd apps/web && ../../node_modules/.bin/next build)
```

- 파일 하나만 돌릴 때는 `npm run test:web -- <경로>`로 한다. `npx vitest --root .`은 쓰지 않는다.
- **`npx next build`는 쓰지 않는다.** 로컬에 없으면 최신 Next를 내려받아 엉뚱한 오류를 낸다.
- 테스트에 미래 날짜를 글자로 적지 않는다. 연구실 시계(`labToday()`)에서 계산한다. 적어 둔 날짜가 지나면 아무도 안 건드린 코드가 빨개진다.
- eslint 규칙을 끄지 말고 코드의 모양을 고친다.
- prettier를 여러 파일에 돌리지 않는다. 진짜 수정이 재정렬에 묻힌다.
- `.next/types/validator.ts`의 `TS2307` 하나는 낡은 생성물이다. 무시한다.
- 게이트가 이상하게 죽으면 `playbook/gates.md`에서 증상을 먼저 찾는다.

## 5. 화면 확인

테스트가 통과해도 화면이 맞다는 뜻은 아니다. 보이는 것을 바꿨으면 `verify-fab-dashboard` 스킬로 실제 앱을 띄워 확인하고, **찍은 스크린샷을 직접 열어 본다.** 스킬은 `.claude/skills/verify-fab-dashboard/SKILL.md`에 있고 Codex에는 `.agents/skills/`로 보인다.

- 지시서가 준 포트만 쓴다. 모자라면 멈추고 묻는다.
- 8001은 운영 사이트, 8003은 분석기, 8005는 다른 사이트다. 건드리지 않는다.
- **이름으로 프로세스를 죽이지 않는다.** `pkill -f "next start"`는 운영 사이트도 죽인다. `control-fab stop`이나 pid로 끈다.
- `npm run dev`는 이 앱에서 버튼이 살아나지 않는다. 하네스를 쓴다.

## 6. 코드

- 이 저장소의 주석은 설계 기록이다. 고침이 주석을 틀리게 만들면 같은 커밋에서 주석도 고친다.
- 소유자의 결정은 주석과 `i18n.ts`에 원문 인용으로 남아 있다. 도메인 질문을 하기 전에 핵심 낱말로 먼저 `grep`한다.
- 화면 문구는 `apps/web/lib/i18n.ts`에 한국어와 영어를 같이 넣는다.
- 받은 객체를 고치지 말고 새로 만든다. 외부 입력은 zod로 검증하고 SQL은 값을 바인딩한다. 오류를 조용히 삼키지 않는다. `console.log`를 남기지 않는다.
- 새 파일은 한 가지 일만 하게 하고 800줄을 넘기지 않는다. 큰 기존 파일을 지시 없이 쪼개지 않는다.
- `db/schema.sql`은 sha256으로 얼려 있다. 스키마 변경은 `db/migrations/`의 새 파일이다. 번호는 지시서가 준다. 비는 것은 괜찮고 겹치면 거부된다.
- 새 동작에는 실패하는 테스트를 먼저 쓴다. 고침에는 그 결함을 잡는 테스트를 붙인다.
- 지시받지 않은 것을 고치지 않는다. 발견한 것은 보고에 적는다.

## 7. 커밋

- 형식은 `<타입>: <설명>`이다. 타입은 feat, fix, refactor, docs, test, chore, perf, ci이고, 화면이 바뀌는 일에는 `site:`도 쓴다. 본문에는 **왜**를 적는다.
- 연구실 사람 눈에 보이는 것을 바꾼 커밋은 같은 커밋에서 `apps/web/lib/beta/changelog.ts`에 줄을 넣는다. 화면에 나오는 말로, 한국어와 영어로 쓴다. 번호를 올리는 기준은 `docs/versioning.md`다.
- `docs/beta-design-debt.md`의 줄을 닫았으면 같은 커밋에서 머리의 토큰을 바꾼다. 규칙은 그 파일 맨 위에 있다.
- AI 서명 줄을 넣지 않는다.
