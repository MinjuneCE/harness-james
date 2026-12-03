# ⑤ 나란히 비교형(compare) 채우기

비유는 두 길 동시 경주다. 두 줄에 서로 다른 방식을 놓고, 같은 상황을 같은 시계로 돌린다. "뭐가 나아?"를 묻는 개념에 쓴다. 숫자는 늘 `model.js`가 계산한다. 그래서 `model.js`가 꼭 있어야 한다.

## 목차

- [화면과 장면](#화면과-장면)
- [틀이 하는 일](#틀이-하는-일)
- [stage 칸](#stage-칸)
- [model.js](#modeljs)
- [짧은 예](#짧은-예)
- [통과 기준](#통과-기준)


공통 칸은 [data.md](data.md)를 본다. 이 문서는 `stage`와 `model.js`만 다룬다. 다 채운 예는 `examples/backoff-compare/`다.

## 화면과 장면

| 자리 | 내용 | 채우는 곳 |
|---|---|---|
| 설정 줄 | 상황 고르기, 보기 범위, "차이만 보기" 단추 | `stage.situations`, `stage.ranges`, `stage.diffLabel` |
| 결론 | 한 줄과 덧붙임. 계산값으로 채운다 | `stage.verdict` |
| 두 줄 | 줄마다 방식 고르기, 누적 수, 요청 띠, 시간별 막대 그래프 | `stage.options`, `stage.lanes`, `stage.counters`, `stage.strip`, `stage.series` |
| 차이만 보기 | 두 줄의 시간별 값을 한 축에 겹치고 차이를 음영으로 칠한다 | `stage.series` |
| 재생 | 재생 엔진과 장면 목록. 장면 끝은 시각이다 | `situations[].scenes` |
| 지표 비교 | 지표마다 두 막대와 "✓ 더 나음"·"같음", 숫자 표 | `stage.metrics` |

- 장면은 상황마다 따로 있다. 처음 상황(`stage.situation`, 없으면 첫째)의 장면이 `scene-1`부터 번호를 받는다. 다른 상황의 장면은 다음 번호를 받고 `branch`(상황 이름)가 붙는다.
- `#scene-N`으로 열면 그 장면의 상황으로 바꾸고 그 장면 끝 시각으로 간다.

## 틀이 하는 일

- 두 줄은 `ReplayEngine` 하나를 같이 쓴다. 시계는 초 단위이고, 보기 범위 전체를 `playSeconds`(기본 10초)에 재생한다.
- 처음에는 끝 상태(보기 범위 전체)를 보여 준다. 자동 재생은 없다. 재생을 누르면 0부터 간다. 움직임 줄이기면 장면 끝에서 장면 끝으로 건너뛴다.
- 키보드는 Space(재생·멈춤), ←/→(한 칸)다. 방식 고르기, 상황, 보기 범위, 차이만 보기는 모두 Tab으로 닿는다.
- 방식, 상황, 보기 범위를 바꾸면 그래프, 지표, 결론, 숫자 표를 다시 그리고 끝 상태로 간다.
- 색: 방식은 `options` 차례대로 `--s1`, `--s2` …를 쓴다. 차이만 보기에서 오른쪽 줄은 점선이다. 경고 구간은 `--band-alert`다. 성공·실패·포기 색은 모양(●, ✕, ▪)과 같이 나온다.
- 그래프에 마우스를 두면 말풍선이 뜬다: 막대는 그 1초의 값, 요청 띠는 가장 가까운 표시의 `tip`.
- `window.__vizCheck()`에 줄을 더한다: 화면의 지표 숫자가 `MODEL.run()`과 같은지(지표 × 두 줄), 숫자 표가 `perSec`과 같은지, 결론이 비지 않았는지.

## stage 칸

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `title` | 글(표기) | 아니오 | 본무대 제목(화면 읽기용) |
| `options` | `[{key, label, tags?}]` 2~6개 | 예 | 비교할 방식. `key`가 `MODEL.run`의 첫 인자다. `tags`는 결론 조건 `tag:`에 쓴다 |
| `lanes` | `[왼쪽 key, 오른쪽 key]` | 예 | 처음 두 줄의 방식 |
| `laneNames` | `[글, 글]` | 아니오 | 두 줄 이름. 없으면 "왼쪽", "오른쪽" |
| `situations` | `[{key, label, desc?, scenes}]` | 예 | 상황. `key`가 `MODEL.run`의 둘째 인자다 |
| `situation` | 글 | 아니오 | 처음 상황 key |
| `situationLabel`, `rangeLabel` | 글 | 아니오 | 고르기 이름. 없으면 "상황", "보기 범위" |
| `ranges` | `[{value, label}]` | 예 | 보기 범위(초, 정수). 첫째가 처음 값이다 |
| `unit` | 글 | 아니오 | 시간 단위. 없으면 "초" |
| `playSeconds` | 숫자 | 아니오 | 보기 범위를 재생하는 데 걸리는 실제 초 |
| `strip` | 객체 | 아니오 | 요청 띠. `{caption, first, last, beyond}`. 빼면 띠를 그리지 않는다 |
| `series` | 객체 | 예 | 시간별 그래프. `{title, name, capLabel, bandLabel}` |
| `legend` | 객체 | 아니오 | 표시 뜻. `{ok, fail, giveup, band, now}` |
| `counters` | `[{key, text, mark?}]` | 아니오 | 줄 위 누적 수. `key`는 `run().cum`의 배열 이름 |
| `metrics` | 배열 | 예 | 지표. 아래 표 |
| `metricsTitle`, `metricsHint` | 글 | 아니오 | 지표 칸 제목과 안내 |
| `diffLabel`, `diffTitle` | 글 | 아니오 | 차이만 보기 단추와 칸 제목 |
| `verdict` | `{line, notes}` | 예 | 결론 규칙. 아래 "결론" |

- 자리 글에 `{이름}`을 쓰면 값이 들어간다: `strip.caption`과 `strip.last`는 `{total}`, `{rows}`, `strip.beyond`는 `{range}`, `{n}`(범위 뒤 호출 수), `series.capLabel`은 `{cap}`, `counters[].text`는 `{n}`.

### situations[].scenes

| 칸 | 꼴 | 뜻 |
|---|---|---|
| `title` | 글(표기) | 장면 제목 |
| `text` | 글(표기) | 지금 장면일 때 목록에 보이는 설명 |
| `end` | 숫자 또는 `null` | 장면이 끝나는 시각. 앞 장면보다 커야 한다. 마지막 장면은 `null`(보기 범위 끝)로 둔다 |
| `covers` | 배열 | 다루는 `learn` 번호 |

### metrics

| 칸 | 꼴 | 뜻 |
|---|---|---|
| `key` | 글 | `MODEL.run().metrics`의 이름 |
| `name` | 글(표기) | 지표 이름 |
| `names` | `{상황 key: 이름}` | 상황마다 다른 이름(예: 멈춤 상황만 "돌아온 뒤 최대 부하") |
| `unit` | 글 | 값 뒤에 붙는 단위 |
| `better` | `"high"` 또는 `"low"` | 많을수록 좋은지, 적을수록 좋은지 |
| `note` | 글(표기) | 이름 아래 작은 글. 없으면 "많을수록 좋아요"나 "적을수록 좋아요" |
| `digits` | 0~4 | 소수 자리. 없으면 정수는 0, 아니면 1 |

### 결론

`verdict.line`은 첫째로 맞는 규칙 하나를, `verdict.notes`는 맞는 규칙을 모두 보인다. 규칙은 `{if, text}`다. `if`는 조건 글 하나나 배열이고, 모두 맞아야 한다. `line`의 마지막 규칙은 `if` 없이 둔다.

| 조건 | 맞을 때 |
|---|---|
| `same` | 두 줄이 같은 방식이다 |
| `equal:a,b` | 지표 a, b가 두 줄에서 모두 같다 |
| `differ:a` | 지표 a가 두 줄에서 다르다 |
| `situation:x,y` | 지금 상황이 x나 y다 |
| `gap:a>5` | 두 줄의 지표 a 차이가 5보다 크다 |
| `tag:t` | 한 줄만 태그 t가 붙은 방식이다 |
| `tagmore:t:a` | 태그 t가 붙은 한 줄의 지표 a가 다른 줄보다 크다 |

- 조건 앞에 `!`를 붙이면 뒤집는다(`!same`).
- 조건의 지표는 `metrics`에 없어도 된다. `MODEL.run().metrics`에 있으면 된다.

`text`에 쓰는 자리:

| 자리 | 들어가는 것 |
|---|---|
| `{sit}` | 상황 이름 |
| `{L}`, `{R}` | 왼쪽·오른쪽 방식 이름 |
| `{L.a}`, `{R.a}` | 그 줄의 지표 a 값(단위 없이) |
| `{name.a}` | 지표 a 이름(상황에 맞춘 것) |
| `{best.a}`, `{worse.a}` | 지표 a가 더 나은 줄, 못한 줄의 방식 이름 |
| `{gap.a}` | 두 줄 지표 a의 차이 |
| `{tag}`, `{untag}`, `{tag.a}`, `{untag.a}` | `tag:`·`tagmore:` 조건이 고른 줄의 이름과 값 |
| `{…\|이/가}` | 값 뒤에 받침에 맞는 조사를 붙인다(`은/는`, `을/를`도 된다) |

## model.js

`MODEL.run(optionKey, situationKey)`가 꼭 있어야 한다. 같은 인자에는 같은 결과를 준다(틀이 기억해 둔다).

| 돌려주는 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `perSec` | 숫자 배열 | 예 | 1초마다의 값(막대, 차이 그래프, 숫자 표). 가장 큰 보기 범위만큼 길어야 한다 |
| `okSec`, `failSec` | 숫자 배열 | 아니오 | 1초마다 성공·실패 수(막대 말풍선) |
| `metrics` | `{이름: 숫자 또는 null}` | 예 | 지표 값. 보기 범위와 상관없이 전체 계산 기준이다 |
| `cum` | `{tick, 이름: 배열…}` | 아니오 | 누적 수. 배열의 k번째는 `k × tick`초까지의 수다. `counters`가 쓴다 |
| `total` | 숫자 | 아니오 | 전체 수(요청 띠 이름표) |
| `rows`, `marks` | 숫자, `[{t, row, result, tip?}]` | 아니오 | 요청 띠. `row`는 0부터, `result`는 `ok`, `fail`, `giveup` |
| `capacity` | 숫자 | 아니오 | 그래프의 점선(예: 처리량) |
| `band` | `[시작, 끝]` | 아니오 | 경고 구간 음영(예: 서버가 멈춘 시간) |
| `horizon` | 숫자 | 아니오 | 계산한 초. 없으면 `perSec` 길이 |

- `MODEL.checks()`에 출처나 브리프의 숫자를 적는다. 화면 숫자는 틀이 `run()`과 맞대 본다.
- 공유 시뮬레이션이 있으면 그 블록을 고치지 않고 그대로 넣는다. 예는 `examples/backoff-compare/model.js`다.

## 짧은 예

```json
"stage": {
  "options": [{ "key": "a", "label": "줄 서기" }, { "key": "b", "label": "번호표" }],
  "lanes": ["a", "b"],
  "situations": [{ "key": "rush", "label": "점심", "scenes": [{ "end": 5, "title": "손님이 몰려요" }, { "end": null, "title": "줄이 줄어요" }] }],
  "ranges": [{ "value": 30, "label": "30분" }],
  "unit": "분",
  "series": { "title": "분당 들어온 손님", "name": "손님" },
  "metrics": [{ "key": "wait", "name": "평균 대기", "unit": "분", "better": "low" }],
  "verdict": { "line": [{ "if": "same", "text": "{sit}: 두 줄이 같아요." }, { "text": "{sit}: 평균 대기 {L.wait}분 대 {R.wait}분이에요." }] }
}
```

```js
const MODEL = {
  run(option, situation) {
    const perSec = Array.from({ length: 30 }, (_, i) => (i < 5 ? 6 : 1));
    return { perSec, metrics: { wait: option === 'a' ? 12 : 7 } };
  },
  checks() { return [{ name: '번호표 평균 대기', want: 7, got: MODEL.run('b', 'rush').metrics.wait }]; },
};
```

## 통과 기준

- `viz-build`가 `stage` 오류 없이 끝난다.
- `viz-check` FAIL 0. 본 파일과 게시용 사본(`--publish`) 둘 다다.
- `viz-run` FAIL 0: 콘솔 오류 0, 390·768·1280 × 밝음·어두움 넘침 0, 움직임 줄이기, 장면 id, 상황 해시, `__vizCheck` 모두 ok.
- `ste-check <visual.html> --quiet` FAIL 0. 결론 규칙, 장면 설명처럼 스크립트가 그리는 글은 `ste-check <viz.json> --format json`으로 읽어 본다.
- layout-check(있을 때만) FAIL 0.
- 숫자: 정리와 오해에 적은 숫자는 `MODEL.checks()`에 있다. 화면 지표는 `run()`과 같다.
- 조작: 재생·멈춤, Space, ←/→, 시간 막대 끌기, 방식 바꾸기, 상황 바꾸기, 보기 범위, 차이만 보기가 움직인다. 헤드리스 확인 예는 `test/compare.test.mjs`에 있다.
- 정직: 모형이 단순화한 것(처리량 고정, 시드 하나, 계산 단위)을 `recap.simplified`에 적는다.
