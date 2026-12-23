# my-arcade

Claude Code로 공부하며 만든 웹 브라우저 게임과 작은 HTML 작품 모음입니다.
설치나 빌드 도구 없이 HTML·CSS·JavaScript만으로 만들었습니다.

## 시작 페이지

`index.html`은 대표 작품 두 개(벽돌깨기, 3D 레이싱)를 바로 플레이해 볼 수 있는 포트폴리오 페이지입니다.
스타일은 `style.css`, 스크립트는 `script.js`에 있습니다.

## 작품 목록

| 작품 | 파일 | 설명 |
|---|---|---|
| 벽돌깨기 | `my-arcade/game.html` | 2D 캔버스 아케이드. 3단계 레벨, 8비트 효과음 |
| Night City Moto Racing | `3D_Game/index.html` | Three.js 3D 오토바이 레이싱. AI 라이더 3명과 3바퀴 승부 (`?autopilot`을 붙이면 자동 주행 데모) |
| 3D 골프 | `my-arcade/golf.html` | 9홀 3인칭 골프. 파워·휨 게이지로 샷 |
| 3D 양궁 | `my-arcade/archery.html` | 마우스로 조준하고, 누르고 있다가 놓아서 발사 |
| 크리스마스 카드 만들기 | `크리스마스카드/card-maker/index.html` | 크리스마스 카드를 꾸미는 페이지 |
| 첫 실습 | `first-test/index.html`, `first-test/intro.html` | 인사 페이지와 자기소개 페이지 |

## 실행 방법

대부분의 작품은 HTML 파일을 브라우저로 열면 바로 실행됩니다.

3D 레이싱(`3D_Game/`)은 ES 모듈을 쓰기 때문에, 파일을 직접 열면 브라우저가 막을 수 있습니다.
이 경우 VS Code의 Live Server 같은 로컬 웹 서버로 폴더를 열거나 GitHub Pages로 배포해서 실행하세요.
3D 작품은 Three.js를 CDN에서 불러오므로 인터넷 연결이 필요합니다.

## 폴더 구조

```
.
├── index.html, style.css, script.js   # 포트폴리오 시작 페이지
├── my-arcade/                         # 벽돌깨기, 골프, 양궁 (+ 기획 메모 plan*.md)
├── 3D_Game/                           # 3D 레이싱 (src/ 아래 모듈 11개, 기획 메모 plan.md)
├── 크리스마스카드/card-maker/          # 크리스마스 카드 만들기
└── first-test/                        # 첫 실습 페이지
```
