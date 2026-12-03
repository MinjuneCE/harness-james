# ③ 단계 재생형(replay) 채우기

비유는 경기 다시 보기다. 등장인물 2~4명이 메시지를 주고받는 과정을 한 장면씩 재생한다. "어떻게 돌아가?"를 묻는 개념(프로토콜, 처리 순서, 재시도)에 쓴다.

## 목차

- [화면과 장면](#화면과-장면)
- [틀이 하는 일](#틀이-하는-일)
- [stage 칸](#stage-칸)
- [model.js](#modeljs)
- [짧은 예](#짧은-예)
- [통과 기준](#통과-기준)


공통 칸(`title`, `definition`, `learn`, `terms`, `recap`, `sources`)은 [data.md](data.md)를 본다. 이 문서는 `stage`와 `model.js`만 다룬다. 다 채운 예는 `examples/backoff-replay/`(시간 축, 대기 막대, 갈림길 3개)와 `examples/oauth-code-flow/`(등장인물 4명, 시간 없음)이다.

## 화면과 장면

| 자리 | 내용 | 채우는 곳 |
|---|---|---|
| 재생 판 위 | 제목, 갈림길 고르기 | `stage.title`, `stage.branches[].label` |
| 등장인물 줄 | 이름, 맡은 일, 지금 상태. 누르면 "속 보기" 상자가 열린다 | `stage.actors`, 단계의 `states`, `inside` |
| 메시지 줄 | 시퀀스 그림. 최근 메시지 `wireRows`줄을 그린다. 지금 메시지는 알약이 화살표를 따라 간다 | 단계의 `from`, `to`, `label`, `reply`, `tone` |
| 상자 | 대기 막대, 메시지 원문, 메모 가운데 하나 | 단계의 `meter`, `note` |
| 자막 | "장면 N · 제목"과 설명 | 단계의 `title`, `text` |
| 시간 축 | 메시지 시각, 흐른 시간 막대, 지금 선 | `stage.timeline`, 단계의 `t`, `advance` |
| 결과 띠 | 성공 ●, 실패 ✕, 포기 ▪ 와 한 줄 | 단계의 `outcome` |
| 옆: 계산 상자 | 식 조각과 계산 줄 | `stage.calc`, 단계의 `calc` |
| 옆: 상태표 | 행을 더하거나 칸을 고친다. 바뀐 칸이 빛난다 | `stage.table`, 단계의 `rows` |
| 옆: 대본 | 장면 목록. 누르면 그 장면 끝으로 간다 | 단계의 `title` |

- 단계 하나가 장면 하나다. 장면 id는 `scene-N`이다.
- 첫 갈림길의 단계가 `scene-1`부터 번호를 받는다. 다음 갈림길은 자기 단계에만 새 번호를 받고, 그 장면에 `branch`(갈림길 이름)가 붙는다.
- `fork`로 앞 갈림길의 처음 몇 단계를 함께 쓸 수 있다. 함께 쓰는 단계는 번호도 같다. 예: 기본 7단계 가운데 6단계를 함께 쓰고 8단계를 더하면, 그 갈림길은 14장면이고 새 번호는 8개다.
- `#scene-N` 주소로 열면 그 장면을 가진 갈림길로 바꾸고 그 장면 끝으로 간다.

## 틀이 하는 일

- **재생 엔진** `engines/replay-engine.js`: 처음, 한 칸 뒤, 재생·멈춤, 한 칸 앞, 끌 수 있는 시간 막대, 빠르기 0.5×·1×·2×. 키보드는 Space(재생·멈춤), ←/→(한 칸), 시간 막대에서 Home/End다. 자동 재생은 없다.
- **움직임 줄이기:** 사이 움직임 없이 장면 끝에서 장면 끝으로 건너뛴다. 막대를 끌어도 가까운 장면 끝에 선다.
- **장면 안 시간(0~1):**
  - 메시지(`msg`): 0~0.42에 알약이 가고, 0.52~0.92에 응답이 돌아온다. 응답이 닿을 때 상태, 표, 결과가 바뀐다. `reply`가 없으면 0.52에 바뀐다.
  - 계산(`calc`): 0.04~0.5에 계산 줄이 하나씩 나오고, 같은 `part`의 식 조각이 빛난다. 0.5에 상태와 표가 바뀐다. 0.55~1에 대기 막대가 줄고 시간이 흐른다.
  - 메모(`note`): 0.3에 바뀐다.
- 상태, 속 보기, 표는 지금까지 지난 단계를 차례로 쌓아 그린다. 그래서 뒤로 가도 맞는 모습이 나온다.
- `window.__vizCheck()`에 갈림길마다 한 줄을 더한다: 단계의 `t`가 앞 단계 끝 시각(`t + advance`)과 이어지는지. `MODEL.times`가 있으면 갈림길마다 한 줄을 더 더한다: 그린 메시지 시각이 `MODEL.times(갈림길 id)`와 같은지.
- 본무대 글은 미리 그린다: 제목, 갈림길 이름, 등장인물, 첫 장면 자막, 계산 상자 제목, 표 머리, 첫 갈림길의 대본(제목과 설명). 다른 갈림길에만 있는 글은 `ste-check <viz.json> --format json`으로 본다.

## stage 칸

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `title` | 글(표기) | 아니오 | 재생 판 제목. 없으면 "다시 보기" |
| `actors` | 배열 2~4개 | 예 | 등장인물. 아래 표 |
| `branches` | 배열 1~6개 | `steps`가 없으면 예 | 갈림길. 첫째가 기본이다 |
| `steps` | 배열 | `branches`가 없으면 예 | 갈림길 없이 단계만 쓸 때 |
| `branchLabel` | 글 | 아니오 | 갈림길 고르기 이름. 없으면 "갈림길" |
| `wireRows` | 정수 | 아니오 | 메시지 줄에 보일 줄 수. 없으면 5 |
| `timeline` | 객체 | 아니오 | 시간 축. `{unit, label, advance, ok, fail, max}`. 단계에 `t`가 있어야 그린다 |
| `meter` | 객체 | 아니오 | 대기 막대 이름표. `{label, band, pick, unit}` |
| `calc` | 객체 | 아니오 | 계산 상자. `{title, hint, empty, formula: [{text, part?}]}` |
| `table` | 객체 | 아니오 | 상태표. `{title, hint, columns: [글…], empty}` |

### actors

| 칸 | 꼴 | 뜻 |
|---|---|---|
| `id` | 글 | 영어 소문자, 숫자, `-`, `_`. 단계의 `from`, `to`, `states`, `inside`가 가리킨다 |
| `name` | 글(표기) | 이름. 짧게 쓴다(4명이면 390px 폭에서 칸이 85px 안팎이다) |
| `role` | 글(표기) | 맡은 일 한 줄 |
| `icon` | 글 | `server`, `api`, `browser`, `app`, `user`, `db`, `lock` 가운데 하나 |
| `state` | 글(표기) | 처음 상태 |
| `insideTitle` | 글(표기) | 속 보기 상자 제목. 없으면 "이름 속" |
| `inside` | `[{k, v}]` | 처음 속 보기 줄 |

### branches

| 칸 | 꼴 | 뜻 |
|---|---|---|
| `id` | 글 | 영어 소문자, 숫자, `-`, `_`. `MODEL.times`의 인자가 된다 |
| `label` | 글(표기) | 갈림길 이름. 물음 꼴도 된다("끝까지 실패하면?") |
| `fork` | `{from, after}` | 앞 갈림길 `from`의 처음 `after`단계를 함께 쓴다 |
| `calcOff` | `[part…]` | 이 갈림길에서 지운 줄을 긋는 식 조각(예: 지터를 끈 갈림길의 `rand`) |
| `steps` | 배열 | 이 갈림길이 더하는 단계 |

### 단계(steps의 한 칸)

`from`과 `to`가 있으면 메시지, `calc`나 `meter`가 있으면 계산, 둘 다 없으면 메모다. `kind`로 직접 정해도 된다.

| 칸 | 꼴 | 뜻 |
|---|---|---|
| `title` | 글(표기) | 장면 제목. 대본과 `visual.json`에 나온다 |
| `text` | 글(표기) | 자막 설명. 한 문장에 한 정보만 담는다 |
| `covers` | 배열 | 다루는 `learn` 번호 |
| `from`, `to` | 등장인물 id | 보내는 쪽, 받는 쪽 |
| `label` | 글 | 메시지 이름. 화살표 위에 나온다. 16자 안팎으로 쓴다 |
| `reply` | `{label, tone}` | 같은 장면에서 돌아오는 응답. `tone`은 `ok`, `fail`, `info` |
| `tone` | `ok`, `fail`, `info` | 응답을 따로 한 단계로 쓸 때 그 메시지의 성격 |
| `note` | 글(표기) | 상자에 보일 원문이나 메모. 메시지면 응답이 닿은 뒤에 보인다 |
| `t` | 숫자 | 이 단계가 시작하는 시각. 없으면 앞 단계 끝 시각 |
| `advance` | 숫자 | 이 단계 동안 흐르는 시간(예: 기다림) |
| `calc` | `{lines: [{code, note?, part?, total?}], hint?}` | 계산 줄. `code`는 고정폭으로 나온다. `part`가 `stage.calc.formula`의 같은 조각을 빛낸다. `total`은 맨 아래 합 줄이다 |
| `meter` | `{caption, value, band?, pick?, mark?, max?, countdown?}` | 대기 막대. `value`만큼 채우고 장면 끝까지 0으로 줄인다(`countdown: false`면 그대로). `band`는 뽑을 수 있는 범위, `pick`은 뽑은 값, `mark`는 `{at, label}` 점선이다 |
| `states` | `{등장인물 id: 글}` | 바뀐 상태 |
| `inside` | `{등장인물 id: [{k, v}]}` | 속 보기 줄. 같은 `k`는 바꾸고 새 `k`는 더한다 |
| `rows` | `[{key, cells}]` | 상태표. 같은 `key`면 그 행을 고친다. `cells`의 `null`은 그대로 둔다. 칸은 글이나 `{text, mark}`(`mark`: `ok`, `fail`, `giveup`)다 |
| `outcome` | `{tone, text}` | 결과 띠. `tone`은 `ok`, `fail`, `giveup` |

- 색: 성공·실패·포기 색은 늘 모양(●, ✕, ▪)과 같이 나온다. 흐른 시간 막대와 대기 막대는 갈림길 차례대로 `--s1`, `--s2` …를 쓴다.
- 영어 기술 이름(헤더, 매개변수)은 `` `code` ``로 적으면 ste-check가 풀이를 묻지 않는다. 글에 처음 나오는 영어 이름은 바로 뒤 괄호로 풀이한다.

## model.js

없어도 된다. 대본에 숫자가 있으면 그 숫자를 계산하는 코드를 둔다.

- `MODEL.checks()`: 출처나 브리프의 숫자(`want`)와 계산값(`got`)을 맞댄다.
- `MODEL.times(갈림길 id)`(선택): 그 갈림길 메시지 시각 배열. 틀이 그린 `t`와 맞대 본다.

## 짧은 예

```json
"stage": {
  "actors": [
    { "id": "me", "name": "우리 서버", "icon": "server", "state": "n = 0" },
    { "id": "api", "name": "받는 서버", "icon": "api", "state": "상태 모름" }
  ],
  "timeline": { "unit": "초", "advance": "기다린 시간" },
  "table": { "columns": ["시도", "받은 응답"] },
  "branches": [{ "id": "main", "label": "기본", "steps": [
    { "title": "요청 1 → 503", "text": "서버가 멈춰 있어요.", "from": "me", "to": "api", "label": "요청 1", "t": 0,
      "reply": { "label": "503", "tone": "fail" }, "states": { "api": "멈춤" },
      "rows": [{ "key": "1", "cells": ["1", { "text": "503", "mark": "fail" }] }] },
    { "title": "1초 기다려요", "advance": 1, "meter": { "caption": "상한 1초", "value": 1 } },
    { "title": "요청 2 → 200", "from": "me", "to": "api", "label": "요청 2", "t": 1,
      "reply": { "label": "200", "tone": "ok" }, "outcome": { "tone": "ok", "text": "성공: 1초 뒤" } }
  ] }]
}
```

## 통과 기준

- `viz-build`가 `stage` 오류 없이 끝난다.
- `viz-check` FAIL 0. 본 파일과 게시용 사본(`--publish`) 둘 다다.
- `viz-run` FAIL 0: 콘솔 오류 0, 390·768·1280 × 밝음·어두움 넘침 0, 움직임 줄이기, 장면 id, 갈림길 해시, `__vizCheck` 모두 ok.
- `ste-check <visual.html> --quiet` FAIL 0. 다른 갈림길 글은 `ste-check <viz.json> --format json`으로 읽어 본다. json 꼴은 `[[용어]]`와 `code` 칸까지 기술 이름으로 세니, K2는 페이지 쪽 결과로 판단한다.
- layout-check(있을 때만) FAIL 0.
- 숫자: 대본의 시각이 앞 장면에서 이어진다. 글에 적은 숫자는 `MODEL.checks()`에 있다.
- 조작: Space, ←/→, 시간 막대 끌기, 갈림길 바꾸기, 등장인물 속 보기가 움직인다. 헤드리스 확인 예는 `test/replay.test.mjs`에 있다.
- 정직: 메시지가 움직이는 시간처럼 모형과 다른 점을 `recap.simplified`에 적는다.
