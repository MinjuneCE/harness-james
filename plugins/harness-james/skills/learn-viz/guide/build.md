# learn-viz 안쪽 구조

스킬을 고치거나 새 형식을 더할 때 읽는다. 페이지를 만들 때는 [data.md](data.md)와 `guide/<형식>.md`면 된다.

## 폴더

| 경로 | 내용 |
|---|---|
| `SKILL.md` | 스킬 계약: 부르기, 결과물이 갖출 것, 통과 기준 |
| `guide/choose.md` | 형식 고르기 |
| `guide/data.md` | 모든 형식이 같이 쓰는 입력 꼴(`viz.json`, `model.js`), 글 표기, 틀이 지킬 것(자리표, 틀 id, 전역) |
| `guide/<format>.md` | 형식마다 `stage` 칸과 `model.js`에 무엇을 채우나 (story, lab, replay, anatomy, compare) |
| `guide/publish.md` | 게시와 `visual.json`, `~/learn/index.json` 쓰기 |
| `frame/common.css`, `frame/common.js` | 공통 뼈대: 토큰, 맨 위 띠, 머리, 정리, 아래띠, 용어 말풍선, 복사 단추, 차트 말풍선 |
| `frame/skeleton.html` | 형식 틀의 시작점. 자리표가 다 들어 있다 |
| `templates/<format>.html` | 형식 틀. 자리표 `<!--@@TITLE@@-->`, `/*@@COMMON_CSS@@*/`, `<!--@@FRAME_TOP@@-->`, `<!--@@STAGE@@-->`(선택), `<!--@@FRAME_BOTTOM@@-->`, `/*@@DATA@@*/`, `/*@@SCENES@@*/`, `/*@@MODEL@@*/`, `/*@@COMMON_JS@@*/`, `/*@@ENGINE@@*/`(엔진이 있을 때)를 둔다. 자세히는 data.md "틀이 지킬 것" |
| `templates/<format>.mjs` | Node 쪽: `scenesOf(data)` → 장면 목록, `validate(data)` → 오류 문장 목록, (선택) `engine`, `stageHtml(data, Viz)` |
| `engines/` | 여러 틀이 같이 쓰는 엔진(예: `replay-engine.js`, ③과 ⑤) |
| `bin/viz-build.mjs` | 원본 폴더 → `visual.html`, `visual.json`, (선택) 게시용 사본 |
| `bin/viz-check.mjs` | 만든 페이지의 기계 검사(정적, 의존성 없음) |
| `bin/viz-run.mjs` | 헤드리스 Chrome으로 여는 검사(콘솔 오류, 넘침, 장면 id, 숫자 확인). Chrome이 없으면 SKIP |
| `lib/` | bin이 같이 쓰는 코드: 입력 검사(`schema.mjs`), HTML 다루기(`html.mjs`), 틀 불러오기(`frame.mjs`), Chrome 몰기(`chrome.mjs`) |
| `test/` | `node --test test/` |
| `examples/<이름>/` | 원본(`viz.json`, `model.js`)과 만든 결과 |

## 만들기 흐름

```
<원본 폴더>/viz.json (+ model.js)
   └─ node bin/viz-build.mjs <원본 폴더> --out <개념 폴더> [--publish-dir <scratchpad 안 폴더>] [--templates <폴더>] [--engines <폴더>]
        ├─ <개념 폴더>/visual.html   file://로 여는 완전 문서
        ├─ <개념 폴더>/visual.json   장면 목록과 형식 (learn-visual/1)
        └─ <publish-dir>/visual.html 게시용: doctype·html·head·body 태그와 charset·viewport meta를 뺀 사본
   └─ node bin/viz-check.mjs <개념 폴더>/visual.html            (게시용 사본: --publish --json <개념 폴더>/visual.json)
   └─ node bin/viz-run.mjs <개념 폴더>/visual.html [--shots <폴더>]
   └─ node <learn-ste>/bin/ste-check.mjs <개념 폴더>/visual.html --quiet
```

- `<learn-ste>`는 같은 플러그인의 learn-ste 스킬 폴더다(SKILL.md 명령 블록의 ste-check 줄).

- `--templates`, `--engines`는 테스트용이다. 기본은 스킬 폴더의 `templates/`, `engines/`다.
- 빌드는 `frame/common.js`를 node:vm으로 불러 틀(맨 위 띠, 머리, 정리, 아래띠)을 미리 그린다. 브라우저와 같은 코드다. 그래서 ste-check와 viz-check가 HTML만 읽고도 틀 글을 본다.
- `visual.json`이 이미 있으면 `url`과 `published`는 그대로 둔다.

## 공통 약속

- **한 파일:** 만든 페이지는 외부 스크립트·폰트·이미지 없이 한 HTML이다. 출처 링크(`<a href="https://…">`)만 바깥을 가리킨다.
- **장면 id:** 본무대의 장면·단계·부분마다 `id="scene-N"`(N은 1부터)을 둔다. `visual.json`의 `scenes[].id`와 같다. 갈림길 안에만 있는 장면은 `branch`를 붙이고, 그 해시로 열리면 페이지가 알아서 그 갈림길로 간다.
- **데이터:** `viz.json`은 `<script type="application/json" id="viz-data">`에, 장면 목록은 `id="viz-scenes"`에 든다. 페이지 JS는 `DATA`로 읽는다.
- **숫자 확인:** `model.js`가 `MODEL.checks()`를 주면 페이지는 `window.__vizCheck()`로 `[{name, want, got, ok}]`를 돌려준다. viz-run이 모두 `ok`인지 본다.
- **iframe:** `window.top`을 쓰지 않는다. 클립보드가 막히면 글을 선택해 둔다.
- **움직임:** 자동 재생 없음. `prefers-reduced-motion`이면 사이 움직임 없이 끝 상태.

## 토큰 (다섯 틀 공통, `frame/common.css`)

| 토큰 | 밝음 | 어두움 | 쓰임 |
|---|---|---|---|
| --bg | #f7f7f5 | #141416 | 바탕 |
| --surface | #ffffff | #1d1d21 | 카드, 무대 |
| --text | #1d1d1f | #ececf0 | 본문 |
| --muted | #5f6368 | #a1a1aa | 보조 글 |
| --border | #dcdcd7 | #33333a | 선 |
| --accent | #2a63c9 | #7aa2ff | 링크, 포커스, 단추 |
| --ok | #1f7a44 | #4cc27a | 성공 |
| --fail | #c23a3a | #ff6b6b | 실패 |
| --giveup | #6e6e6e | #8b8b94 | 포기, 꺼짐 |
| --band-alert | rgba(194,58,58,.10) | rgba(255,107,107,.12) | 경고 구간 음영(예: 서버 멈춤) |
| --s1 | #257de0 | #338ced | 계열 1 (파랑) |
| --s2 | #f47230 | #e76624 | 계열 2 (주황) |
| --s3 | #00b894 | #00a888 | 계열 3 (청록) |
| --s4 | #6a4ce2 | #9887ef | 계열 4 (보라) |
| --s5 | #ee7fac | #e24d8b | 계열 5 (분홍) |
| --s6 | #f2a600 | #d28e05 | 계열 6 (노랑) |

- 계열 색은 dataviz 검증기(`validate_palette.js`)에서 밝음(흰 바탕)·어두움(#1d1d21 바탕) 모두 인접 쌍 PASS다. 앞 세 개(--s1~--s3)는 모든 쌍 PASS다.
- 계열은 늘 --s1부터 차례로 쓴다. 한 그래프에 네 계열 이상을 겹치면 이름표나 점선·실선으로도 가른다.
- 밝음의 --s2·--s3·--s5·--s6은 흰 바탕 대비가 3:1 아래(검증기 WARN)다. 그래서 막대·선 옆에 이름표나 표 보기를 둔다.
- 성공·실패·포기 색(--ok, --fail, --giveup)은 계열로 쓰지 않는다. 모양(●, ✕, ▪)이나 글과 같이 쓴다.
- 다크 모드는 `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {…} }`와 `:root[data-theme="dark"] {…}` 둘 다에 둔다. body 배경은 `var(--bg)`다.
