---
name: layout-check
description: 화면 레이아웃 자동 점검(layout check, 반응형 점검). localhost·file:// 미리보기 주소를 여러 창 폭과 200% 확대에서 헤드리스 Chrome으로 캡처하고 DOM을 재서, 페이지 가로 넘침, 조금 넘친 가로 스크롤, 글 잘림, 나란한 카드·상자의 높이·첫 줄 어긋남, 카드 폭을 안 채우는 표, 그림과 글 겹침, 글자 대비 4.5:1 미달을 FAIL·WARN으로 보고하고 표시한 캡처를 남긴다. 묶음, 위계, 못 쓰는 칸 표시처럼 기계로 못 보는 것은 기준표로 캡처를 보게 한다. 화면 CSS나 배치를 고친 뒤 여러 폭에서 어긋난 데가 없는지 볼 때, 사용자가 레이아웃 점검, 카드 높이, 표 폭, 넘침, 겹침, 줄바꿈 자리를 짚을 때 쓸모 있다. 바깥 주소(관리자 화면, 실제 서비스)는 열지 않고, 단추·칩 같은 부품 하나의 생김새와 차트 색·축은 다루지 않는다.
argument-hint: "<미리보기 주소> [<주소> ...] [--widths 760,1024,1440,2000] [--out <폴더>]"
allowed-tools: Read(/${CLAUDE_SKILL_DIR}/**) Bash(node ${CLAUDE_SKILL_DIR}/bin/layout-check.mjs *)
---

# layout-check

```bash
node ${CLAUDE_SKILL_DIR}/bin/layout-check.mjs 'http://localhost:5173/' 'http://localhost:5173/?tab=settings'
node ${CLAUDE_SKILL_DIR}/bin/layout-check.mjs <주소> --widths 760,1280 --zoom 0 --out <폴더>   # 폭을 줄이고 결과 폴더를 정함
```

- 주소는 `localhost`·`127.0.0.1`·`[::1]`·`file://`만 받아요. 그 밖의 주소는 시작 전에 종료 코드 2로 거절하고, 페이지 안에서 나가는 바깥 요청과 GET·HEAD·OPTIONS 밖의 요청(폼 제출, 내려받기 POST)과 쇼핑몰 쓰기 경로(`/cart`, `/checkout(s)`, `/account`, `/orders`)도 Chrome 단에서 막아요. 실제 쇼핑몰로 이어지는 localhost 중계 서버를 거쳐 실제 서비스에 쓰는 일이 없게 하려는 거예요(`lib/browser.mjs` `isAllowedRequest`, 이름 풀이 막기, 요청 가로채기. 시험 `test/cli.test.mjs`). 막은 요청 수는 출력 끝에 나와요.
- 탭·열린 서랍 같은 화면 상태는 주소를 여럿 줘서 봐요. 미리보기가 쿼리로 상태를 못 바꾸면 `--click <CSS 선택자>`(여러 번 가능)로 찍기 전에 눌러요.
- 페이지가 `<html data-preview="pending">`을 쓰면 `pending`이 풀릴 때까지 기다려요. 데이터를 늦게 그리는 미리보기는 그리기를 마친 뒤 이 값을 지우거나 바꾸면 덜 그린 화면을 찍지 않아요.

| 옵션 | 뜻 |
|---|---|
| `--widths 760,1024,1440,2000` | 볼 창 폭(px, 200~4000) |
| `--zoom 1280` | 이 폭의 200% 확대(= 폭/2 CSS px)를 한 번 더 봐요. `0`이면 끔 |
| `--out <폴더>` | 결과 폴더. 없으면 OS 임시 폴더 아래 `layout-check/<시각>` |
| `--allow <파일>` | 사용자가 그대로 두기로 한 항목(아래 '받아들인 항목') |
| `--click <선택자>` | 찍기 전에 누를 요소 |
| `--settle <ms>` | 준비 뒤 기다림(기본 500) |
| `--no-shots` | 캡처 없이 검사만 |
| `--json` | 표준 출력을 report.json 꼴로 |

종료 코드: 0 FAIL 없음 · 1 FAIL 있음 · 2 인자 오류, 열지 못함, Chrome 없음.

## 기계 검사

| ID | 수준 | 무엇을 보나 | 흔한 원인 |
|---|---|---|---|
| `page-overflow` | FAIL | 문서가 창보다 넓어 페이지 전체가 가로로 밀림. 넘친 요소를 이름으로 댐 | 스크롤 상자 밖으로 빠져나간 `position:absolute` 요소(예: 표 머리의 visually-hidden 글) |
| `scroll-small` | FAIL | 안쪽 가로 스크롤인데 넘친 양이 24px 또는 칸의 3% 이하 | 표 `min-width`가 카드보다 몇 px 큼 |
| `scroll` | WARN | 그보다 큰 안쪽 가로 스크롤 | 넓은 표를 일부러 스크롤로 둠. 의도인지 캡처로 판단 |
| `cut` | FAIL | 글이 아닌 내용이 `overflow:hidden`에 잘림 | 고정 높이·폭 |
| `text-clip` | WARN | 말줄임·줄 수 제한으로 잘린 글 | 칸이 좁음. 다른 데서 전문을 볼 수 있으면 괜찮음 |
| `row-height` | FAIL | 같은 줄에 나란한 상자(카드)의 높이가 4px 넘게 다름 | grid `align-items:start` |
| `row-align` | WARN | 나란한 상자 안 첫 조작 요소나 제목의 높이가 4px 넘게 다름 | 한쪽만 `justify-content:center` |
| `row-fill` | WARN | 나란한 상자들이 줄 폭의 85%도 안 씀 | 상자 폭이 내용 따라 정해짐 |
| `row-empty` | WARN | 제목 없는 조작 상자가 늘어나 안이 48px 넘게, 40% 넘게 빔 | 옆 상자 높이에 맞춰 늘어남 |
| `table-fill` | FAIL | 표 폭이 담은 칸보다 8px 넘게, 2% 넘게 좁음 | `width:auto` 표, 고정 열 폭 합 |
| `graphic-overlap` | FAIL | svg·canvas·img와 그 밖의 글자가 겹침 | 좁은 폭에서 작은 추이 선이 큰 숫자 위로 옴 |
| `text-overlap` | FAIL | 서로 다른 요소의 글자끼리 겹침 | 절대 위치, 음수 여백 |
| `contrast` | FAIL | 글자 대비 4.5:1(큰 글자 3:1) 미달. 바탕 그림 위 글자는 건너뜀 | 흐린 회색 글 |

"상자"는 테두리가 세 변 이상이거나 그림자가 있거나 바탕색이 부모와 다른, 120×48px 이상의 요소예요. 판정 문턱은 `lib/rules.mjs` `THRESHOLDS`에, 후보를 고르는 문턱(상자 120×48px, 같은 줄 8px, 글 겹침 35%, 그림 겹침 10%, 큰 글자 24px·굵게 18.66px)은 `lib/probe.js`에 있어요.

## 결과 읽기

- 결과 폴더에 `report.md`(폭별 FAIL·WARN 수와 항목), `report.json`(재 값 원자료), `<화면>-<폭>.png`(전체 캡처), `<화면>-<폭>-marked.png`(걸린 요소에 번호 테두리. 빨강 FAIL, 노랑 WARN, 번호는 report.md의 항목 번호)가 생겨요.
- 표준 출력 끝 줄에 report.md 경로가 나와요. 캡처는 Read로 열어 봐요.
- 같은 결함이 여러 폭에서 나오면 한 번 고치면 같이 사라지는 경우가 많아요. 가장 좁은 폭부터 고치면 수가 빨리 줄어요.

## 기준표로 캡처 보기

기계 검사가 끝나면, 캡처를 사람 눈으로 보는 단계에서 `references/rubric.md`를 읽어요. 묶음(R1), 꺾이는 자리(R2), 위계(R4), 간격·일관성(R5), 못 쓰는 칸 표시(R6)는 기계 검사가 못 봐요. 기준표에는 항목마다 물을 것과 흔히 걸리는 예가 있어요. 기준표 틀은 Anthropic `design` plugin(Apache-2.0)의 design-critique·accessibility-review에서 옮겼고 출처는 그 문서 머리에 있어요.

## 받아들인 항목

사용자가 그대로 두기로 한 것(예: 좁은 폭의 넓은 표 가로 스크롤)은 `--allow` 파일에 적으면 `ALLOW`로 보이고 FAIL·WARN 수에서 빠져요.

```json
[{ "rule": "scroll", "match": "section.notes", "widths": [760, 640], "why": "사용자가 메모 표는 좁은 폭에서 스크롤로 두기로 함" }]
```

`match`는 항목 문장에 든 글(보통 선택자 조각), `widths`를 빼면 모든 폭이에요.

## 미리보기 띄우기

이 도구는 서버를 띄우지 않아요. 프로젝트의 개발 서버나 정적 파일 서버(예: 빌드 폴더에서 `python3 -m http.server <포트> --bind 127.0.0.1`)로 띄우고, 다 보면 내려요. 띄우는 스크립트가 프로젝트에 있으면 그것을 써요. 포트는 다른 세션이 쓰는 것과 겹치지 않게 골라요(`lsof -nP -iTCP:<포트> -sTCP:LISTEN`). 빌드 없이 볼 수 있는 HTML은 `file://` 주소로 바로 열어요.

## 한계

- 상자·표·그림을 구조로 짐작해요. 카드가 아닌 요소가 상자로 잡히거나(바탕색만 다른 띠), 카드인데 안 잡힐 수 있어요(테두리 없는 카드). 이상하면 marked 캡처로 확인해요.
- 마우스를 올려야 보이는 말풍선, 열려야 보이는 메뉴는 `--click`이나 미리보기 쿼리로 연 상태만 봐요.
- 대비는 글자만 봐요. 차트 선·테두리 같은 글자 아닌 것의 3:1은 기준표 R7로 봐요.
- 폰트가 늦게 오면 재는 값이 바뀌어요. `document.fonts.ready` 뒤 `--settle`만큼 기다려요.

## 유지보수

- 런타임: Node 22 이상(내장 WebSocket), Google Chrome(없으면 `CHROME_BIN`으로 경로). 외부 패키지 의존성 없음(`package.json`).
- 구조: `bin/layout-check.mjs`(인자, 폭별 실행, 보고) → `lib/browser.mjs`(Chrome DevTools 프로토콜, 바깥 요청 막기) → `lib/probe.js`(페이지 안에서 재는 값만 모음) → `lib/rules.mjs`(문턱과 판정) → `lib/report.mjs`.
- 시험: 이 폴더에서 `node --test test/`. `test/regression.test.mjs`는 대시보드 꼴 화면 네 상태의 자료(`test/fixtures/regress/`)로 회귀를 봐요. Chrome이 있으면 `test/cli.test.mjs`가 `test/fixtures/*.html`과 localhost 시험 서버를 실제로 열어요.
