# ④ 분해도형 (anatomy)

비유는 분해 조립도예요. 개념 하나를 한 덩어리로 보여 주고, 손잡이를 밀면 번호 붙은 층으로 벌어져요. 층 사이에는 흐름 화살표와 이름표가 생겨요. 층 안의 조각을 누르면 말풍선 설명이 뜨고, 옆 그래프는 그 조각이 하는 일만 남겨요.

## 목차

- [틀이 늘 주는 것](#틀이-늘-주는-것)
- [stage 칸](#stage-칸)
- [model.js](#modeljs)
- [짧은 예](#짧은-예)
- [글 쓰기](#글-쓰기)
- [통과 기준](#통과-기준)


공통 칸(`title`, `learn`, `recap` …)은 [`data.md`](data.md)에 있어요. 이 문서는 `stage`와 `model.js`만 다뤄요. 예시는 `examples/backoff-anatomy/`(재시도 한 번)와 `examples/jwt-structure/`(JWT 구조)예요.

## 틀이 늘 주는 것

- 분해 손잡이(0 조립 ~ 1 분해)와 "조립해 보기 / 분해해 보기" 단추. 움직임 줄이기면 바로 끝 상태로 가요.
- 층 켜고 끄기 칸. 끈 층은 머리만 남고 점선이 돼요.
- 층 머리: 번호, 이름, 한 줄 설명. 층마다 계열 색(`--s1`, `--s2` …)을 왼쪽 띠로 그려요.
- 조각 누르기와 말풍선. 같은 조각을 다시 누르면 꺼져요. 조각은 모두 단추라서 키보드로 닿아요.
- 장면 id: `scene-1`은 분해도 전체, 그다음 층마다 하나예요. 블록과 조각에도 장면을 줄 수 있어요(아래 `scene`).
- 숫자 확인: 페이지에 그린 `{{이름}}` 값이 `MODEL.vars()` 값과 같은지 `__vizCheck`에 더해요.

## stage 칸

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `title` | 글 | 예 | 분해도 전체 이름. `scene-1` 장면 제목이에요 |
| `explode` | 0~1 숫자 | 아니오 | 처음 벌린 정도. 없으면 1(분해)이에요. 조립한 모습부터 보여 줄 때 0을 적어요 |
| `labels` | 객체 | 아니오 | 조작 이름 바꾸기: `explode`, `assemble`, `disassemble`, `layers`, `off` |
| `vars` | `{이름: 값}` | 아니오 | 상태 값의 처음 값(숫자, 글, 참거짓). 고르기 칸, 스위치, `{{이름}}`이 읽어요 |
| `assembled` | `{title, text, parts?}` | 예 | 한 덩어리일 때 보이는 덮개 |
| `pieces` | `{id: 조각}` | 아니오 | 누를 수 있는 조각의 설명 |
| `layers` | 층 2~6개 | 예 | 위에서 아래 차례예요 |

### assembled

- `title`, `text`: 덮개의 이름과 설명이에요.
- `parts`(선택): 조립한 모습을 이루는 글 조각 배열이에요. `{text, layer?, piece?}`예요.
  - `layer`는 1부터 센 층 번호예요. 그 층의 계열 색으로 밑줄과 옅은 바탕을 칠해요.
  - `piece`를 주면 누를 수 있어요. 말풍선은 덮개 안에 떠요.
  - 예: JWT 한 줄을 `헤더 . 페이로드 . 서명` 다섯 조각으로 적어요.

### pieces

`{name, text, chart?, also?, scene?}`예요.

- `name`, `text`: 말풍선 제목과 설명이에요. 글 표기와 `{{이름}}`을 써요.
- `chart`: 그래프에서 무엇이 켜지는지 한 줄로 적어요(예: "그래프: 꺾인 선").
- `also`: 같이 밝힐 다른 조각 id 배열이에요.
- `scene: true`: 이 조각을 장면으로 둬요. 처음 나온 조각 요소가 `scene-N`을 받아요. 그 해시로 열면 분해하고 조각을 골라요.
- 적은 조각은 어딘가에서 눌러야 해요. 아무 데도 안 달면 빌드가 멈춰요.

### layers[]

| 칸 | 꼭 | 뜻 |
|---|---|---|
| `name` | 예 | 층 이름. 장면 제목은 "N층 이름"이에요 |
| `short` | 아니오 | 켜고 끄기 칸에 쓸 짧은 이름 |
| `sub` | 아니오 | 층 이름 아래 한 줄 |
| `covers` | 아니오 | 이 층이 다루는 `learn` 번호 배열 |
| `flow` | 아니오 | `{label, text?}`. 다음 층으로 가는 화살표 이름표예요. 마지막 층에는 두지 않아요 |
| `blocks` | 예 | 층 몸통을 이루는 블록 배열 |

블록은 모두 `side`(참이면 오른쪽 칸)와 `scene`(장면 제목 글)을 받을 수 있어요. 오른쪽 칸은 900px보다 좁으면 아래로 내려가요.

| `type` | 칸 | 그리는 것 |
|---|---|---|
| `code` | `label`, `lines[]` | 고정폭 상자. 줄마다 아래 "줄 칸"을 따라요 |
| `text` | `text`, `when?`, `unless?` | 문단 하나 |
| `notes` | `items[]: {label, text}` | 왼쪽에 코드 꼴 이름표, 오른쪽에 설명 |
| `choice` | `var`, `label`, `options[]: {value, label}` | 단추 묶음. 누르면 `vars[var]`를 바꾸고 다시 그려요 |
| `formula` | `lead?`, `tokens[]: {text, piece?}`, `intro?` | 식 조각 줄과 말풍선. `intro`는 아무것도 안 눌렀을 때 말풍선 글이에요 |
| `readout` | `label` | `MODEL.readout(state)` 결과 목록 |
| `chart` | `title`, `key?`, `height?`, `foot?`, `actions?[]: {id, label}` | `MODEL.chart(g, state)`가 그린 `svg` 그림. `actions` 단추는 `MODEL.act(id, state)`를 불러요 |
| `demo` | 아래 "움직임 상자" | 두 당사자 사이를 봉투가 오가는 짧은 움직임 |

#### 줄 칸 (`code.lines[]`)

| 칸 | 뜻 |
|---|---|
| `text` | 줄 글. `**굵게**`와 `{{이름}}`을 써요. 빈 줄은 `""` |
| `piece` | 누르면 이 조각을 골라요 |
| `hint` | 누를 수 있는 줄 끝의 작은 안내 글 |
| `tag` | 줄 끝의 작은 둥근 표(예: "같은 키", "등록") |
| `style` | `dim`(흐리게)이나 `warn`(물결 밑줄) |
| `when`, `unless` | 상태 값에 따라 보이고 숨겨요. `"ra"`(참인 값)나 `"이름=값"` 꼴이에요. 값 여럿은 세로 막대로 이어요 |
| `action` | `"demo"`면 같은 층의 움직임 상자를 틀어요 |

#### 움직임 상자 (`demo`)

| 칸 | 꼭 | 뜻 |
|---|---|---|
| `title`, `lead?` | 예 | 상자 제목과 상황 설명 |
| `left`, `right` | 예 | `{name, sub?}`. 오른쪽 당사자에 장부(ledger)와 셈 칸이 붙어요 |
| `counter` | 아니오 | `{label, unit?, warnAbove?}`. 값이 `warnAbove`보다 크면 물결 밑줄을 그어요 |
| `play`, `idle` | 예 | 재생 단추 글, 누르기 전 결과 칸 글 |
| `switch` | 아니오 | `{var, label, onText?, offText?}`. 켜면 `vars[var]`가 참이 되고 `altSteps`를 틀어요 |
| `steps`, `altSteps` | `steps`는 예 | 단계 배열 |

단계 하나는 아래 칸을 섞어 적어요. 틀은 적은 차례대로 해요: 봉투 움직임 → 장부 → 셈 → 결과 글 → 쉬기.

- `move: "right"|"left"`, `label`: 봉투가 왼쪽→오른쪽(위 길)이나 오른쪽→왼쪽(아래 길)으로 가요.
- `tone: "ok"|"fail"`: 봉투 테두리와 모양 표시(● 성공, ✕ 실패)예요. `lost: true`면 반쯤 가다 사라져요.
- `ledger`: 장부에 줄을 더해요. `flash: true`는 있는 줄을 다시 깜빡여요.
- `count`: 셈 칸 값을 바꿔요.
- `say`, `sayTone`: 결과 칸 글과 모양 표시예요.
- `pause`: 다음 단계까지 쉬는 ms예요(기본 320).
- 글 칸에는 `{{이름}}`을 써요. 페이지가 지금 값으로 채워요.

움직임은 누를 때만 돌아요. 움직임 줄이기면 쉬지 않고 끝 상태를 그려요.

## model.js

모두 선택이에요. 상태(`state`)는 `stage.vars`에 지금 고른 값과 `piece`(고른 조각 id나 `null`)를 더한 사본이에요. 함수는 상태를 바꾸지 않고 값을 돌려줘요.

| 함수 | 돌려주는 것 | 쓰임 |
|---|---|---|
| `MODEL.vars(state)` | `{이름: 값}` | 글 안의 `{{이름}}`을 채워요. `stage.vars`보다 앞서요. 빌드는 `stage.vars` 값으로 미리 그려요 |
| `MODEL.readout(state)` | `{rows: [{code, value, piece?}], total?: {text, value}}` | `readout` 블록. `piece`가 있는 행은 눌러서 그 조각을 골라요 |
| `MODEL.chart(g, state)` | `svg` 안쪽 글, 또는 `{svg, legend?}` | `chart` 블록. 아래 "그래프 약속" |
| `MODEL.act(id, state)` | 상태에 덮어쓸 값 객체 | `chart.actions` 단추(예: 표본 다시 뽑기) |
| `MODEL.checks()` | `[{name, want, got}]` | 숫자 확인 표 ([data.md](data.md)) |

### 그래프 약속

- `g`는 `{key, W, H, esc, fmt, el(tag, attrs, inner), linear(d0, d1, r0, r1)}`예요. `key`는 블록의 `key`(없으면 `"main"`)라서 그래프 여러 개를 가를 수 있어요.
- 틀이 `<svg viewBox="0 0 W H">`로 감싸요. `model.js`는 안쪽만 그려요. 폭이 바뀌면 다시 불러요.
- `data-focus="a b"`: 조각 `a`나 `b`를 고르면 남고, 다른 조각을 고르면 흐려져요. 고른 조각이 그래프에 없으면 아무것도 흐리지 않아요.
- `data-focus-label="a"`: 조각 `a`를 골랐을 때만 보이는 이름표예요.
- `data-set="n=3"`: 누르면 상태 값을 바꿔요(`n=3; ra=2`처럼 여럿). 숫자 꼴이면 숫자로 넣어요.
- `data-tip="글"`: 마우스를 올리면 차트 말풍선을 띄워요. 줄바꿈은 `\n`이에요.
- `legend`: `[{label, kind, color}]`. `kind`는 `line`, `dash`, `thick`, `band`, `dot`, `ring`이에요. `color`는 `var(--s1)` 같은 토큰이나 `#rrggbb`예요.
- 색은 계열 `--s1`부터 차례로 써요. 성공·실패·포기 색은 모양(● ✕ ▪)과 같이만 써요. 경고 구간 음영은 `--band-alert`예요.
- 눌러서 바꾸는 값은 같은 층의 `choice` 블록으로도 바꿀 수 있게 해요. 그래프 안 칸은 키보드로 닿지 않아요.

## 짧은 예

```json
"stage": {
  "title": "재시도 한 번 분해도",
  "vars": { "ra": 2, "wait2": "2" },
  "assembled": { "title": "재시도 한 번", "text": "응답, 계산, 요청이 한 덩어리예요." },
  "pieces": { "max": { "name": "max(Retry-After, …) · 바닥", "text": "서버가 준 값보다 짧게 기다리지 않아요." } },
  "layers": [
    { "name": "받은 응답", "flow": { "label": "응답 → 계산" }, "blocks": [
      { "type": "code", "label": "받은 응답", "lines": [
        { "text": "**Retry-After:** {{ra}}", "piece": "max", "when": "ra" },
        { "text": "(머리글 없음)", "style": "dim", "unless": "ra" } ] },
      { "type": "choice", "side": true, "var": "ra", "label": "값 바꿔 보기",
        "options": [{ "value": 0, "label": "없음" }, { "value": 2, "label": "2초" }] } ] },
    { "name": "대기 계산식", "blocks": [
      { "type": "formula", "lead": "wait =", "tokens": [{ "text": "max(Retry-After, …)", "piece": "max" }] },
      { "type": "text", "text": "{{wait2}}초 기다려요." } ] }
  ]
}
```

```js
const MODEL = {
  vars(s) { return { wait2: String(Math.max(s.ra, 1.44)) }; },
  checks() { return [{ name: 'n=2 대기', want: 2, got: Math.max(2, 1.44) }]; },
};
```

## 글 쓰기

- 고정폭 상자(`code`)와 `svg` 안 글은 `ste-check`가 읽지 않아요. 층 이름, `sub`, `notes`, `text`, 덮개 글, 움직임 상자의 `lead`·`idle`은 읽어요.
- 라틴 기술 이름은 처음 나온 문장에서 괄호로 풀어요. 코드 이름은 백틱으로 감싸면 검사 밖이에요.
- 움직임 단계 글(`say`, `ledger`)은 스크립트가 나중에 그려서 `ste-check`가 못 봐요. 그래도 같은 규칙으로 써요.

## 통과 기준

- 빌드가 멈추지 않아요. `validate`가 `stage` 칸을 보고, 없는 조각·빠진 처음 값·모르는 단계 칸을 알려 줘요.
- `viz-check`가 `FAIL 0`이에요. 게시용 사본도 `--publish`로 `FAIL 0`이에요.
- `viz-run`이 `FAIL 0`이에요. 콘솔 오류와 넘침(390·768·1280 폭, 밝음·어두움)이 0이에요. 움직임 줄이기에서 도는 애니메이션도 0이에요. 장면 id가 맞고 `__vizCheck`가 모두 맞아요.
- `ste-check --quiet`가 `FAIL 0`이에요.
- `layout-check`가 있으면 `FAIL 0`이에요. `explode: 0`으로 시작하면 `#scene-2` 해시로 분해한 모습도 봐요.
- 손으로 볼 것: 손잡이와 단추가 양 끝까지 가요. 층을 끄면 머리만 남아요. 조각을 누르면 말풍선이 뜨고 그래프가 그 조각만 남겨요. 움직임 상자는 누를 때만 돌고, 스위치를 켜면 다른 결말이 나와요. 모든 조작이 `Tab`과 `Enter`로 돼요.
- 숫자가 있으면 `MODEL.checks()`가 표의 값과 모형 값을 맞대요. 예시처럼 원본 값(표본, 토큰)을 페이지 안에서 다시 계산해 봐요.
