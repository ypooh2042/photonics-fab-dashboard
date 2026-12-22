# apps/web

fab-dashboard의 웹앱입니다. 설치와 환경변수는 루트 [README.md](../../README.md)에 있습니다.

Next.js 16은 학습 데이터와 다른 부분이 있습니다. 코드를 쓰기 전에 [AGENTS.md](AGENTS.md)를 읽고 `node_modules/next/dist/docs/`의 해당 안내를 확인하세요. 인증 미들웨어는 `middleware.ts`가 아니라 `proxy.ts`이고 export 이름도 `proxy`입니다.

```
proxy.ts              공용 비밀번호 관문
next.config.ts        옛 /beta 주소 넘기기, 업로드 본문 상한
app/(public)/login/   공용 비밀번호 화면
app/(beta)/           사이트의 모든 화면. 폴더 이름이 곧 주소입니다
app/api/beta/         화면이 부르는 API
components/           화면 여러 곳이 같이 쓰는 그림과 언어 전환
lib/beta/             도메인 로직과 테스트
lib/                  DB 연결, 문구 사전, 그림 확대와 좌표 계산
```
