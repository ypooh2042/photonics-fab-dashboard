# 배포 체크리스트

## 지금 이미 되어 있는 것 (자동으로 완료됨)

- `~/.config/systemd/user/fab-dashboard-web.service`, `fab-dashboard-gds.service` 설치 + `enable --now` 완료
  - 웹앱: `http://<이 서버의 LAN IP>:8001` (예: `http://192.168.0.18:8001`)
  - GDS 사이드카: `127.0.0.1:8003` (내부 전용, 외부 노출 안 됨)
- 로그 위치: `logs/web.log`, `logs/gds-analyzer.log`

## 서비스 확인/재시작 명령

```bash
systemctl --user status fab-dashboard-web.service fab-dashboard-gds.service
systemctl --user restart fab-dashboard-web.service
journalctl --user -u fab-dashboard-web.service -f   # 실시간 로그
```

## 선택 사항 — 로그아웃/재부팅 후에도 서비스 유지 (sudo 필요)

지금은 `Linger=no` 상태라 이 계정에서 완전히 로그아웃하면 위 서비스들이 같이 종료됩니다. 서버를 재부팅하거나 로그아웃 후에도 계속 떠 있어야 한다면:

```bash
sudo loginctl enable-linger <username>
```

## 나중에 — 외부 공개 (사용자가 Route53 등으로 도메인 준비되면, sudo 필요)

1. `deploy/nginx/fab-dashboard.conf`의 `<subdomain>`을 실제 도메인으로 바꾸기
2. ```bash
   sudo cp deploy/nginx/fab-dashboard.conf /etc/nginx/sites-available/fab-dashboard.conf
   sudo ln -s /etc/nginx/sites-available/fab-dashboard.conf /etc/nginx/sites-enabled/
   sudo certbot --nginx -d <subdomain>   # 기존 www.yourdomain.example.conf와 동일한 패턴
   sudo systemctl reload nginx
   ```
3. 방화벽에서 80/443 포트가 막혀있다면 오픈 필요 (기존 nginx 도메인들이 이미 열려있는 걸로 보아 아마 불필요)

## 인증 정보 (분실 시)

`apps/web/.env.local`의 `VIEWER_PASSWORD_HASH` / `ADMIN_PASSWORD_HASH`를 재생성하려면:

```bash
npx tsx scripts/hash-password.ts '<새 비밀번호>'
```

나온 해시를 `.env.local`에 넣을 때 **`$` 문자를 전부 `\$`로 escape**해야 합니다 (Next.js가 `.env` 파일에서 `$VAR`를 변수 참조로 해석하기 때문 — 이걸 놓치면 로그인이 조용히 실패합니다).

## 유의사항 페이지 첨부 파일 네 개 (수동 배치 — git에 없음)

`/slots/notices`가 내려받기 버튼으로 서빙하는 파일들입니다. 레이아웃 템플릿
`base.gds`와 다이싱 마크 `mark.gds`(둘 다 전자빔 유의사항의
`레이아웃 디자인 규약` 안), 그리고 다이싱 의뢰서 예시 두 벌(칩 다이싱 유의사항
아래)입니다. **이 저장소는 public이고 네 파일 모두 연구실 실제 문서라 일부러
git에 넣지 않았습니다.** 그래서 서버마다 한 번씩 손으로 넣어야 합니다.

놓을 자리는 `DB_PATH`가 가리키는 디렉터리 아래 `design-rules/`입니다. **디스크
파일명은 아래 표의 라틴 이름 그대로여야 합니다.** 라우트가 그 이름으로 파일을
찾습니다. 내려받는 사람에게 보이는 한글 이름은 응답 헤더가 따로 싣습니다
(`apps/web/lib/beta/design-rule-documents.ts`가 두 이름을 같이 들고 있습니다).

| 원본 | 놓을 파일명 (`design-rules/` 아래) | 내려받을 때 보이는 이름 |
| --- | --- | --- |
| `base.gds` | `base.gds` | `base.gds` |
| `mark.gds` | `mark.gds` | `mark.gds` |
| `다이싱_의뢰서_예시.pptx` | `dicing_request_example.pptx` | `다이싱_의뢰서_예시.pptx` |
| `다이싱_의뢰서_예시.pdf` | `dicing_request_example.pdf` | `다이싱_의뢰서_예시.pdf` |

운영 서비스 기준으로는 이렇게 넣습니다. `mark.gds`만 출처가 `docs/dicing/`인데,
그 폴더 전체가 gitignore라 다른 셋과 사정이 같습니다.

```bash
mkdir -p ~/fab-dashboard/data/design-rules
cd ~/fab-dashboard/new_site_sources
cp base.gds                   ~/fab-dashboard/data/design-rules/base.gds
cp 다이싱_의뢰서_예시.pptx    ~/fab-dashboard/data/design-rules/dicing_request_example.pptx
cp 다이싱_의뢰서_예시.pdf     ~/fab-dashboard/data/design-rules/dicing_request_example.pdf
cp ../docs/dicing/mark.gds    ~/fab-dashboard/data/design-rules/mark.gds
```

파일이 없으면 그 파일의 `/api/beta/design-rules/<키>`가 404를 돌려주고
(`base_gds`, `mark_gds`, `dicing_request_example_pptx`,
`dicing_request_example_pdf`),
`/slots/notices`에는 버튼 대신 "아직 서버에 올라오지 않았습니다"라는 한 줄이
그 파일 이름과 함께 나옵니다. 나머지 문장들은 그대로 보입니다.

서비스 재시작은 필요 없습니다. 라우트가 요청마다 디스크를 읽습니다
(`public/` 아래였다면 `next start`가 부팅 때 목록을 캐시해서 재시작이 필요했을
것이고, 그게 이 파일을 라우트로 서빙하는 이유 중 하나입니다).

## 공정 상세 설명 (수동 배치 — 글도 사진도 git에 없음)

`/steps/<공정>`에 긴 설명으로 들어가는 글과 사진입니다. 편 수와 장 수는
여기 적지 않습니다. 일곱·넷·여덟으로 세 번 틀렸고, 맞는 목록은 아래 표가 아니라
`DESCRIBED_STEP_TYPES`입니다.
**둘 다 git에 없습니다.** 랩 내부 교육 자료이고 이 저장소는 public이라
`docs/*/step-descriptions.md`와 `docs/**/*.png`, `*.jpg`가 모두 `.gitignore`에
들어가 있습니다. 글에 실명은 없습니다. 사이트 관리자 이름과 메일은
`{{adminName}}`/`{{adminEmail}}` 자리로만 적혀 있고, 그릴 때 `users` 테이블에서
읽어 채웁니다. NNFC 신청 화면 스크린샷에는 실명과 계정 ID가 찍혀 있습니다.

### 글 목록

놓을 자리는 저장소 안 `docs/<공정>/step-descriptions.md`, 즉 글을 쓰는 그 자리
그대로입니다. 같은 폴더의 그림을 `![[이름.png]]`으로 집는 Obsidian 임베드가
그래야 풀리므로 사진 옆에 둡니다. `lib/beta/step-descriptions.ts`가 요청마다 그
파일을 읽어 파싱하고 파일의 mtime으로 캐시합니다.

**생성 단계는 없습니다.** 예전에는 `npm run docs:step-descriptions`가 글을
코드로 옮겨 적었고 그 모듈이 git에 들어갔습니다. 그 모듈이 바로 이 글들을 공개
저장소에 퍼뜨린 자리라 지웠습니다. 글을 고치면 다음 요청에 바로 반영되고 빌드도
재시작도 필요 없습니다.

| 공정 | 파일 | 사이트 |
| --- | --- | --- |
| 칩 준비 | `docs/chip_prep/step-descriptions.md` | 나옵니다 |
| 표면 세정 | `docs/cleaning/step-descriptions.md` | 나옵니다 |
| 레지스트 도포 | `docs/resist_coating/step-descriptions.md` | 나옵니다 |
| 포토리소그래피 | `docs/photolitho/step-descriptions.md` | 나옵니다 |
| 전자빔리소그래피 | `docs/ebeam_litho/step-descriptions.md` | 나옵니다 |
| 식각 | `docs/etch/step-descriptions.md` | 나옵니다 |
| CVD | `docs/cvd/step-descriptions.md` | 나옵니다 |
| 금속 증착 | `docs/metal_deposition/step-descriptions.md` | 나옵니다 |
| 칩 다이싱 | `docs/dicing/step-descriptions.md` | 나옵니다 |
| 화학기계연마 | `docs/cmp/step-descriptions.md` | 나옵니다 |
| 기타 공정 | `docs/custom/step-descriptions.md` | 나옵니다 |

표의 글 모두 `DESCRIBED_STEP_TYPES`에 올라가 있어서 다 나옵니다. 그 목록은 폴더를
훑지 않고 손으로 적은 것이라, 새 글을 쓰기 시작해도 파일을 놓는 것만으로는 사이트에
올라가지 않습니다. 목록에 이름을 넣는 것이 검수입니다. 표에 없는 초안 폴더가 박스에 있을 수 있습니다. 목록에 이름이 없으면 안 나옵니다.

글이 없으면 그 공정 페이지는 등록된 한 문단(`about`)만 그리고 긴 설명을 생략합니다.
500이 아니고, 나머지 페이지도 영향이 없습니다. 글을 놓거나 고친 뒤에는 이 박스에서
검사를 돌리세요.

```bash
cd ~/fab-dashboard
npm run docs:check-step-descriptions
```

있는 글 전부를 파싱하고 수식을 전부 타입셋하고 `(ref:…)` 앵커가 실제로 있는 제목을
가리키는지 맞춰 보고, 공정별 사진 장수와 첨부 개수를 찍어 주고, 글이 내려받게 하는
파일의 바이트가 실제로 놓여 있는지도 봅니다. 문제가 있으면 파일과 줄을
대고 1로 끝납니다. `DESCRIBED_STEP_TYPES`에 없는 초안 폴더가 있어도 같이 봅니다.

사진은 **두 자리에 다 있을 때만** 바이트를 맞춰 봅니다. 없는 사진은 읽는 사람에게
깨진 그림으로 보이지만, 이름이 같고 내용이 다른 사진은 아무 데도 안 보입니다.
2026-12-16에 CMP 첫 그림이 정확히 그 모양으로 사흘을 갔습니다.

### 사진 쉰일곱 장

놓을 자리는 `DB_PATH`가 가리키는 디렉터리 아래 `step-photos/<공정>/`입니다.
**파일명은 글에 적힌 그대로여야 합니다** (공백이 들어간 `Pasted image ….png`
포함). 라우트가 글에서 뽑은 목록과 이름이 맞는 파일만 서빙합니다.

| 공정 | 폴더 | 장수 |
| --- | --- | --- |
| 칩 준비 | `step-photos/chip_prep/` | 7 (`cassette-windows.svg` 포함) |
| 표면 세정 | `step-photos/cleaning/` | 1 |
| 레지스트 도포 | `step-photos/resist_coating/` | 5 |
| 포토리소그래피 | `step-photos/photolitho/` | 10 |
| 전자빔리소그래피 | `step-photos/ebeam_litho/` | 8 |
| 식각 | `step-photos/etch/` | 5 |
| CVD | `step-photos/cvd/` | 12 |
| 금속 증착 | `step-photos/metal_deposition/` | 9 |

위 장수는 위의 검사 명령이 매번 찍어 주는 숫자와 같아야 합니다. 예전에는 테스트가
이 표를 붙들고 있었지만, 글이 git에서 빠진 뒤로는 글이 없는 체크아웃에서 그 테스트가
붙들 것이 없습니다.

**이 표는 글이 집는 장수이고, 아래 명령은 폴더의 그림을 전부 복사합니다.** 그래서
복사한 뒤 `step-photos/cvd/`에는 15개가 들어갑니다. 글이 안 집는 3개
(`cvd-sputter-angle.png`와 스크린샷 두 장)는 라우트의 목록에 없으니 서빙되지 않고
그냥 디스크에 남습니다. 명령에 "이건 빼고"를 붙이는 것보다 남는 쪽이 낫습니다.
글에 그림 하나를 더 끼우는 날 명령을 고치지 않아도 되기 때문입니다.

`cassette-windows.svg`는 쉰일곱 장 중 유일하게 git에 들어 있지만 **같은 자리에
같은 방식으로 놓습니다.** 예외를 두면 라우트에 "이 파일만 다른 데서 읽는다"는
분기가 생기고, 아래 명령에 "이 파일은 빼고"가 붙습니다. 아래 명령은 세 확장자를
한꺼번에 집으므로 따로 할 일이 없습니다.

**포토리소그래피는 아래 명령에 없고, 일부러 없습니다.** 재 봤습니다.
`docs/photolitho/`가 들고 있는 그림은 글이 부르는 이름과 다릅니다. 글은
`form-1-customer.png`를 부르고 폴더에는 날짜가 박힌 스크린샷이 있는 식이라,
복사로는 하나도 맞지 않습니다. 소유자가 글의 이름으로 바꿔
`step-photos/photolitho/`에 직접 넣었습니다. 표의 숫자가 아니라 위 검사 명령이
찍는 숫자가 기준입니다.

**금속 증착도 아래 명령에 없고, 포토리소그래피와 같은 이유입니다.**
`docs/metal_deposition/`에는 그림이 두 장(`overcut.png`, `undercut_liftoff.png`)
있고 글은 아홉 장을 다른 이름으로 부릅니다. 소유자가 글의 이름으로 바꿔
`step-photos/metal_deposition/`에 직접 넣었습니다.

운영 서비스 기준으로는 이렇게 넣습니다. `docs/`가 이미 이 박스에 있으므로 복사뿐입니다.

```bash
cd ~/fab-dashboard/docs
for t in chip_prep cleaning resist_coating ebeam_litho etch cvd; do
  mkdir -p "$HOME/fab-dashboard/data/step-photos/$t"
  find "$t" -maxdepth 1 -type f \( -name '*.png' -o -name '*.jpg' -o -name '*.svg' \) \
    -exec cp {} "$HOME/fab-dashboard/data/step-photos/$t/" \;
done
```

사진이 없으면 그 사진의 `/api/beta/step-photos/<공정>/<파일명>`이 404를 돌려주고
그 자리에 깨진 이미지가 남습니다. 글의 나머지는 그대로 보입니다.

서비스 재시작은 필요 없습니다. 설계 규약 파일과 같은 이유입니다.

### 글이 내려받게 하는 파일 한 개

글 속의 `[[파일명|보이는 글자]]` 는 내려받기 링크입니다. 놓을 자리는 `DB_PATH`가
가리키는 디렉터리 아래 `step-files/<공정>/`이고, **파일명은 글에 적힌 그대로여야
합니다.** 사진과 같은 규칙입니다. 라우트가 글에서 뽑은 목록과 이름이 맞는 파일만
서빙합니다.

| 공정 | 자리 | 개수 |
| --- | --- | --- |
| 포토리소그래피 | `step-files/photolitho/` | 1 (포토마스크 발주 양식 `.xls`, 339,456바이트) |

```bash
mkdir -p ~/fab-dashboard/data/step-files/photolitho
# 민감정보를 지운 양식을 글에 적힌 이름 그대로 놓습니다.
```

**사진과 달리 검사 명령이 이 바이트를 찾습니다.** 없으면 ✗ 를 찍고 1로 끝납니다.
사진이 없는 자리는 쓸 수 있는 페이지 가운데의 깨진 그림이지만, 내려받기가 없는
자리는 멀쩡해 보이고 눌리고 404를 내는 링크라서 눌러 보기 전에는 아무도 모릅니다.

서비스 재시작은 필요 없습니다.
