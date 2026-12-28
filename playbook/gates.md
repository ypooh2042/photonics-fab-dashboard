# 게이트가 이상하게 죽을 때

명령은 `AGENTS.md` 4절에 있다. 이 파일은 증상으로 찾아 보는 곳이다. 여기 적힌 것은 전부 이 저장소에서 실제로 재서 확인한 것이다.

## 증상으로 찾기

| 보이는 것 | 원인 | 할 일 |
|---|---|---|
| `Cannot find package 'jsdom'` 같은 import 오류, `../../node_modules/.bin/next: No such file` | 워크트리에 `node_modules`가 없다 | `scripts/setup-worktree.sh` |
| `Expected workStore to be initialized`, 죽는 페이지가 돌릴 때마다 다르다 | Next가 두 벌 올라왔다 | 아래 "Next 두 벌" |
| 같은 오류인데 죽는 페이지가 늘 같다 | 그 페이지가 미리 그리는 중에 요청 전용 API를 부른다 | 자기 diff를 본다 |
| `next build`가 최신 Next를 내려받고 static export에서 죽는다 | `npx next build`를 썼다 | 게이트에 적힌 경로로 부른다 |
| `.next/types/validator.ts`의 `TS2307` 하나 | 낡은 생성물 | 무시한다 |
| 새 워크트리에서 tsc만 `link-preview.png`의 `TS2307` 하나로 빨갛다 | 그림의 타입을 알려 주는 `next-env.d.ts`는 git 밖이고 첫 빌드가 만든다 | `scripts/gates.sh build`를 한 번 돌린 뒤 tsc를 다시 돌린다 |
| 어제까지 초록이던 테스트가 아무도 안 건드렸는데 빨갛다 | 테스트에 적힌 미래 날짜가 지났다 | 아래 "날짜 폭탄" |
| `control-fab start --build`가 `serve/node_modules/.bin/next: No such file`로 죽는다 | 워크트리 루트에 캐시만 든 `node_modules`가 있다 | 그 폴더 안을 보고 `.vite`뿐이면 지운 뒤 `scripts/setup-worktree.sh` |
| prettier 뒤에 diff가 수백 줄이다 | 여러 파일에 prettier를 돌렸다 | 되돌리고 손으로 고친다 |

## Next 두 벌

Node는 모듈을 경로로 구분한다. 같은 파일이라도 두 경로로 읽히면 두 번 올라오고, 한쪽이 연 요청 저장소를 다른 쪽이 못 본다. 그래서 **`next` 실행 파일과 앱이 쓰는 `next`가 같은 `node_modules`에서 나와야 한다.**

- 자기 `node_modules`가 있는 워크트리는 반드시 자기 것을 부른다: `apps/web`에서 `../../node_modules/.bin/next build`. 다른 체크아웃의 실행 파일을 절대 경로로 부르면 두 벌이 된다.
- 2026-12-14에 이 증상을 쟀다. 같은 트리, 같은 명령에서 두 번째 `node_modules`가 있으면 73개 페이지 중 두세 개가 매번 다르게 죽고, 치우면 전부 통과했다. 버전 차이는 아니었다. 두 사본은 같은 파일(같은 inode)이었다.
- **예전 규칙과 방향이 반대다.** 2026-12-23 전의 워커는 체크아웃 안쪽(`.claude/worktrees/`)에 살아서 위쪽의 패키지를 찾았고, 그래서 설치가 금지였다. Orca의 워크트리는 바깥에 나란히 있어 위에서 찾을 것이 없으므로 자기 설치가 있어야 한다. 옛 기록에서 "워크트리에 설치하지 말 것"을 만나면 이 이야기다.

## 메인 체크아웃에서 돌리면 안 되는 이유

`next build`는 `.next`를 갈아 끼운다. 운영 서비스가 바로 그 폴더에서 파일을 내보내므로, 메인 체크아웃의 빌드는 검토 안 된 배포다. 2026-12-14에 워커가 "메인으로 `cd`해도 된다"는 문장을 읽고 게이트를 거기서 돌렸고, 서버가 기억하는 목록과 디스크의 파일이 어긋나 `/login`이 부르는 파일 열한 개 중 하나가 500을 냈다.

## 날짜 폭탄

`listOpenSlots` 같은 조회는 `labToday()`보다 앞선 날을 버린다. 테스트가 미래 날짜를 글자로 적으면 그날이 지나는 순간 빨개진다. 실제로 두 번 있었다. 날짜를 더 뒤로 미는 것은 시한을 늘리는 것이지 고치는 것이 아니다.

`test:web:clock`은 같은 테스트를 900일 뒤의 시계로 돌려 이것을 미리 잡는다. 소유자 지시("시계 쓸기도 같이 돌려줘")로 게이트가 되었고, CI가 아니라 여기서만 돈다. 시계를 옮기는 방법은 `apps/web/vitest.setup.ts` 머리에 있다.

## 테스트 환경

- 화면 테스트는 `jsdom`을 라이브러리로 불러 쓴다. vitest 환경은 전부 `node`다. `// @vitest-environment jsdom`을 붙이지 않는다.
- `npx vitest run <파일> --root .`은 루트에 `node_modules/.vite`만 든 폴더를 만들어 하네스를 망가뜨린다. `npm run test:web -- <경로>`를 쓴다. `apps/web/node_modules/.vite`는 해가 없다.

## prettier

이 저장소에서 prettier를 돌리는 것은 아무것도 없다. 그래서 전체에 `--write`를 하면 아무도 검토하지 않은 3,604줄이 바뀐다. `.prettierrc.json`은 폭을 100으로 못 박아 한 파일을 다룰 때 덜 다치게 할 뿐이다. 2026-12-14에 잰 줄 길이가 p95 92, p99 112라 100으로 정했다.

에디터나 훅이 저장할 때 자동으로 prettier를 돌리는 설정이면, 커밋 전에 `git diff --stat`으로 줄 수가 고친 만큼인지 본다.
