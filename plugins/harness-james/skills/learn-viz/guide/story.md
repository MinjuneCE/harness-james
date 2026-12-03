# 형식 ① 스크롤 이야기형 (story)

비유는 그림책 넘기기예요. 글 카드가 고정 무대 옆을 지나가요. 스크롤하면 장면이 한 장씩 넘어가고, 무대 그림이 그 장면으로 바뀌어요.

## 목차

- [stage 칸](#stage-칸)
- [model.js](#modeljs)
- [짧은 예](#짧은-예)
- [통과 기준](#통과-기준)


- **넓은 화면(900px 이상):** 왼쪽에 글 카드, 오른쪽에 고정 무대가 있어요.
- **좁은 화면:** 무대가 위에 붙고, 글 카드가 그 아래로 지나가요.
- **장면 안의 진행:** 읽는 선이 카드 안에서 얼마나 내려왔는지를 `p`(0~1)로 재요. 무대는 `p`로 시간을 흘려요. 움직임 줄이기에서는 `p`가 늘 1이에요.

틀이 맡는 것과 개념마다 쓰는 것을 이렇게 나눠요.

| 틀이 맡아요 (`templates/story.*`) | 개념마다 써요 |
|---|---|
| 두 배치(넓음·좁음), 고정 무대 껍데기 | `stage.scenes[]`의 글 |
| 무대 머리: 장면 제목, 장면 바로 가기 단추 1…N | `stage.scenes[].stageTitle` |
| 진행 막대와 장면 눈금 | `stage.legend` 이름표 |
| 스크롤로 장면과 `p` 계산, 해시 `#scene-N`로 열기 | 글 안 조작(`controls`)의 글과 값 |
| 글 카드: "장면 n / N", 제목, 문단, 메모, 조작 | `model.js`: 무대 그림 코드와 숫자 확인 |
| 무대 도우미 `h`: SVG 만들기, 사이 움직임, 차트 말풍선, 결과 표시 점 | |

빌드는 글 카드, 무대 머리, 이름표, 조작의 글을 모두 HTML에 미리 그려요. 그래서 ste-check가 장면 글도 읽어요. 숨긴 글(꺼짐 안내, 조각 설명)도 HTML에 있어요.

## stage 칸

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `scenes` | 배열(2~12개) | 예 | 장면. 아래 표를 봐요 |
| `label` | 글 | 아니오 | 이야기 칸의 이름(화면 읽기 프로그램이 읽어요). 없으면 "이야기 N장면" |
| `hint` | 글(표기) | 아니오 | 이야기 위에 두는 한 줄 안내. 없으면 틀의 기본 안내 |
| `legend` | `[{mark, label}]` | 아니오 | 무대 아래 이름표. `mark`는 `idle`, `ok`, `fail`, `giveup`, `s1`~`s6`, `band`, `dash` 가운데 하나 |
| `legendScenes` | 장면 번호 배열 | 아니오 | 이름표를 보일 장면. 없으면 모든 장면 |
| `smallBelow` | 숫자(200~1200) | 아니오 | 무대 그림 칸이 이 폭(px)보다 좁으면 작은 그림으로 그려요. 기본 540 |

### scenes[] 한 장면

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `title` | 글(표기) | 예 | 카드 제목. `visual.json` 장면 제목도 이 글이에요 |
| `stageTitle` | 글 | 아니오 | 무대 머리에 보일 짧은 제목. 없으면 `title` |
| `covers` | 숫자 배열(1~3) | 아니오 | 이 장면이 다루는 `learn` 번호 |
| `text` | 배열 | 예 | 문단. 글 하나가 문단 하나예요. `{ "list": [글, …] }`는 점 목록이에요 |
| `note` | 글(표기) | 아니오 | 문단 아래 메모 한 줄. 왼쪽 줄로 돋보여요 |
| `controls` | 배열 | 아니오 | 카드 안 조작. 아래 "글 안 조작"을 봐요 |

### 글 안 조작 (controls)

조작의 상태는 `key`별로 모여 `MODEL.render`에 `controls` 객체로 가요. 예: `{ "jitter": true, "part": "cap" }`. 다른 장면의 조작을 누르면 그 장면으로 스크롤해요.

**켜고 끄기 (`type: "toggle"`)**

| 칸 | 꼭 | 뜻 |
|---|---|---|
| `key` | 예 | 상태 이름. 영어 소문자로 시작해요 |
| `on`, `off` | 예 | 켜졌을 때와 꺼졌을 때 단추 글 |
| `value` | 아니오 | 처음 상태. 기본 `true` |
| `hintOn`, `hintOff` | 아니오 | 단추 아래 안내. 상태에 맞는 글만 보여요 |

**조각 고르기 (`type: "chips"`)**

| 칸 | 꼭 | 뜻 |
|---|---|---|
| `key` | 예 | 상태 이름. 값은 고른 조각의 `id`예요. 고른 조각이 없으면 `""`예요 |
| `label` | 예 | 묶음 이름(화면 읽기 프로그램이 읽어요) |
| `items` | 예 | `{id, label, note}`는 누르는 조각, `{text}`는 누르지 않는 글이에요 |
| `style` | 아니오 | `"formula"`면 고정폭 글꼴의 공식 상자로 보여요 |
| `hint` | 아니오 | 아무것도 안 골랐을 때 설명 칸에 보일 글 |
| `value` | 아니오 | 처음 고른 조각의 `id` |

- 고른 조각을 다시 누르면 고르기가 풀려요.
- 같은 `key`의 조각 묶음을 잇달아 두면 한 묶음처럼 움직여요. 설명 칸(`note`)은 마지막 묶음 아래 하나만 생겨요. 공식이 두 줄일 때 써요.

## model.js

이 형식에서는 `model.js`가 무대 그림도 그려요. 그래도 `document`는 쓰지 않아요. 요소는 도우미 `h.svg`, `h.el`로 만들고, 만든 요소의 `setAttribute`, `classList`, `textContent`, `style.setProperty`, `dataset`만 써요.

| 이름 | 꼭 | 언제 부르나 | 할 일 |
|---|---|---|---|
| `MODEL.mount(root, h)` | 예 | 처음 한 번 | `root`(무대 그림 칸, 빈 `div`) 안에 그림 요소를 만들어요. `h.small`을 보고 크기를 골라요 |
| `MODEL.render(n, p, controls, h, info)` | 예 | 장면이 바뀔 때, 스크롤할 때, 조작을 바꿀 때, 크기가 바뀔 때 | 장면 `n`(1부터)의 진행 `p`(0~1)에 맞게 그려요 |
| `MODEL.resize(small, h)` | 아니오 | 그림 칸이 `smallBelow`를 넘나들 때 | 그림을 다시 만들어요. 바로 뒤에 `render`가 와요 |
| `MODEL.title(n, controls)` | 아니오 | `render` 뒤 | 무대 머리 제목을 바꿀 글. `null`이면 `stageTitle`을 써요 |
| `MODEL.checks()` | 숫자가 있으면 예 | viz-run | 숫자 확인 표 (data.md) |

`info`는 `{ why, prev, scenes }`예요.

- `why`: `init`(처음), `scene`(장면이 바뀜), `scroll`(같은 장면 안 스크롤), `control`(조작), `resize`, `motion`(움직임 줄이기 설정이 바뀜)
- `prev`: 앞 장면 번호, `scenes`: 장면 수

틀은 스크롤할 때 `render`를 자주 불러요. 그래서 `render`는 바뀐 것만 다시 그려요. 예를 들어 장면 키와 시각이 앞과 같으면, 바로 돌아가요.

### 도우미 h

| 이름 | 뜻 |
|---|---|
| `h.svg(tag, attrs, parent)`, `h.el(tag, attrs, parent)` | SVG 요소, HTML 요소를 만들어 붙여요. `attrs.text`는 글, `fill`·`stroke`에 `var(--…)`를 주면 style로 넣어요 |
| `h.clear(node)` | 안을 비워요 |
| `h.small` | 지금 작은 그림인지 |
| `h.series(i)` | 계열 색 `var(--s{i})`. i는 1부터 |
| `h.color(name)` | 토큰 색 `var(--name)`. 예: `h.color('band-alert')` |
| `h.fmt(x, d)` | 숫자를 천 단위 쉼표와 소수 `d`자리로. 값이 없으면 `–` |
| `h.esc(s)` | HTML 이스케이프. 말풍선 글에 써요 |
| `h.clamp(x, a, b)`, `h.ease(t)` | 범위 안으로 자르기, ease-out |
| `h.tween(ms, step)` | `step(0→1)`을 프레임마다 불러요. 움직임 줄이기면 `step(1)`만 불러요. 멈추는 함수를 돌려줘요 |
| `h.morph(key, 배열, paint, ms)` | 앞 값에서 새 배열로 바꾸며 `paint(값들)`을 불러요. 처음과 움직임 줄이기에서는 바로 끝 값이에요 |
| `h.morphValue(key)` | 지금 그린 값. `resize` 뒤 다시 그릴 때 써요 |
| `h.mark(parent, x, y, r)`, `h.setMark(g, 상태, 늦춤ms)` | 결과 표시 점. 상태 `idle`(작은 점), `ok`(● 초록), `fail`(✕ 빨강), `giveup`(▪ 회색) |
| `h.hover(svg, {count, at(i), pick(i)})` | 차트 말풍선. `data-i="i"`가 붙은 요소에 마우스를 올리거나 누르면, 말풍선을 띄워요. svg에 포커스를 두고 ←/→를 눌러도 띄워요. 자리는 `at(i)`가 돌려준 `{html, x, y}`(svg 좌표)예요. Esc, 포커스 잃기, 마우스 떠나기에 말풍선을 닫고 `pick(-1)`을 불러요 |
| `h.focusParts(svg, part)` | `data-part`가 `part`를 담은 무리만 밝히고 나머지를 흐리게 해요. `part`가 `""`면 모두 보여요 |
| `h.hideTips()` | 떠 있는 차트 말풍선을 모두 닫아요 |
| `h.controls`, `h.data` | 조작 상태 사본, `DATA.stage` |

### 틀이 주는 CSS 클래스

| 클래스 | 쓰임 |
|---|---|
| `st-svg` (`is-short`) | 그림 svg. 폭 100%, 높이는 화면 높이에 맞춰 줄어요. `is-short`는 낮은 그림(점 격자 같은 것) |
| `st-draw` | 그림 무리를 세로로 쌓는 칸 |
| `st-grid`, `st-axis`, `st-ref` | 눈금선, 축, 기준선(점선. 예: 처리량) |
| `st-band` | 경고 구간 음영(`--band-alert`) |
| `st-bar` (`is-future`, `is-hl`), `st-line`, `st-area`, `st-pt` | 계열 막대·선·면·점. 색은 그림 칸의 `--series`예요(`root.style.setProperty('--series', h.series(2))`) |
| `st-now` | 지금 시각 표시 |
| `st-hit` | 말풍선용 투명 칸(`data-i`를 달아요) |
| `t-strong`, `st-lbl` | 진한 글 |
| `st-metrics` | 지표 줄(`dl` > `div` > `dt`·`dd`) |
| `st-caption` | 작은 설명 글 |
| `mk mk-ok`, `mk mk-fail`, `mk mk-giveup` | 글 옆 결과 모양(공통 CSS) |

### 색

- 계열 색은 `--s1`부터 차례로 써요. 예: 고정 간격 `--s1`, 지수 백오프 `--s2`, 지터 `--s3`.
- 경고 구간은 `--band-alert`예요.
- `--ok`, `--fail`, `--giveup`은 모양(●, ✕, ▪)이나 글과 같이만 써요.

### 그림 글

모형이 그리는 글(축, 이름표, 지표, 말풍선)은 스크립트가 나중에 그려서 ste-check가 읽지 못해요. 짧은 이름씨로 써요. 문장으로 설명할 글은 `stage`의 카드 글에 둬요.

## 짧은 예

```json
"stage": {
  "legend": [{ "mark": "ok", "label": "성공" }, { "mark": "fail", "label": "실패" }],
  "scenes": [
    { "title": "모두 같이 보내요", "text": ["200개가 한꺼번에 보내요.", "**모두 실패해요.**"] },
    {
      "title": "흩뜨리면",
      "covers": [3],
      "text": ["보내는 순간을 무작위로 골라요."],
      "note": "처음 1초에는 오히려 더 자주 보내요.",
      "controls": [{ "type": "toggle", "key": "jitter", "on": "지터 켜짐", "off": "지터 꺼짐" }]
    }
  ]
}
```

```js
const MODEL = (() => {
  const V = {};
  return {
    mount(root, h) {
      V.svg = h.svg('svg', { class: 'st-svg', viewBox: '0 0 400 200', role: 'img', 'aria-label': '초당 호출 수' }, root);
      V.bars = [0, 1, 2].map((i) => h.svg('rect', { class: 'st-bar', x: 40 + i * 120, width: 80, y: 200, height: 0 }, V.svg));
      V.root = root;
    },
    render(n, p, controls, h) {
      const vals = n === 1 ? [200, 0, 0] : controls.jitter ? [90, 60, 50] : [200, 0, 0];
      V.root.style.setProperty('--series', h.series(n));
      h.morph('bars', vals, (v) => V.bars.forEach((b, i) => { b.setAttribute('y', 200 - v[i] * p); b.setAttribute('height', v[i] * p); }));
    },
    checks() { return [{ name: '장면 1 호출 수', want: 200, got: 200 }]; },
  };
})();
```

전체 예는 `examples/backoff-story/`에 있어요. 지수 백오프 다섯 장면이고, 공통 시뮬레이션 블록을 그대로 넣었어요.

## 통과 기준

- `viz-check`가 FAIL 0이에요. 게시용 사본(`--publish`)도 FAIL 0이에요.
- `viz-run`이 FAIL 0이에요.
  - 콘솔 오류가 0이에요.
  - 390·768·1280 × 밝음·어두움에서 가로 넘침이 0이에요.
  - 움직임 줄이기에서 도는 애니메이션이 0이에요.
  - 장면 id가 `visual.json`과 같아요.
  - `__vizCheck` 행이 모두 맞아요.
- `ste-check --quiet`가 FAIL 0이에요. 라틴 글자 기술 이름(base, cap, Retry-After 같은 것)은 처음 나온 자리에서 괄호로 풀어요. "-되다", "-어지다" 피동을 쓰지 않아요.
- layout-check가 있으면 390·768·1280에서 FAIL 0이에요.
- 손으로 볼 것:
  - 장면마다 스크롤하면 무대 제목, 바로 가기 단추, 진행 막대, 그림이 그 장면으로 바뀌어요.
  - 장면 안에서 스크롤하면 그림이 `p`를 따라 움직이고, 거꾸로 스크롤하면 되돌아가요.
  - 바로 가기 단추, 조작, 차트 말풍선(마우스와 ←/→)이 다 돌아요. Tab으로 모두 닿아요.
  - 아무것도 안 하면 화면이 그대로예요(자동 재생 없음).
  - 움직임 줄이기에서는 장면에 들어서자마자 끝 상태예요.
  - 좁은 화면에서 무대가 화면 절반을 크게 넘지 않아요. 카드 글은 무대 아래에서 읽어요.
  - `#scene-N` 주소로 열면 그 장면 카드가 무대 아래(좁은 화면) 또는 읽는 선(넓은 화면)에 와요.
