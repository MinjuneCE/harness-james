---
name: learn-viz
description: '개념 하나를 인터랙티브 HTML 페이지 하나로 만들어 claude.ai 비공개 페이지로 올린다(learn-viz, 개념 시각화). 다섯 형식(스크롤 이야기, 실험실, 단계 재생, 분해도, 나란히 비교) 가운데 개념 성격에 맞는 하나를 골라, 데이터 시각화·움직임·조작이 든 외부 의존 없는 한 파일 페이지를 만들고 고른 이유를 맨 위에 적는다. 장면마다 장면 주소(scene-N)와 visual.json을 남겨 learn-ste 퀴즈가 장면을 가리키게 한다. 사용자가 개념을 그림이나 만져 보는 페이지로 이해하고 싶을 때, /harness-james:learn-viz를 부를 때, 개념 설명 페이지·시각 자료·인터랙티브 설명을 요청할 때 쓴다. 한국어 STE 개념 카드와 퀴즈는 learn-ste 몫이고, 슬라이드·문서·대시보드, 팀 레포에 들어갈 화면 코드는 만들지 않는다.'
argument-hint: "<개념> [--format story|lab|replay|anatomy|compare] [--from <문서>] [--slug <이름>] [--local] [--publish <slug>]"
context: fork
allowed-tools: Read(/${CLAUDE_SKILL_DIR}/**) Bash(node ${CLAUDE_SKILL_DIR}/bin/viz-build.mjs *) Bash(node ${CLAUDE_SKILL_DIR}/bin/viz-check.mjs *) Bash(node ${CLAUDE_SKILL_DIR}/bin/viz-run.mjs *) Bash(node ${CLAUDE_SKILL_DIR}/bin/viz-record.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/learn-ste/bin/ste-check.mjs *)
---

# learn-viz

인자: `$ARGUMENTS`

개념 하나를 보고 만지며 이해하는 페이지를 만든다. 한 페이지는 형식 하나다. 다섯 형식은 뼈대(맨 위 띠, 머리, 정리, 아래띠, 색)가 같고 본무대만 다르다.

```bash
node ${CLAUDE_SKILL_DIR}/bin/viz-build.mjs <원본 폴더> --out ~/learn/<slug> --publish-dir <scratchpad>/<slug>
node ${CLAUDE_SKILL_DIR}/bin/viz-check.mjs ~/learn/<slug>/visual.html
node ${CLAUDE_SKILL_DIR}/bin/viz-check.mjs <scratchpad>/<slug>/visual.html --publish --json ~/learn/<slug>/visual.json
node ${CLAUDE_SKILL_DIR}/bin/viz-run.mjs ~/learn/<slug>/visual.html
node ${CLAUDE_PLUGIN_ROOT}/skills/learn-ste/bin/ste-check.mjs ~/learn/<slug>/visual.html --quiet
node ${CLAUDE_SKILL_DIR}/bin/viz-record.mjs ~/learn/<slug> --url <게시 URL>
```

명령은 위에 적힌 경로 그대로 부른다. 안내 문서(`guide/`)의 `<learn-viz>`는 이 스킬 폴더(`${CLAUDE_SKILL_DIR}`), `<learn-ste>`는 같은 플러그인의 learn-ste 폴더(`${CLAUDE_PLUGIN_ROOT}/skills/learn-ste`)다.

## 실행 환경

- Node 22 이상(내장 `WebSocket`을 쓴다). npm 패키지는 없다.
- `viz-run`은 Google Chrome을 쓴다. 없으면 SKIP이고, `CHROME_BIN`으로 경로를 줄 수 있다.
- 글 검사는 같은 플러그인 learn-ste의 `ste-check`(`${CLAUDE_PLUGIN_ROOT}/skills/learn-ste/bin/ste-check.mjs`)를 쓴다.
- 개념 폴더 `~/learn/`은 사용자 홈 아래 한 곳이다. 어느 Claude 설정 폴더(프로필)로 불러도 같은 곳을 쓴다.

## 인자

| 인자 | 뜻 |
|---|---|
| `<개념>` | 설명할 개념 이름. 예: `OAuth 인가 코드 흐름` |
| `--format` | 형식을 정한다. 없으면 [guide/choose.md](guide/choose.md)대로 고른다 |
| `--from <문서>` | 근거 문서. 이 컨텍스트는 부른 대화를 보지 못하므로, 사내 개념은 이것으로 근거를 받는다 |
| `--slug <이름>` | 개념 폴더 이름(영문 소문자·숫자·`-`, 40자 이하). 없으면 `~/learn/index.json`에서 제목이 같은 개념을 찾고, 없으면 새로 짓는다 |
| `--local` | 올리지 않는다 |
| `--publish <slug>` | 전에 "게시 확인 필요"로 멈춘 개념을 올린다 |

## 결과물

- `~/learn/<slug>/visual.html`: file://로 여는 완전 문서.
- `~/learn/<slug>/visual.json`: 형식, 고른 이유, 장면 목록, 게시 URL([guide/publish.md](guide/publish.md)).
- 원본 `viz.json`(+ `model.js`): `~/learn/<slug>/src/`에 둔다. 다시 만들 때 쓴다.
- claude.ai 비공개 페이지 1개. `~/learn/index.json`의 그 개념 줄 `visual` 칸.

부른 세션에는 이것만 돌려준다: 게시 URL(또는 로컬 경로와 올리지 않은 까닭), 형식과 고른 이유 한 줄, 장면 목록(`#scene-N` 제목), 검사 결과 한 줄.

올리지 않았으면 부른 쪽이 할 일을 같이 돌려준다.
- 이 컨텍스트에 Artifact 도구가 없었을 때: 게시용 사본 경로와, 올린 뒤 부를 `node ${CLAUDE_SKILL_DIR}/bin/viz-record.mjs ~/learn/<slug> --url <게시 URL>`.
- 사내 기밀로 보여 멈췄을 때: 허락을 받으면 부를 `/harness-james:learn-viz <개념> --publish <slug>`.

## 무엇을 채우나

| 읽을 것 | 내용 |
|---|---|
| [guide/choose.md](guide/choose.md) | 개념 성격으로 형식 고르기, 이유 줄 쓰기 |
| [guide/data.md](guide/data.md) | 다섯 형식 공통 입력 `viz.json`: 제목, 정의, 알게 되는 것 3가지, 용어, 정리, 출처, 글 표기 |
| [guide/story.md](guide/story.md) · [lab.md](guide/lab.md) · [replay.md](guide/replay.md) · [anatomy.md](guide/anatomy.md) · [compare.md](guide/compare.md) | 형식마다 `stage`와 `model.js`에 채울 것 |
| [guide/publish.md](guide/publish.md) | 올릴지 정하기, 올리기, 기록 |
| [guide/build.md](guide/build.md) | 안쪽 구조와 토큰(틀을 고칠 때) |
| `examples/` | 형식마다 지수 백오프 예시, `jwt-structure`(분해도), `oauth-code-flow`(단계 재생) |
| [references/decisions.md](references/decisions.md) | 이 스킬이 따르는 결정(D 번호)과 규칙. 코드·시험의 `D14` 같은 번호가 가리키는 곳 |

## 내용이 갖출 것

- **사실:** 정의, 숫자, 순서, 규약은 출처와 맞는다. 출처는 표준 문서, 공식 문서, `--from` 문서를 쓴다. 모르는 것은 지어내지 않고 페이지에서 뺀다.
- **숫자:** 숫자를 보이는 페이지는 계산 코드(`model.js`)로 숫자를 만들고, `MODEL.checks()`에 확인 표를 둔다. 손으로 쓴 글 속 숫자도 계산값과 같아야 한다.
- **정직:** 모형이 단순화한 것을 정리에 적는다. 방식의 약점이나 예외가 있으면 숨기지 않는다.
- **글:** 한국어 STE 규칙을 따른다. 한 문장에 한 정보, 능동, 쉬운 말이다. 기술 이름은 처음 나올 때 한 번 풀이한다.
- **장면:** 본무대의 장면·단계·부분마다 `#scene-N`이 있다. 장면 제목은 퀴즈가 링크로 보여 줄 만큼 구체적이다.

## 통과 기준

| 검사 | 기준 |
|---|---|
| `viz-check` | FAIL 0 (본 파일과 게시용 사본 `--publish` 둘 다) |
| `viz-run` | FAIL 0: 콘솔 오류 0, 390·768·1280 × 밝음·어두움 가로 넘침 0, 움직임 줄이기에서 끝 상태, 장면 id = `visual.json`, `__vizCheck` 모두 ok. Chrome이 없으면 SKIP이고, 그 사실을 돌려준다 |
| `ste-check` | FAIL 0 (WARN은 읽고 판단) |
| 조작 | 자동 재생이 없다. 모든 조작을 키보드로 할 수 있다 |
| layout-check(있을 때만) | FAIL 0 |

## 올리기

- 올리는 판단과 방법은 [guide/publish.md](guide/publish.md)에 있다. 사내 기밀이 든 개념은 올리지 않고 멈춘다.
- 이 컨텍스트에 Artifact 도구가 있으면 여기서 올린다. 없으면 게시용 사본 경로를 돌려주고 부른 쪽이 올린다.
- 올린 뒤 `viz-record`로 `visual.json`과 `~/learn/index.json`을 채운다.

## 하지 않는 것

- 한 페이지에 형식 둘을 섞지 않는다.
- 외부 스크립트, 폰트, 이미지, 데이터 요청을 넣지 않는다. 출처 링크만 바깥을 가리킨다.
- `~/learn/index.json`에서 `visual` 칸과 `updated` 말고는 바꾸지 않는다.
- learn-ste 파일(`card.md`, `quiz.*`)을 쓰지 않는다.
