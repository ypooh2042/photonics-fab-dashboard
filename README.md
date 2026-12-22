# fab-dashboard

포토닉스 연구실의 칩 공정을 관리하는 내부 웹사이트입니다. 칩마다 공정 플로우를 짜고, 장비 슬롯을 예약하고, 레이아웃과 전자빔 노광 Job을 준비하고, 장비 사용 이력과 실측값을 남깁니다.

## 구성

```
apps/web/               Next.js 16 App Router 웹앱
packages/scheduling/    전자빔 노광 시간과 최소 해상도 계산
services/gds-analyzer/  GDS를 읽는 Python/FastAPI 사이드카 (독립 venv)
db/schema.sql           고정된 최초 스키마. 바꿀 때는 db/migrations/에 파일을 더합니다
deploy/                 nginx, systemd 설정과 배포 절차
scripts/                마이그레이션과 데이터 도구
docs/                   설계 문서
playbook/               에이전트에게 일을 나눠 맡기는 절차와 역할별 지시문
```

코드를 고치기 전에 [AGENTS.md](AGENTS.md)(체크아웃, 게이트, 라이브 데이터 규칙)와 [apps/web/AGENTS.md](apps/web/AGENTS.md)(Next.js 버전 주의)를 먼저 읽으세요.

## 화면과 코드의 이름

사이트 주소는 `/chips`, `/slots`처럼 바로 시작합니다. v1.0 전에는 `/beta` 아래에 있었고, 옛 주소는 `apps/web/next.config.ts`가 새 주소로 넘깁니다. 코드 폴더 `app/(beta)`와 `lib/beta`, API 주소 `/api/beta`는 그때 이름을 그대로 씁니다. 사람이 보는 주소가 아니어서 옮기지 않았습니다.

## 로그인

두 겹입니다. 연구실 공용 비밀번호(`/login`, `apps/web/proxy.ts`)가 사이트 전체를 막고, 그 안에서 사람마다 자기 계정으로 로그인합니다(`/signin`, `apps/web/lib/beta/session.ts`). 관리자 화면은 계정의 사이트 관리자 권한으로 열립니다.

## 시작하기

```bash
npm install
cp .env.example apps/web/.env.local
npx tsx scripts/hash-password.ts '<비밀번호>'      # 나온 해시를 .env.local에 넣습니다
npm run db:migrate -- --db <데이터베이스 파일>
npm run dev
```

`.env.local`에 해시를 넣을 때 `$`를 전부 `\$`로 바꾸세요. 그대로 두면 Next.js가 변수로 읽어 로그인이 조용히 실패합니다.

| 변수 | 용도 |
|------|------|
| `DB_PATH` | SQLite 파일 경로. 업로드 파일도 이 폴더 아래에 놓입니다 |
| `VIEWER_PASSWORD_HASH`, `ADMIN_PASSWORD_HASH` | 공용 비밀번호의 bcrypt 해시. 둘 중 어느 쪽으로도 들어오고 권한 차이는 없습니다 |
| `SESSION_SECRET` | 공용 비밀번호 쿠키의 서명 키 |
| `GDS_ANALYZER_URL` | GDS 사이드카 주소 (기본 `http://127.0.0.1:8003`) |
| `PORT` | 웹앱 포트 |
| `COOKIE_SECURE` | HTTPS로 서비스할 때 `true` |

GDS 사이드카는 따로 띄웁니다.

```bash
cd services/gds-analyzer
python3 -m venv venv && venv/bin/pip install -r requirements.txt
./run.sh
```

## 검사와 배포

커밋 전 여섯 게이트는 [AGENTS.md](AGENTS.md), 배포 절차는 [deploy/README.md](deploy/README.md), 버전 번호를 올리는 기준은 [docs/versioning.md](docs/versioning.md)에 있습니다.
