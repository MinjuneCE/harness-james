# 입력 꼴: viz.json과 model.js

페이지 하나는 원본 폴더 하나에서 나온다. 원본 폴더에는 `viz.json`이 꼭 있고, `model.js`는 숫자를 계산할 때만 둔다.

## 목차

- [viz.json (schema `learn-viz-src/1`)](#vizjson-schema-learn-viz-src1)
- [글 표기](#글-표기)
- [model.js](#modeljs)
- [글 검사](#글-검사)
- [토큰](#토큰)
- [틀이 지킬 것](#틀이-지킬-것)


```
<원본 폴더>/
  viz.json    공통 칸 + stage(형식마다 다름)
  model.js    (선택) 계산 코드. 전역 MODEL을 정의한다
```

`node bin/viz-build.mjs <원본 폴더> --out <개념 폴더>`가 이 둘을 읽어 `visual.html`과 `visual.json`을 만든다. 칸이 틀리면 빌드가 멈추고 고칠 곳을 한국어로 알려 준다.

## viz.json (schema `learn-viz-src/1`)

| 칸 | 꼴 | 꼭 | 뜻 |
|---|---|---|---|
| `schema` | `"learn-viz-src/1"` | 예 | 입력 꼴 판 |
| `slug` | 글 | 예 | 영어 소문자, 숫자, `-`만 쓴다. 40자 이하. `-`로 시작하지 않는다. 폴더와 게시 이름에 쓴다 |
| `title` | 글 | 예 | 개념 이름. 머리의 큰 제목이다 |
| `docTitle` | 글 | 예 | 페이지 `<title>`. 2~4낱말(띄어쓰기로 센다) |
| `format` | 글 | 예 | `story`, `lab`, `replay`, `anatomy`, `compare` 가운데 하나 |
| `reason` | `{kind, text}` | 예 | 맨 위 띠에 적는 고른 이유. `kind`는 `"auto"`(스킬이 골랐다)나 `"requested"`(`--format`으로 받았다) |
| `definition` | 글(표기) | 예 | 한 줄 정의 |
| `learn` | 글(표기) 3개 | 예 | "이 페이지를 보면 알게 되는 것". 꼭 3개 |
| `terms` | `{id: {name, def}}` | 예 | 용어. 용어가 없으면 `{}`. id는 영어 소문자, 숫자, `-`, `_` |
| `recap.core` | 글(표기) 3개 | 예 | 핵심 3줄 |
| `recap.myths` | `{claim, fix}` 1~2개 | 예 | 흔한 오해(`claim`)와 바로잡은 말(`fix`) |
| `recap.simplified` | 글(표기) 1개 이상 | 예 | 이 모형이 단순화한 것 |
| `sources` | `{label, url}` 1개 이상 | 예 | 출처. `url`은 `http://`나 `https://`로 시작한다 |
| `quizCommand` | 글 | 아니오 | 다음 단계 단추가 복사할 명령. 없으면 `/harness-james:learn-ste quiz <title>` |
| `stage` | 객체 | 예 | 본무대 내용. 형식마다 다르다. `guide/<형식>.md`를 본다 |

고른 이유 예:

- `{"kind": "auto", "text": "과정을 다루는 개념이라 단계 재생형으로 보여 줘요."}`
- `{"kind": "requested", "text": "요청하신 단계 재생형이에요."}`

형식 배지는 `format`에서 나온다. 직접 적지 않는다.

| format | 배지 |
|---|---|
| story | 형식 ① 스크롤 이야기형 |
| lab | 형식 ② 실험실형 |
| replay | 형식 ③ 단계 재생형 |
| anatomy | 형식 ④ 분해도형 |
| compare | 형식 ⑤ 나란히 비교형 |

예:

```json
{
  "schema": "learn-viz-src/1",
  "slug": "backoff-jitter",
  "title": "지수 백오프와 지터",
  "docTitle": "지수 백오프와 지터",
  "format": "replay",
  "reason": { "kind": "auto", "text": "과정을 다루는 개념이라 단계 재생형으로 보여 줘요." },
  "definition": "실패한 요청을 다시 보낼 때 기다리는 시간을 점점 늘리고([[backoff]]) 조금씩 흩뜨리는([[jitter]]) 방법이에요.",
  "learn": ["실패할 때마다 다음 대기를 어떻게 계산하는지", "[[jitter]]가 대기 시간을 어떻게 흩뜨리는지", "[[retry-after]]가 언제 끼어드는지"],
  "terms": {
    "backoff": { "name": "지수 백오프", "def": "실패할 때마다 대기 상한을 두 배로 늘리는 방법이에요." },
    "jitter": { "name": "지터", "def": "대기 시간에 무작위 값을 섞는 일이에요." },
    "retry-after": { "name": "Retry-After", "def": "다시 보내기 전에 기다릴 시간을 알려 주는 응답 머리글이에요." }
  },
  "recap": {
    "core": ["…", "…", "…"],
    "myths": [{ "claim": "지터를 켜면 한 사람이 더 빨리 성공한다.", "fix": "**한 사람에겐 운이에요.** 지터는 여러 사람의 재시도를 흩뜨려요." }],
    "simplified": ["네트워크 지연은 0이에요."]
  },
  "sources": [{ "label": "AWS Architecture Blog, Exponential Backoff And Jitter", "url": "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/" }],
  "stage": { }
}
```

## 글 표기

`viz.json`의 모든 글 칸(`stage` 안도 같다)에 아래 표기를 쓸 수 있다. 나머지 글자는 모두 그대로 보인다. `<b>`처럼 적어도 태그가 되지 않는다.

| 적는 것 | 보이는 것 |
|---|---|
| `[[jitter]]` | 용어 `terms.jitter.name`. 점선 밑줄이 생기고, 마우스나 포커스를 두면 설명 말풍선이 뜬다 |
| `[[jitter\|흩뜨리기]]` | 같은 용어인데 "흩뜨리기"라고 보인다 |
| `**굵게**` | 굵은 글 |
| `` `wait` `` | 고정폭 코드. 안의 `[[…]]`와 `**`는 표기로 보지 않는다 |
| `\*`, `\[`, `` \` ``, `\\`, `\]`, `\|` | 그 글자 하나 |

- 없는 용어 id를 가리키면 빌드가 멈춘다.
- 용어 설명(`terms.*.def`) 안에는 `[[…]]`를 쓰지 않는다. 굵게와 코드는 쓴다.
- 링크 표기는 없다. 바깥 주소는 `sources`에만 둔다.

## model.js

숫자를 보여 주는 페이지는 계산 코드를 `model.js`에 둔다. 빌드가 페이지 안에 그대로 넣는다.

- 브라우저 JS다. `import`, `export`, `fetch`, `document`를 쓰지 않는다(그리기는 형식 틀이 한다).
- 전역 `MODEL` 객체를 정의한다: `const MODEL = { … };`
- 숫자 확인 표는 `MODEL.checks()`가 돌려준다. 행 꼴은 `{name, want, got}`다.
  - `want`는 표에 적은 값, `got`은 모형이 계산한 값이다.
  - 둘 다 숫자면 차이가 `tol`(기본 1e-9) 안일 때 맞다. 아니면 JSON으로 같을 때 맞다. `ok: true|false`를 직접 줘도 된다.
- 페이지는 `window.__vizCheck()`로 `[{name, want, got, ok}]`를 돌려준다. viz-run이 모든 행이 `ok`인지 본다.
- `</script`와 `<!--` 글자는 쓰지 않는다(빌드가 멈춘다).
- 형식마다 `MODEL`에 더 둘 함수가 있다. 자세히는 형식 안내서를 본다.
  - story: `model.js`가 무대 그림도 그린다. `document` 대신 도우미 `h`(`h.svg`, `h.el` 등)로 요소를 만든다(`MODEL.mount`, `MODEL.render`, [story.md](story.md)).
  - lab: `MODEL.draw(g, result, t, h)`가 장치를 그린다([lab.md](lab.md)).
  - anatomy: `MODEL.chart(g, state)`가 그래프 `svg`를 그린다([anatomy.md](anatomy.md)).
  - compare: `MODEL.run(optionKey, situationKey)`가 결과를 낸다([compare.md](compare.md)).

```js
const MODEL = {
  ceiling(n, base = 1, cap = 32) { return Math.min(cap, base * 2 ** n); },
  checks() {
    return [
      { name: '3번째 실패 뒤 상한', want: 8, got: MODEL.ceiling(3) },
      { name: '상한은 32초에서 멈춘다', want: 32, got: MODEL.ceiling(9) },
    ];
  },
};
```

## 글 검사

페이지 글은 한국어 STE 규칙을 따른다. 빌드한 뒤 아래로 확인한다. FAIL이 0이어야 한다.

```
node <learn-ste>/bin/ste-check.mjs <개념 폴더>/visual.html --quiet
```

`<learn-ste>`는 같은 플러그인의 learn-ste 스킬 폴더다. 실제 경로는 SKILL.md 명령 블록의 ste-check 줄에 있다.

- ste-check는 HTML에 바로 있는 글만 읽는다. 스크립트가 나중에 그리는 글은 읽지 못한다.
- 그래서 틀(맨 위 띠, 머리, 정리, 아래띠)은 빌드할 때 미리 그려 둔다. 본무대 글도 검사받으려면 형식 틀이 `stageHtml`로 미리 그린다(아래 "틀이 지킬 것").
- 출처 목록과 복사할 명령은 `data-ste="skip"`이라 검사하지 않는다.

## 토큰

색은 [build.md의 토큰 표](build.md#토큰-다섯-틀-공통-framecommoncss)만 쓴다. `frame/common.css`에 들어 있고, viz-check가 값을 맞대 본다.

## 틀이 지킬 것

형식 틀(`templates/<format>.html`, `templates/<format>.mjs`)을 만드는 쪽이 읽는다. 시작점은 `frame/skeleton.html`이다. 그대로 복사해 CSS, 본무대, JS만 더한다.

### 자리표 (`templates/<format>.html`)

자리표는 한 번씩만 둔다. 빌드가 채우지 못한 자리표가 남거나 모르는 자리표가 있으면 멈춘다.

| 자리표 | 꼭 | 둘 곳 | 채우는 것 |
|---|---|---|---|
| `<!--@@TITLE@@-->` | 예 | `<title>` 안 | `docTitle` |
| `/*@@COMMON_CSS@@*/` | 예 | 첫 `<style>` 맨 앞 | `frame/common.css` |
| `<!--@@FRAME_TOP@@-->` | 예 | `.wrap` 안, `<main>` 앞 | 맨 위 띠 `#viz-band`와 머리 `#viz-head` |
| `<!--@@STAGE@@-->` | 아니오 | `<main id="viz-stage">` 안 | `.mjs`의 `stageHtml()` 결과 |
| `<!--@@FRAME_BOTTOM@@-->` | 예 | `.wrap` 안, `</main>` 뒤 | 정리 `#viz-recap`과 아래띠 `#viz-foot` |
| `/*@@DATA@@*/` | 예 | `<script type="application/json" id="viz-data">` 안 | `viz.json` 전체(JSON, `<`·`>`·`&`는 `<` 꼴로 바꾼다) |
| `/*@@SCENES@@*/` | 예 | `<script type="application/json" id="viz-scenes">` 안 | `scenesOf()` 결과 |
| `/*@@MODEL@@*/` | 예 | 따로 둔 `<script>` 안 | `model.js`. 없으면 `const MODEL = null;` |
| `/*@@COMMON_JS@@*/` | 예 | 틀 JS가 든 `<script>` 맨 앞 | `frame/common.js` |
| `/*@@ENGINE@@*/` | `engine`을 내보내면 예 | `COMMON_JS` 바로 뒤 | `engines/<이름>` |

### 틀이 그리는 자리 (손대지 않는다)

빌드가 미리 그린다. 형식 틀은 이 id를 다시 쓰거나 지우지 않는다. viz-check와 viz-run이 이 id로 확인한다.

| id | 내용 |
|---|---|
| `#viz-root` | 바깥 `div.wrap` (skeleton에 있다) |
| `#viz-band` › `#viz-badge`, `#viz-reason` | 형식 배지, 고른 이유 |
| `#viz-head` › `#viz-title`, `#viz-definition`, `#viz-learn` | 개념 이름, 한 줄 정의, 알게 되는 것 3가지 |
| `#viz-stage` | `<main>`. 형식 틀의 본무대. 이 안만 형식 틀 몫이다 |
| `#viz-recap` › `#viz-core`, `#viz-myths`, `#viz-simplified` | 정리 |
| `#viz-foot` › `#viz-terms`(`ul`, 용어마다 `li`), `#viz-sources`, `#viz-next` › `#next-step`, `#next-step-text`, `#next-step-msg` | 용어, 출처, 다음 단계 복사 |
| `#viz-term-tip`, `.ctip` | 용어 말풍선, 차트 말풍선 (스크립트가 body 끝에 붙인다) |

### 장면 id

- 본무대의 장면·단계·부분마다 `id="scene-N"`을 둔다. N은 1부터 빈틈없이 센다.
- `scenesOf(data)`가 돌려준 목록과 같아야 한다. 갈림길에만 있는 장면은 `branch`를 붙인다. 그 장면은 처음에 없어도 되지만, `#scene-N` 해시로 열면 생겨야 한다.
- `scene-` 로 시작하는 id를 다른 데 쓰지 않는다.

### Node 쪽 (`templates/<format>.mjs`)

| 내보내기 | 꼭 | 꼴 |
|---|---|---|
| `validate(data)` | 예 | `stage` 오류 문장 배열. 문제가 없으면 `[]`. 문장은 `stage.칸: 고칠 말` 꼴의 한국어 |
| `scenesOf(data)` | 예 | `[{id: "scene-N", title, covers?, branch?}]`. `covers`는 배열(예: 다루는 `learn` 번호), `branch`는 갈림길 이름 |
| `engine` | 아니오 | `engines/` 안 파일 이름 하나나 배열. 예: `'replay-engine.js'` |
| `stageHtml(data, Viz)` | 아니오 | 본무대 HTML 글. `<!--@@STAGE@@-->` 자리에 들어간다. `Viz.md`, `Viz.esc`를 쓴다 |

### 브라우저 쪽 전역 (틀 JS가 쓴다)

틀 JS에서 `DATA`, `MODEL`, `Viz`를 다시 선언하지 않는다.

| 이름 | 뜻 |
|---|---|
| `DATA` | `viz.json` 전체. 본무대는 `DATA.stage`를 읽는다 |
| `MODEL` | `model.js`의 객체나 `null` |
| `Viz.md(text, {noTerms})` | 글 표기를 HTML로 바꾼다. 나머지는 다 이스케이프한다 |
| `Viz.esc(text)` | HTML 이스케이프 |
| `Viz.reduced()` | 움직임 줄이기면 `true`. 그때는 사이 움직임 없이 끝 상태를 바로 그린다 |
| `Viz.fmt(x, d)` | 숫자를 소수 `d`자리 글로 (없으면 `—`) |
| `Viz.sceneFromHash()` | 주소가 `#scene-N`이면 N, 아니면 `null` |
| `Viz.scenes` | `scenesOf()` 결과 |
| `Viz.chartTip.show(html, x, y)`, `.hide()` | 차트 말풍선. `html`은 `Viz.esc`로 만든다. 스크롤하면 저절로 닫힌다 |
| `Viz.tip.show(el)`, `.hide()` | 용어 말풍선을 직접 열고 닫는다 (보통은 `.term`이면 저절로) |
| `Viz.addChecks(fn)` | 페이지가 그린 숫자를 확인 표에 더한다. `fn()`은 `[{name, want, got}]` |
| `Viz.FORMATS` | 형식 번호와 이름 |
| `window.__vizCheck()` | `MODEL.checks()`와 `addChecks` 행을 합쳐 `ok`를 붙여 돌려준다 |

- 형식 틀은 시험용 전역을 하나 더 둘 수 있다(예: `window.__lab`, `window.__vizStory`, `window.__replay`, `window.__compare`). 이름은 `window.__`로 시작하고, `DATA`·`MODEL`·`Viz`·`window.__vizCheck`와 겹치지 않는다.
- 본무대에서 `Viz.md`로 만든 `.term`은 말풍선이 저절로 붙는다(문서 전체에서 이벤트를 받는다).
- 공통 CSS 클래스: `.panel`, `.panel-title`, `.btn`(`.primary`), `.seg`, `.field`, `.hint`, `.legend`, `.sw`, `.mk-ok`·`.mk-fail`·`.mk-giveup`, `kbd`, `.keys`, `.sr-only`.

### 하지 않는 것

- 바깥 스크립트·스타일·글꼴·이미지·iframe을 넣지 않는다. `fetch`, `XMLHttpRequest`, `WebSocket`, `import()`를 쓰지 않는다.
- `window.top`, `window.parent`를 쓰지 않는다.
- 공통 토큰(`--bg` … `--s6`)을 틀 CSS에서 다시 정하지 않는다(viz-check WARN). 틀만 쓰는 값은 새 이름으로 만든다.
- 자동 재생하지 않는다. viz-run이 1.2초 동안 화면이 저절로 바뀌는지 본다.
- 스크립트 안에 `</script`, `<!--` 글자를 두지 않는다.
