# ② 실험실형(lab) 채우기

비유는 과학관 체험 장치다. 손잡이를 돌리면 모형이 바로 다시 계산하고, 그래프와 지표 카드가 바뀐다. "얼마나?", "만약 ~라면?"을 묻는 개념에 쓴다. 돌아가는 모형 코드(`model.js`)가 꼭 있어야 한다.

## 목차

- [화면과 장면](#화면과-장면)
- [틀이 하는 일](#틀이-하는-일)
- [stage 칸](#stage-칸)
- [model.js](#modeljs)
- [짧은 예](#짧은-예)
- [통과 기준](#통과-기준)


공통 칸(`title`, `definition`, `learn`, `terms`, `recap`, `sources`)은 [data.md](data.md)를 본다. 이 문서는 `stage`와 `model.js`만 다룬다. 다 채운 예는 `examples/backoff-lab/`이다.

## 화면과 장면

틀이 화면을 그린다. 개념마다 다른 것은 `stage`의 글과 숫자, `model.js`의 계산과 그림뿐이다.

| 장면 | 자리 | 채우는 곳 |
|---|---|---|
| (장면 아님) | 맨 위 질문 줄 | `stage.question`, `stage.hint` |
| `scene-1` | 손잡이 판: 상황 고르기, 미리 맞춘 값 단추, 손잡이 | `stage.scenarios`, `stage.presets`, `stage.knobs`, `stage.groups` |
| `scene-2` | 재생 장치: 그림, 실행·멈춤, 시간 막대, 빠르기 | `stage.apparatus`, `MODEL.draw`, `MODEL.legend` |
| 다음 | 지표 카드와 첫 그래프 | `stage.metrics`, `stage.charts[0]`, `MODEL.analyze` |
| 다음 | 둘째 그래프(있을 때) | `stage.charts[1]` |
| 마지막 | 해 보기 과제 | `stage.tasks` |

- 장치가 없으면(`apparatus`를 빼면) 장면 번호가 하나씩 당겨진다.
- 장면 제목은 틀이 정한다: "손잡이와 미리 맞춘 값", `apparatus.title`, "지표 카드와 " + 첫 그래프 제목, 둘째 그래프 제목, `tasks.title`. 첫 장면 제목은 `stage.panelScene`으로 바꿀 수 있다.
- `covers`(다루는 `learn` 번호 배열)는 `apparatus`, `charts[i]`, `tasks`, `stage.panelCovers`에 둔다.

## 틀이 하는 일

- 손잡이를 끄는 동안에도 다시 계산한다. 손을 떼면 그 결과가 "방금 전"의 기준이 된다.
- **방금 전:** 바꾸기 전 결과를 흐린 점선으로 그래프에 겹친다. 지표 카드에는 "방금 전 80 → ▲119 나아짐"처럼 적는다. "나아짐", "나빠짐"은 `better`가 있을 때만 붙는다.
- 지금 값이 미리 맞춘 값과 같으면 그 단추가 눌린 모양이 된다. 상황도 같다. 아무것도 안 맞으면 상황 칸은 "직접 맞춘 값"이 된다.
- **재생:** 처음에는 끝 상태를 보여 주고, 저절로 움직이지 않는다. 실행을 누르면 0부터 재생한다. 움직임 줄이기면 실행이 바로 끝 상태로 간다.
- **키보드:** 장치에 포커스를 두면 Space로 재생하거나 멈추고, ←/→로 `keyStep`만큼 옮긴다. 손잡이는 모두 Tab으로 닿는다.
- 과제 단추는 손잡이를 과제 값으로 맞추고 지표 카드로 화면을 옮긴다. `from`이 있으면 `from` 값을 먼저 맞춰서, 그래프의 흐린 선이 `from` 결과가 된다.
- `window.__vizCheck()`에 두 줄을 더한다: 과제 답의 계산값이 다 있는지, 지표 카드가 지금 손잡이 값의 모형 결과와 같은지.

## stage 칸

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `question` | 글(표기) | 예 | 맨 위 질문 한 줄. 예: "다시 보내는 간격을 늘리면 서버는 편해질까?" |
| `hint` | 글(표기) | 아니오 | 질문 아래 안내 |
| `questionLabel` | 글 | 아니오 | 질문 위 작은 글. 없으면 "오늘의 실험" |
| `panelTitle` | 글 | 아니오 | 손잡이 판 제목. 없으면 "손잡이" |
| `groups` | `[{id, label}]` | 아니오 | 손잡이 묶음. 손잡이의 `group`이 가리킨다 |
| `knobs` | 배열 | 예 | 손잡이. 아래 표 |
| `presets` | `{label, items}` | 아니오 | 미리 맞춘 값 단추 |
| `scenarios` | `{label, items}` | 아니오 | 상황 고르기 |
| `start` | `{scenario?, preset?, values?}` | 아니오 | 처음 값. 손잡이 `value` 위에 상황, 미리 맞춘 값, `values` 차례로 덮는다 |
| `apparatus` | 객체 | 아니오 | 재생 장치. 아래 표 |
| `metrics` | 배열 1~6개 | 예 | 지표 카드 |
| `charts` | 배열 1~2개 | 예 | 그래프 |
| `tasks` | `{title?, hint?, items}` | 예 | 해 보기 과제 2~4개 |

### knobs

| 칸 | 꼴 | 뜻 |
|---|---|---|
| `id` | 글 | 영어 글자로 시작한다. `MODEL.analyze(values)`의 `values` 칸 이름이 된다 |
| `label` | 글(표기) | 손잡이 이름. 영어 기술 이름은 괄호에 넣는다: "첫 간격(base)" |
| `kind` | `"range"`(기본) 또는 `"choice"` | 끌기 막대나 고르기 단추 |
| `group` | 글 | `groups`의 id |
| `value` | 숫자나 글 | 처음 값 |
| `min`, `max`, `step` | 숫자 | range만. 값은 step에 맞아야 한다 |
| `unit`, `prefix`, `decimals` | 글, 글, 0~3 | range만. 보이는 값은 `prefix + 숫자 + unit`이다. 예: `"×"`, 1 → ×1.0 |
| `options` | `[{value, label}]` 2개 이상 | choice만 |

### presets, scenarios

둘 다 `{label, items: [{id, label, values, …}]}` 꼴이다.

- `values`는 `{손잡이 id: 값}`이다. 손잡이에 없는 칸도 넣을 수 있다. 그 값은 화면에 안 보이고 모형에만 간다(숨은 값. 예: 첫 요청을 흩뿌리는 시간 `spreadSec`).
- `presets.items[].series`: 그 방식의 계열 색 번호 1~6(`--s1`…`--s6`). 단추 견본과 그래프 색이 된다. 계열은 1부터 차례로 쓴다.
- `scenarios.items[].note`: 상황 칸 아래 한 줄.
- 같은 값을 viz.json과 model.js 두 곳에 적으면, 둘이 같은지 테스트로 묶는다(예: `test/lab.test.mjs`).

### apparatus

| 칸 | 꼭 | 뜻 |
|---|---|---|
| `title` | 예 | 장치 제목. 장면 제목이 된다 |
| `label` | 예 | 그림이 보여 주는 것 한 줄(화면 읽기 프로그램용) |
| `unit` | 예 | 시간 단위. 예: "초" |
| `step` | 아니오 | 시간 막대 한 칸. 기본 0.1 |
| `keyStep` | 아니오 | ←/→ 한 번에 옮기는 양. 기본 1 |
| `speeds`, `speed` | 아니오 | 빠르기 단추(예: `[1, 4]`)와 처음 빠르기. 기본은 마지막 값 |
| `sub`, `note` | 아니오 | 제목 아래 글, 단추 아래 글. 그림이 모형과 다른 점(예: 날아가는 점)을 여기 적는다 |

재생 길이는 `MODEL.analyze()`가 돌려준 `duration`이다.

### metrics

`{key, label, unit?, decimals?, better?, mark?}`

- `key`: `analyze()` 결과 `metrics`의 칸 이름.
- `better`: `"up"`(클수록 좋음)이나 `"down"`(작을수록 좋음). 없으면 나아짐·나빠짐을 적지 않는다.
- `mark`: `"ok"`, `"fail"`, `"giveup"`. 이름 앞에 ●, ✕, ▪ 모양을 그린다. 성공·실패 색은 이 모양과 글에만 쓴다.
- 카드 아래 작은 글은 `analyze()` 결과의 `notes[key]`다.

### charts

| 칸 | 뜻 |
|---|---|
| `id` | `analyze()` 결과 `charts`의 칸 이름 |
| `kind` | `"time"`: 시간 칸마다 막대, 한계선, 경고 구간, 방금 전 계단선, 재생 위치선. `"bars"`: 갈래마다 막대(분포), 방금 전 눈금 |
| `title`, `sub` | 제목과 설명 |
| `xLabel`, `unit` | x축 이름(time은 칸 범위 뒤에도 붙는다), 값 단위(말풍선) |
| `views` | time만. `[{label, upTo}]` 2개 이상. 보는 범위 단추. `upTo`는 칸 수. 마지막이 처음 값이다 |
| `table` | time만. `{label, rows?}`. 접어 둔 표 보기. 키보드와 화면 읽기 프로그램용이다 |

### tasks

`{title?, hint?, items: [{title, text, from?, set, answer}]}`

- `from`, `set`: `{scenario?, preset?, values?}`. 처음 값(`start`)에서 출발해 `from`을 덮고, 그 위에 `set`을 덮는다. 그래서 답이 늘 같다.
- `answer`: 한 줄 답. `{key}`는 `set` 결과의 `metrics[key]`, `{from.key}`는 `from` 결과다. `{key:1}`처럼 소수 자리를 정할 수 있다. 없으면 지표 카드의 `decimals`를 따르고, 카드에 없는 값은 정수면 0자리, 아니면 1자리다.
- 지표 카드에 없는 값도 답에 쓸 수 있다. `analyze()`가 `metrics`에 넣어 두면 된다(예: `firstSecLoad`).
- 계산값은 페이지가 채운다. 답 글의 나머지는 빌드 때 미리 그려서 ste-check가 읽는다.

## model.js

전역 `MODEL`에 아래를 둔다. 브라우저 JS이고, `document`를 쓰지 않는다(그리기는 받은 `g`에만 한다).

| 함수 | 꼭 | 하는 일 |
|---|---|---|
| `analyze(values)` | 예 | 손잡이 값(숨은 값 포함)으로 결과를 계산한다. 손잡이가 바뀔 때마다 부른다 |
| `draw(g, result, t, h)` | `apparatus`가 있으면 예 | 시각 `t`의 장치를 그린다. `g`는 크기를 맞춘 CanvasRenderingContext2D, `h`는 도우미 |
| `legend(result, t)` | 아니오 | 장치 아래 범례 `[{mark, label, value}]`. `mark`는 `ok`, `fail`, `giveup`, `idle`(빈 원), `series` |
| `checks()` | 숫자를 보이면 예 | 확인 표 `[{name, want, got}]`. 출처나 브리프의 숫자표를 여기 둔다 |

`analyze()`가 돌려주는 꼴:

```js
{
  duration: 70,                 // 재생 길이(apparatus.unit 단위)
  series: 3,                    // (선택) 계열 색 번호. 없으면 맞는 미리 맞춘 값의 series, 그것도 없으면 1
  label: '×2.0 · 전체 지터',     // (선택) 미리 맞춘 값과 안 맞을 때 범례 이름
  metrics: { served: 199, … },  // 지표 카드와 과제 답이 읽는 숫자
  notes: { served: '전체 200명 가운데' },  // (선택) 카드 아래 작은 글
  charts: {
    load: {                     // kind "time"
      values: [384, 149, …],    // 칸마다 값
      dt: 1,                    // 한 칸의 시간(기본 1)
      cap: 40, capLabel: '처리량 40/초', capName: '처리량',   // (선택) 한계선
      bands: [{ from: 0, to: 3, label: '서버 멈춤 3.0초', name: '서버 멈춤' }],  // (선택) 경고 구간(--band-alert)
      extra: [{ label: '성공', mark: 'ok', values: […] }],   // (선택) 말풍선과 표에 더할 줄
    },
    dist: {                     // kind "bars"
      cats: [{ label: '0–1초', short: '0–1', value: 12, tip: '0–1초 걸려 성공' },
             { label: '포기', value: 1, kind: 'giveup' }],  // kind: 'series'(기본), 'giveup'(빗금), 'muted'
    },
  },
  // 그 밖의 칸은 draw()가 쓰는 자료다(예: events)
}
```

- 좁은 그래프에서는 막대 이름 대신 `short`를 쓴다.
- 글이 든 결과(`label`, `notes`, `capLabel`, 띠 이름)는 페이지가 나중에 그려서 ste-check가 못 읽는다. 짧게 쓴다.

`draw`의 도우미 `h`:

| 이름 | 뜻 |
|---|---|
| `h.w`, `h.h` | 그림 크기(CSS 픽셀) |
| `h.t`, `h.duration`, `h.done` | 지금 시각, 길이, 끝났는지 |
| `h.reduced` | 움직임 줄이기. 참이면 날아가는 점 같은 사이 움직임을 그리지 않는다 |
| `h.series` | 지금 계열 번호 |
| `h.color(name)` | 토큰 색: `ok`, `fail`, `giveup`, `muted`, `text`, `border`, `surface`, `bg`, `sunk`, `accent`, `band-alert`, `s1`…`s6`, `series`(지금 계열) |
| `h.font(size, weight)` | 페이지 글꼴로 `g.font`를 맞춘다 |
| `h.text(str, x, y, {size, weight, color, align, baseline})` | 글 |
| `h.dot(x, y, r, color, {alpha, hollow, width})` | 점(채우거나 빈 원) |
| `h.cross(x, y, r, color, {alpha, width})` | ✕ |
| `h.box(x, y, w, h, r, {fill, stroke, width, alpha})` | 둥근 네모 |
| `h.line(x1, y1, x2, y2, {color, width, dash})` | 선 |
| `h.ease(p)` | 0~1을 감속 곡선으로 |
| `h.lowerBound(arr, v, key='t')` | 시각순 배열에서 `arr[i][key] >= v`인 첫 i |

- 테마가 바뀌면 틀이 색을 다시 읽고 다시 그린다. `draw`는 색을 기억해 두지 않는다.
- 재생하는 동안 틀은 화면마다 `draw`를 부른다. 무거운 계산은 `analyze()`에서 끝낸다.

## 짧은 예

```json
"stage": {
  "question": "물을 더 부으면 넘칠까?",
  "knobs": [
    { "id": "inflow", "label": "붓는 양", "min": 0, "max": 10, "step": 1, "unit": "L/분", "value": 4 },
    { "id": "drain", "label": "빠지는 양", "min": 0, "max": 10, "step": 1, "unit": "L/분", "value": 3 }
  ],
  "presets": { "label": "미리 맞춘 값", "items": [
    { "id": "calm", "label": "잔잔함", "series": 1, "values": { "inflow": 2, "drain": 3 } },
    { "id": "flood", "label": "넘침", "series": 2, "values": { "inflow": 9, "drain": 3 } } ] },
  "metrics": [{ "key": "peak", "label": "가장 높은 물", "unit": "L", "better": "down" }],
  "charts": [{ "id": "level", "kind": "time", "title": "시간별 물 높이", "xLabel": "분", "unit": "L" }],
  "tasks": { "items": [
    { "title": "더 붓기", "text": "붓는 양을 9로 올려요.", "set": { "preset": "flood" }, "answer": "물이 {peak}L까지 올라요." },
    { "title": "빼는 쪽 늘리기", "text": "빠지는 양을 9로 올려요.", "from": { "preset": "flood" }, "set": { "values": { "drain": 9 } }, "answer": "{from.peak}L이던 물이 {peak}L에서 멈춰요." } ] }
}
```

```js
const MODEL = {
  analyze(v) {
    const level = [];
    let x = 0;
    for (let m = 0; m < 30; m += 1) { x = Math.max(0, Math.min(100, x + v.inflow - v.drain)); level.push(x); }
    return { duration: 30, metrics: { peak: Math.max(...level) }, charts: { level: { values: level, cap: 100, capLabel: '통 100L' } } };
  },
  checks() { return [{ name: '9 붓고 3 빼면 30분 뒤 100L', want: 100, got: MODEL.analyze({ inflow: 9, drain: 3 }).charts.level.values[29] }]; },
};
```

## 통과 기준

- `viz-build`가 `stage` 오류 없이 끝난다.
- `viz-check` FAIL 0. 본 파일과 게시용 사본(`--publish`) 둘 다다.
- `viz-run` FAIL 0: 콘솔 오류 0, 390·768·1280 × 밝음·어두움 넘침 0, 움직임 줄이기, 장면 id, `__vizCheck` 모두 ok. `__vizCheck`에는 `MODEL.checks()`와 틀의 두 줄(과제 답 계산값, 지표 카드)이 함께 든다.
- `ste-check` FAIL 0. 질문, 손잡이 이름, 그래프 제목, 과제 글과 답 글을 미리 그려서 함께 본다.
- layout-check(있을 때만) FAIL 0.
- 숫자: 글에 적은 숫자(정리, 오해, 과제 글)는 `checks()` 표에 있는 값이다.
- 조작: 손잡이를 바꾸면 카드와 그래프가 바로 바뀐다. 미리 맞춘 값, 실행·멈춤, Space, ←/→, 과제 단추가 움직인다. 헤드리스로 확인하는 예는 `test/lab.test.mjs`에 있다.
- 정직: 장치 그림이 모형과 다른 점(예: 지연 0인데 점이 날아감)을 `apparatus.note`나 `recap.simplified`에 적는다.
