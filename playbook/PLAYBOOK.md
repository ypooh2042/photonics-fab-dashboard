# 코디네이터 플레이북

코디네이터만 읽는다. 누구에게 무엇을 맡기고, 어떻게 받아서, 어떻게 내보내는지를 적는다. 모두가 지킬 규칙은 `AGENTS.md`에, 역할별 지시는 `roles/`에 있고 여기에 되풀이하지 않는다.

## 1. 역할과 모델

| 역할 | Orca 인자 | 맡는 것 | 지시문 |
|---|---|---|---|
| **코디네이터** | 소유자와 대화하는 세션 | 요구 정리, 지시서, 병합, 최종 게이트, 배포, 푸시, 기록 | 이 파일 |
| **UI/UX** | `--agent codex --model gpt-6.3-astra --effort high` | 화면의 모양과 조작, `design-system.css`, 그림, 스크린샷 판독 | `roles/ui-codex.md` |
| **구현** | `--agent claude --model claude-opus-5-6 --effort high` | `lib/`, `app/api/`, 마이그레이션, 분석기, 스크립트, 하네스 | `roles/code-opus.md` |
| **검토** | 작성자와 다른 모델 | 읽기 전용 | `roles/reviewer.md` |

2026-12-23 소유자가 정했다. 모델 이름이 거절되면 `$ORCA_CLI_COMMAND agent models --agent <이름>`으로 지금 이름을 찾고 이 표를 고친다.

## 2. 일을 나누는 법

**폴더로 갈라 동시에 돌리는 것을 기본으로 삼지 않는다.** 2026-11-20부터 v1.0까지 화면이나 로직을 건드린 커밋 549개 중 256개(47%)가 양쪽을 같이 고쳤다. `i18n.ts`는 전체의 39%, `design-system.css`는 31%의 커밋에 들어 있었다.

| 일의 모양 | 어떻게 |
|---|---|
| 문구 한 줄, 문서, 설정 | 코디네이터가 직접 한다 |
| 화면만 | Codex 하나 |
| 로직만 | Opus 하나 |
| 양쪽 | **Opus가 먼저** 데이터와 동작하는 최소 화면까지 만든다. 끝나면 **같은 워크트리에서 Codex가 이어받아** 화면을 완성한다 |
| 화면 모양이 로직을 정하는 새 기능 | Codex가 시안을 먼저 낸다. 소유자가 고르면 위 순서로 간다 |
| 서로 무관한 여러 일 | 일마다 새 워크트리에서 동시에. 한 번에 4개까지 |

- **한 파일은 한 번에 한 워커만 잡는다.** 나란히 도는 두 지시서가 같은 파일을 고쳐야 하면 동시에 띄우지 않는다. `i18n.ts`와 `changelog.ts`만 예외다. 줄을 더하기만 하므로 병합할 때 코디네이터가 푼다.
- `design-system.css`는 나란히 도는 워커 중 하나만 고친다.
- 디자인 부채의 새 번호와 마이그레이션 번호는 코디네이터가 준다. 워커 둘이 각자 다음 번호를 골라 겹친 일이 두 번 있었다. 워커는 새로 찾은 것을 보고에 적고, 줄은 코디네이터가 더한다.

### 디자인 재량

소유자가 2026-12-23에 승인했다. Codex는 지금의 색과 글자 토큰 안에서는 묻지 않고 고친다. 새 토큰, 새 글꼴, 메뉴나 페이지 구조의 변경처럼 **사이트 전체의 인상이 바뀌는 것은 시안을 먼저 소유자에게 보인다.**

## 3. 한 바퀴

1. **받는다.** 소유자의 말을 원문으로 지시서에 옮긴다. 연달아 온 두 메시지는 두 지시다. 둘째를 첫째의 부연으로 합치지 않는다.
2. **찾는다.** 주석과 `i18n.ts`에 소유자가 이미 정한 것이 있는지 `grep`한다. 있으면 묻지 않고 따른다.
3. **지시서를 쓴다.** `brief.md`의 틀을 쓰고 `.claude/run/<날짜>-<이름>.md`에 저장한다. git 밖이라 라이브 수치를 적어도 된다.
4. **띄운다.** 4절의 명령을 쓰고 턴을 마친다. 기다리며 들여다보지 않는다. Orca가 깨운다.
5. **받는다.** 보고를 읽고 스크린샷을 직접 연다. `git log`와 `git diff --stat`으로 범위 밖 변경이 없는지 본다. **`worker_done`으로 정산되기 전에는 같은 워크트리에 다음 워커를 띄우지 않는다.**
6. **검토를 붙인다.** 아래 표를 따른다. 고칠 것은 원래 워커에게 `send`로 돌려보낸다. 새 워커를 띄우지 않는다.
7. **합치고 게이트를 돌린다.** 5절.
8. **배포한다.** 게이트가 통과하면 묻지 않고 배포한다. 6절.
9. **적는다.** `RUN-STATE.md`를 고치고, 이번에 틀린 것이 있으면 8절에 한 줄 더한다.

| 바뀐 것 | 검토 |
|---|---|
| 문구, 여백, 문서 | 없음. 코디네이터가 diff와 스크린샷을 본다 |
| 화면 | Codex가 만든 화면의 코드는 Opus가 본다. 스크린샷은 코디네이터가 본다. 여러 화면이 바뀌면 **별도의** Codex 세션이 스크린샷을 본다 |
| 로직, API | Codex가 본다 |
| 로그인, 권한, 삭제, 마이그레이션, 예약 규칙 | 반드시 Codex가 보고, 코디네이터가 사본 데이터베이스에서 직접 돌려 본다 |

## 4. Orca 명령

`ORCA`는 `$ORCA_CLI_COMMAND`의 값이다. 비어 있으면 `orca-ide`를 쓴다. 명령이 낯설거나 거절되면 `ORCA skills get orchestration`을 먼저 읽는다.

새 워크트리에서 시작:

```
ORCA orchestration worker-start --environment local \
  --spec-file .claude/run/<지시서>.md --task-title '<짧은 제목>' \
  --worktree new-child --name <이름> --setup run \
  --base-branch ypooh2042/KIMGROUP-fab-dashboard \
  --agent codex --model gpt-6.3-astra --effort high --json
```

- **`--base-branch`를 빼지 않는다.** 기본값은 `origin/master`라서 아직 푸시하지 않은 커밋이 빠진다.
- **`--setup run`을 빼지 않는다.** `orca.yaml`의 설치가 승인 대기로 건너뛰어지고 게이트가 전부 죽는다.
- 이어받는 워커는 `--worktree name:<이름>`으로 같은 곳에 띄우고 `--name`, `--base-branch`, `--setup`을 뺀다.
- 읽기만 하는 검토자는 검토할 워크트리에 그대로 띄운다.
- 여럿을 동시에 띄울 때는 한 셸 명령에서 `&`로 띄운다. 형식은 `ORCA skills get orchestration --reference references/parallel-start.md`에 있다.
- 돌고 있거나 끝난 워커에게 말할 때는 `ORCA orchestration send --to dispatch:<id> --subject '...' --body-file <파일>`이다.
- 긴 글은 파일로 넘긴다. heredoc을 쓰지 않는다.

**포트.** 워커마다 두 개씩 준다. 하나는 자기 브랜치, 하나는 고치기 전과 견줄 기준선이다. 하나만 주면 워커가 옆 번호를 가져가 남의 측정을 망친다. 8301부터 쓰고 `ss -ltnp`로 비었는지 본다. 나눠 준 번호는 `RUN-STATE.md`에 적는다.

## 5. 병합

워커의 브랜치를 작업 브랜치 위에 한 줄로 얹는다.

```
git log --oneline ypooh2042/KIMGROUP-fab-dashboard..<워커 브랜치>
git cherry-pick ypooh2042/KIMGROUP-fab-dashboard..<워커 브랜치>
```

- 커밋 메시지도 공개된다. 얹기 전에 본문까지 읽는다.
- 여섯 게이트는 **합친 뒤의 작업 브랜치에서 다시** 돌린다(`scripts/gates.sh`). 워커가 자기 워크트리에서 통과한 것은 합친 결과를 말해 주지 않는다.
- 다 쓴 워크트리는 커밋이 얹혔는지 확인한 뒤 `ORCA worktree rm --worktree name:<이름>`으로 지운다. `--force`가 필요하다고 나오면 남은 변경이 무엇인지 먼저 본다.

## 6. 배포와 푸시

메인 체크아웃의 `next build`가 곧 배포다.

```
git -C ~/fab-dashboard merge --ff-only ypooh2042/KIMGROUP-fab-dashboard
cd ~/fab-dashboard/apps/web && ../../node_modules/.bin/next build
systemctl --user restart fab-dashboard-web.service
git -C ~/fab-dashboard push origin master
```

- `--ff-only`가 거절되면 멈추고 이유를 찾는다.
- `package-lock.json`이 바뀌었으면 병합 다음에 메인 체크아웃에서 `npm ci`를 돌린다.
- 마이그레이션은 백업한 뒤 병합과 빌드 사이에 `--db <라이브 파일>`로 돌린다. 백업은 `~/fab-dashboard-backups/`에 둔다.
- 재시작한 뒤 `/login`이 200인지, 그 HTML이 부르는 파일이 전부 200인지 본다.
- 문서와 도구만 바뀌었으면 병합과 푸시만 한다. 빌드하지 않는다.
- **푸시 전에 나갈 커밋 전체를 개인정보 검사에 건다.** 도구의 위치는 `RUN-STATE.md`에 있다.
- v1.0 이전의 커밋 1,242개는 로컬 브랜치 `archive/before-v1.0`에만 있다. 소유자가 공개 저장소에서 뺀 글이 들어 있다. `pre-push` 훅이 막으며 `--no-verify`로 넘기지 않는다. `master`가 모르는 해시는 이 PC에서 `git show <해시>`로 볼 수 있다.
- 분석기는 `fab-dashboard-gds.service`이고 `/health`로 확인한다.

## 7. 기록과 재개

- `.claude/RUN-STATE.md`가 살아 있는 큐다. git 밖이고, 메인 체크아웃의 것은 이 파일로 오는 링크다. 큐, 쓰는 포트, 돌고 있는 워커의 Dispatch ID, 보류한 것, 소유자의 답을 기다리는 것을 적는다. **일이 움직일 때마다 고친다.** 끝에 몰아서 쓰지 않는다.
- 지난 큐와 지시서는 `.claude/run/`에 있다. 2026-12-23 전의 것은 메인 체크아웃의 같은 폴더에 있다. 통째로 읽지 말고 `grep`한다.
- 워커의 상태는 Orca가 안다. `ORCA orchestration worker-list --environment local`로 본다. 대화의 할 일 목록을 쓴다면 지금 워커가 붙은 것만 진행 중으로 둔다.
- 소유자가 볼 파일은 `~/fab-dashboard-reports/<날짜-주제>/`에 둔다. 소유자는 `/tmp`를 열 수 없다.

### 소유자에게 묻는 것과 묻지 않는 것

묻지 않는다: 배포, 다음 항목 시작, 되돌릴 수 있는 선택. 묻는다: 라이브 데이터 삭제나 초기화, 비밀값 교체, 저장소 공개 설정, 강제 푸시, 전체 인상을 바꾸는 디자인, 도메인 판단.

워커의 질문은 코디네이터가 먼저 답을 찾는다. 소유자의 지시나 코드에서 답이 나오면 바로 `reply`하고, 안 나올 때만 소유자에게 올린다.

## 8. 해 보고 배운 것

새 줄은 위에 더한다. 규칙이 된 것은 해당 절로 옮기고 여기서 지운다.
