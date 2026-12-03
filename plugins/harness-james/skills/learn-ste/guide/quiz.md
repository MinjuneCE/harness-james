# quiz 페이지 안내

`/harness-james:learn-ste quiz <개념>`과 `/harness-james:learn-ste deep <개념>`이 만드는 퀴즈 페이지의 꼴과 통과 기준이다. deep이 더하는 칸은 [deep.md](deep.md)에 있다.

명령의 `<learn-ste>`는 learn-ste 스킬 폴더다. 부른 쪽이 넘긴 경로이고, 이 문서가 든 `guide/`의 위 폴더다. `<learn-viz>`는 같은 플러그인의 learn-viz 스킬 폴더(`<learn-ste>`와 나란한 `learn-viz`)다.

## 목차

0. [함께 쓰는 꼴](#0-함께-쓰는-꼴-learn-ste-전체--learn-viz와-맞출-것) — 개념 폴더, `~/learn/index.json`(`card`·`quiz`·`visual` 칸), 기록(db)과 복습 규칙
1. [문제 은행 `quiz.json`](#1-문제-은행-quizjson) — 꼴, 칸, 글
2. [페이지가 하는 일](#2-페이지가-하는-일) — 생김새, 흐름, `sample`, `#review`, 기록
3. [만들기 도구](#3-만들기-도구-bin) — quiz-check, quiz-build, quiz-page-check, quiz-index, quiz-review, [게시](#31-게시)(사내 기밀이면 '게시 확인 필요')
4. [통과 기준](#4-통과-기준)

## 0. 함께 쓰는 꼴 (learn-ste 전체 · learn-viz와 맞출 것)

이 절은 다른 부분(normal, review, learn-viz)이 기대는 약속이다. 있던 칸의 뜻이나 꼴을 바꾸면 `schema` 값의 숫자를 올리고, 읽는 쪽도 같이 고친다. 선택 칸을 더하기만 하면 숫자를 그대로 둔다. 읽는 쪽은 모르는 칸을 그대로 두므로 옛 파일과 새 파일이 다 읽힌다.

### 0.1 개념 폴더 `~/learn/<slug>/`

| 파일 | 쓰는 곳 | 내용 |
|---|---|---|
| `card.md` | learn-ste normal | 한국어 STE 개념 카드. normal로 물을 때마다 남긴다(D14) |
| `quiz.json` | learn-ste quiz·deep | 문제 은행(1절)과 게시 정보(`publish`) |
| `quiz.html` | learn-ste quiz·deep | `quiz-build`가 만든 페이지. file://로 열린다 |
| `visual.html`, `visual.json` | learn-viz | 개념 페이지와 그 정보(형식, 장면 목록, 게시 URL) |

- **slug:** 영문 소문자, 숫자, `-`만 쓴다. 40자 이하다. 예: `exponential-backoff`.
- 같은 개념이면 두 스킬이 같은 slug를 쓴다. `--slug`가 없으면 `~/learn/index.json`에서 제목이 같은 개념을 먼저 찾는다.
- 게시용 사본(문서 틀을 뺀 것)은 개념 폴더에 두지 않는다. 부른 세션의 scratchpad에 만든다.

### 0.2 `~/learn/index.json`

```json
{
  "schema": "learn-index/1",
  "concepts": [
    {
      "slug": "exponential-backoff",
      "title": "지수 백오프",
      "created": "2026-12-01",
      "updated": "2026-12-01",
      "card":   { "path": "exponential-backoff/card.md", "written": "2026-12-01T17:50:00+09:00" },
      "quiz":   { "url": "https://claude.ai/artifact/…", "mode": "quiz", "published": "2026-12-01T16:40:00+09:00" },
      "visual": { "url": "https://claude.ai/artifact/…", "format": "replay", "published": "2026-12-01T16:10:00+09:00" }
    }
  ]
}
```

| 칸 | 쓰는 곳 | 내용 |
|---|---|---|
| `card` | learn-ste normal | `path`: 이 파일이 있는 폴더 기준 카드 경로(늘 `<slug>/card.md`). `written`: 카드를 남긴 시각 |
| `quiz` | learn-ste quiz·deep | `url`, `mode`(`quiz`·`deep`), `published` |
| `visual` | learn-viz | `url`, `format`, `published` |

- 한 개념은 한 줄이다. slug로 찾아 고치고, 없으면 덧붙인다.
- 세 칸은 모두 선택이다. 카드만 있는 개념은 `card` 칸만 있는 줄로 목록에 보인다(D14).
- `card` 칸은 나중에 더한 선택 칸이다. 이 칸이 없는 옛 파일도 `learn-index/1` 그대로 읽힌다.
- 쓰는 쪽은 자기 칸과 `updated`만 바꾼다. 모르는 칸은 그대로 둔다.
- 아직 없는 칸은 빼거나 `null`로 둔다. `created`는 처음 쓸 때만 정한다.
- 날짜는 `YYYY-MM-DD`, 시각은 KST 오프셋이 붙은 ISO 8601이다.
- learn-ste 쪽은 `node <learn-ste>/bin/quiz-index.mjs`로 쓴다(3절). 파일이 없으면 만든다.
  - normal: 카드를 남긴 뒤 `quiz-index.mjs --card ~/learn/<slug>/card.md`. 줄이 없으면 제목은 카드의 `- **이름**` 줄에서 괄호 앞까지다(`--title`로 바꾼다).
  - quiz·deep: 올린 뒤 `quiz-index.mjs <quiz.json> --url <URL>`. 옆에 `card.md`가 있고 `card` 칸이 비었으면 그것도 채운다.

### 0.3 퀴즈 페이지의 기록(db) — review가 읽는 곳

페이지는 `capabilities: {sample: {}, db: {}, user: {}}`를 선언한다. 접근 규칙(`rules`)은 따로 두지 않는다. 기록은 사용자마다 자기 칸 `data/users/<id>/`에 남는다. 이 칸은 그 사람만 읽고 쓴다(소유자도 남의 칸은 못 본다).

**문서 1: `data/users/<id>/progress`** (컬렉션 `data/users/<id>`, 문서 id `progress`)

```json
{
  "schema": "learn-ste.progress/2",
  "slug": "exponential-backoff",
  "title": "지수 백오프",
  "bank": "a1b2c3d4",
  "mode": "quiz",
  "updatedAt": "2026-12-01T16:45:00.000Z",
  "points": {
    "p1": {
      "status": "learned",
      "attempts": 3,
      "wrong": 1,
      "restudies": 1,
      "stuck": false,
      "lastAt": "2026-12-01T16:44:00.000Z",
      "learnedAt": "2026-12-01T16:44:00.000Z",
      "reviewedAt": null
    }
  },
  "resume": { "stage": "c2", "qid": "q5", "finalDone": [] },
  "doneAt": null
}
```

| 칸 | 뜻 |
|---|---|
| `bank` | 문제 은행의 지문(`quiz.json` 내용의 sha256 앞 8자). 은행이 바뀌면 페이지는 점 id가 같은 기록만 이어 쓴다 |
| `points.<id>.status` | `new`(아직 안 봄), `learning`(틀린 뒤 익히는 중), `learned`(익힘) |
| `attempts` | 이 점에 낸 답의 수(본 문제, 쌍둥이, 마무리, 복습 모두) |
| `wrong` | 이 점에서 틀린 답의 수 |
| `restudies` | 다시 공부한 횟수. 틀려서 다시 설명을 본 때와 힌트 3칸째를 연 때에 1씩 는다 |
| `stuck` | 같은 점에서 두 번 이상 틀렸다. 마무리 점검에서 다시 묻는다 |
| `reviewedAt` | 복습에서 맞혀 확인한 시각(UTC ISO). 아직 확인하지 않았으면 `null`. 선택 칸이다. 없으면 `null`로 읽는다 |
| `resume.stage` | 이어 할 자리: `c1`·`c2`·`c3`(토막), `final`(마무리 점검), `deep`(deep만), `done` |
| `resume.finalDone` | 마무리 점검에서 끝낸 항목(`pt:<점 id>`, `q:<문제 id>`) |
| `doneAt` | 모든 점을 처음 다 익힌 시각 |

**복습 규칙 (D16)** — 복습은 사용자가 요청할 때만 한다. 복습 일정(복습일)은 없다.
- **복습할 점:** 익힌 점(`status` `learned`) 가운데 다시 공부한 적이 있고(`restudies` 1 이상) 아직 복습에서 확인하지 않은 점(`reviewedAt` null)이다. 날짜는 보지 않는다.
- 한 번도 다시 공부하지 않고 익힌 점(`restudies` 0)은 복습할 점이 아니다.
- 아직 익히는 중인 점(`learning`)은 복습할 점이 아니다. 학습 흐름에서 먼저 익힌다.
- **복습에서 맞히면:** `reviewedAt`에 그 시각을 적는다. 그 점은 '확인한 점'이 되어 복습할 점에서 빠진다. 단, 그 문제에서 힌트 3칸째를 열었으면 다시 공부한 것이므로 확인하지 않는다.
- **복습에서 틀리면:** `restudies`가 1 늘고 `status`는 `learning`, `reviewedAt`은 null이 된다. 다시 설명 → 쌍둥이 문제로 다시 익힌다. 그렇게 익힌 점은 복습할 점으로 남는다.
- **다시 풀기:** 확인한 점도 사용자가 원하면 다시 풀 수 있다(복습 화면의 '전체 다시 풀기'). 규칙은 같다. 맞히면 `reviewedAt`이 새 시각이 되고, 틀리면 다시 복습할 점이 된다.
- 어디서든 틀리거나 힌트 3칸째를 열면 `reviewedAt`은 null이 된다.

**옛 꼴 `learn-ste.progress/1`** — 1·3·7일 복습일(D16 전)을 쓰던 첫 꼴이다.
- 칸 `reviewStep`, `nextReview`가 있고 `reviewedAt`이 없다. 나머지 칸은 같다.
- 읽는 쪽(페이지, `quiz-review`)은 두 꼴을 다 읽는다. 옛 칸 둘은 읽어도 무시한다. 그래서 옛 기록의 다시 공부한 익힌 점은 모두 복습할 점이 된다.
- 페이지는 다음에 쓸 때 `learn-ste.progress/2`로 쓰고 옛 칸 둘을 뺀다.
- 숫자를 올린 까닭: 복습할 점을 고르는 뜻이 바뀌었다. 옛 읽는 쪽이 새 기록을 읽으면 복습할 점을 놓친다.

**문서 2: `data/users/<id>/answers`** — 답 기록

```json
{
  "schema": "learn-ste.answers/1",
  "items": [
    { "at": "2026-12-01T16:44:00.000Z", "qid": "q1t1", "point": "p1", "stage": "c1",
      "correct": true, "answer": "2", "hints": 1, "grader": "page" }
  ]
}
```

- `grader`: `page`(페이지가 채점), `claude`(sample 채점), `self`(sample이 없어 스스로 점검).
- `stage`: `c1`·`c2`·`c3`·`final`·`review`·`deep`.
- `answer`는 500자에서 자른다. `items`는 최근 300개만 둔다.

**문서 3: `data/users/<id>/deep`** — deep 페이지만 (deep.md 참고)

```json
{ "schema": "learn-ste.deep/1",
  "explains": [ { "at": "…", "text": "…", "steFail": 0, "accuracy": "ok|partial|wrong|null", "grader": "claude|self" } ] }
```

- `explains`는 최근 20개만 둔다.

**대화에서 읽기 (review)**
- `ArtifactData` `get`, `collection: "data/users/me"`, `doc_id: "progress"`. `me`는 부른 사람 자신의 id로 바뀐다(페이지가 `user`를 선언해서 된다).
- 문서가 없으면(`exists` false) 아직 한 번도 풀지 않은 개념이다.
- 복습할 점은 손으로 고르지 않고 `quiz-review`(3절)로 고른다. 개념마다 `get`에 `out_dir: <폴더>/<slug>`를 주어 저장한 뒤 `node <learn-ste>/bin/quiz-review.mjs --dir <폴더>`를 돌린다. 페이지와 같은 함수(`reviewPoints`, `restudiedPoints`)로 고른다. 날짜는 보지 않는다.
- `out_dir`로 저장한 파일은 문서 본문 그대로다(`<out_dir>/data/users/<id 또는 me>/progress.json`).
- 페이지 주소 뒤에 `#review`를 붙이면 복습 모드로 열린다(4.4). claude.ai가 주소의 `#`를 페이지에 넘기지 않을 때를 대비해, 페이지 머리에도 '복습 모드' 단추가 있다.

---

## 1. 문제 은행 `quiz.json`

페이지에 JSON 한 덩어리로 들어가는 원본이다. 페이지는 이것만 보고 돈다. 미리 넣어 둘수록 빠르고 정확하다.

### 1.1 꼴

```json
{
  "schema": "learn-ste.quiz/1",
  "slug": "exponential-backoff",
  "title": "지수 백오프",
  "mode": "quiz",
  "created": "2026-12-01",
  "definition": "실패한 요청을 다시 보낼 때마다 기다리는 시간을 두 배씩 늘리는 방법이다.",
  "learn": ["…", "…", "…"],
  "terms": [ { "term": "429", "plain": "요청이 너무 많다는 HTTP 응답 코드다." } ],
  "sources": [ { "label": "AWS Architecture Blog — Exponential Backoff And Jitter", "url": "https://…" } ],
  "visual": { "url": "https://claude.ai/artifact/…", "scenes": [ { "id": "scene-3", "title": "…", "covers": ["…"] } ] },
  "chunks": [
    { "id": "c1", "title": "뜻과 이유", "body": ["문장.", "문장."],
      "points": [ { "id": "p1", "label": "기다리는 시간이 두 배씩 는다" } ] }
  ],
  "questions": [
    { "id": "q1", "point": "p1", "type": "choice",
      "prompt": "…", "options": ["…", "…", "…"], "answer": 1,
      "evidence": "chunks 안의 한 문장 그대로",
      "why": "맞았을 때 보여 줄 이유 1~2문장.",
      "misses": { "0": "이 답이 어긋난 곳", "2": "…" },
      "reexplain": { "via": "analogy", "text": "다른 길 설명", "scene": "scene-3" },
      "hints": ["방향", "범위 좁히기", "거의 답"],
      "walkthrough": ["풀이 1단계", "풀이 2단계"],
      "twins": [ { "id": "q1t1", "prompt": "…", "options": ["…"], "answer": 0, "why": "…", "misses": {} } ] }
  ],
  "final": [],
  "recap": { "core": ["핵심 1", "핵심 2", "핵심 3"], "myths": ["흔한 오해"], "limits": ["이 퀴즈가 다루지 않은 것"] },
  "deep": null,
  "publish": { "url": null, "published": null, "capabilities": ["sample", "db", "user"] }
}
```

### 1.2 칸

- **`chunks`:** 정확히 3개다. 흐름은 토막 1(뜻·이유) → 토막 2(동작·예) → 토막 3(헷갈리는 것·한계)이다.
  - `body`는 문장 배열이다. 한 원소가 한 문장이다. 페이지는 이것을 카드처럼 보여 준다.
  - `card.md`나 `visual.json`의 정의가 있으면 같은 문장을 쓴다.
  - `points`는 토막마다 2~4개다. 점 id는 은행 전체에서 겹치지 않는다(`p1`…).
- **`questions`:** 점마다 본 문제가 1개 이상이다. 문제 하나는 점 하나(`point`)를 겨눈다. 토막은 점에서 정해진다.
- **`type`과 `answer`**

| type | 쓰는 토막 | options | answer |
|---|---|---|---|
| `ox` | 1 | 없음 | `true` 또는 `false` |
| `choice` | 1·2·3 (2는 상황 문제, 3은 판단) | 2~5개 | 맞는 보기의 번호(0부터) |
| `order` | 2 | 섞인 단계 3~6개 | 맞는 순서의 번호 배열. 예: `[2,0,1,3]` |
| `find-wrong` | 2 | 문장 3~5개 | 틀린 문장의 번호 |
| `number` | 2 | 없음. `unit`을 둔다 | 숫자. `tolerance`(허용 오차, 기본 0)를 둘 수 있다 |
| `short` | 3 | 없음 | 모범 답 문장. `rubric`(꼭 들어갈 생각 2~4개)을 둔다 |

- `choice`에 상황이 있으면 `scenario`(문장 1~3개)를 `prompt` 앞에 둔다.
- **`evidence`:** 정답의 근거가 되는 문장이다. 그 개념의 `chunks[].body` 어딘가에 글자 그대로 있어야 한다(`quiz-check`가 본다).
- **`misses`:** 보기 번호별로 "어디가 어긋났는지"를 적는다. 없으면 페이지는 `evidence`를 보여 준다.
- **`reexplain`:** 그 점을 다른 길로 다시 설명한다. `via`는 `analogy`(비유), `example`(예), `scene`(learn-viz 장면) 가운데 하나다. `scene`이 있고 `visual.url`이 있으면 `<visual.url>#<scene>` 링크를 건다.
- **`visual`:** 개념 폴더의 `visual.json`(learn-viz, `schema: learn-visual/1`)에서 `url`과 `scenes`(`id`, `title`, `covers`)를 옮긴 것이다. `quiz-build`는 은행에 `visual`이 없고 같은 폴더에 `visual.json`이 있으면 그것을 읽는다. `url`이 null이면 장면 링크를 걸지 않는다.
- **`hints`:** 정확히 3칸이다. 방향 → 범위 좁히기 → 거의 답.
- **`walkthrough`:** 같은 점에서 두 번 막혔을 때 한 단계씩 같이 보는 풀이다. 2~5단계다. 없으면 `hints`와 `evidence`로 대신한다.
- **`twins`:** 겉모양만 바꾼 쌍둥이 문제 1~2개다. 같은 `type`이고, 같은 점을 겨눈다. `evidence`, `hints`는 본 문제 것을 같이 쓴다.
- **`final`:** 토막을 넘나드는 마무리 문제(없어도 된다). 꼴은 `questions`와 같다. 마무리 점검은 막힌 점(`stuck`)의 남은 쌍둥이와 이 문제들로 이뤄진다.
- **`recap`:** 결과 화면 아래 정리(learn-viz 공통 뼈대의 정리 칸과 같은 자리)다. `core` 1~3줄, `myths` 1~2개, `limits`는 이 퀴즈가 다루지 않은 것이다.
- **`deep`:** deep 모드일 때만 채운다. 꼴은 [deep.md](deep.md)에 있다.
- **`publish`:** 게시한 뒤 `quiz-index`가 채운다. 손으로 쓰지 않는다.

### 1.3 글

- 화면에 나오는 모든 글(`definition`, `learn`, `body`, `prompt`, 보기, `why`, `misses`, `reexplain`, `hints`, `walkthrough`)은 한국어 STE 규칙표([../rules/ko-ste.md](../rules/ko-ste.md))를 따른다.
- `quiz-check`가 이 글을 모아 `ste-check`로 본다. 보기, 점 이름(`label`), 용어 풀이(`terms[].plain`)도 화면에 나오므로 같이 본다. FAIL이 0이어야 한다.
- 학습 글(토막 `body`, 토막 하나가 한 단락)은 K1~K9를 모두 본다. 기술 이름은 여기서 처음 나올 때 괄호로 한 번 풀이한다(K2). 토막 하나는 6문장 이하다(K9).
- 문제, 힌트, 피드백 같은 나머지 글은 칸마다 따로 보고, K2는 보지 않는다. 학습 글에서 이미 풀이했고 페이지가 용어 말풍선을 붙이기 때문이다.
- 기술 이름은 `terms`에 넣으면 페이지가 처음 나올 때 점선 밑줄과 말풍선으로 풀이한다.

---

## 2. 페이지가 하는 일

### 2.1 생김새

- learn-viz와 같은 뼈대와 토큰이다(`<learn-viz>/guide/build.md`). `templates/quiz/frame.css`는 `<learn-viz>/frame/common.css`를 그대로 복사한 것이고, `quiz.css`에는 퀴즈에만 있는 규칙을 둔다. learn-viz frame이 바뀌면 그 파일을 다시 복사한다. 두 스킬이 나란히 있으면 `quiz-build.test.mjs`가 어긋남을 잡는다. 구성: 맨 위 띠(배지 "퀴즈" 또는 "깊이 학습"), 머리(이름, 한 줄 정의, 알게 되는 것 3가지), 본무대(토막과 문제), 정리, 아래띠(용어, 출처, 명령 복사 단추).
- 본무대 위에 '익힌 개념 n/N' 막대와 토막 지도(1·2·3·마무리)가 있다. 점수와 통과 표시는 없다(D8).

### 2.2 흐름 (D8)

- 토막 1 글 → 토막 1의 점마다 문제 → 토막 2 글 → … → 토막 3 → 마무리 점검 → 결과.
- **맞으면:** `why`를 보여 주고 그 점을 '익힘'으로 둔다.
- **틀리면:** `misses`로 어긋난 곳을 짚고, `reexplain`으로 다시 설명한 뒤 쌍둥이 문제를 낸다. 맞힐 때까지 이어 간다.
- **같은 점에서 두 번 막히면:** `walkthrough`를 한 단계씩 같이 보고, 그 점을 `stuck`으로 두어 마무리 점검에서 다시 묻는다.
- **쌍둥이를 다 쓰면:** `sample`이 있으면 Claude에게 새 쌍둥이와 다른 길 설명을 받는다. 없으면 이미 낸 쌍둥이를 보기 순서를 바꿔 다시 낸다.
- **힌트:** 문제마다 3칸이다. 한 칸씩 연다. 3칸째를 열면 그 점은 '다시 공부함'으로 센다.
- 토막의 점을 다 익혀야 다음 토막이 열린다. 앞 토막은 언제든 다시 펼쳐 읽을 수 있다.

### 2.3 Claude에게 묻는 것 (`sample`)

- 서술형(`short`) 채점, 새 쌍둥이 문제, 다른 길 설명, deep의 '내 말로 설명' 점검.
- 페이지 속 Claude는 기억이 없다. 그래서 부를 때마다 토막 글, 점, 문제, 사용자 답, 채점 기준(`rubric`)을 같이 보낸다.
- 답은 `sample.json`으로 받고, 칸을 확인한 뒤에만 쓴다. 꼴이 틀리면 미리 넣은 것으로 돌아간다.
- **`sample`이 null이거나 거절되면:** 미리 넣은 것만으로 돈다. 서술형은 모범 답과 `rubric`을 보여 주고 사용자가 스스로 점검한다("다 들어 있어요" / "빠진 게 있어요").
- 코드에서 다시 부르지 않는다. `rate_limited`이면 단추를 남겨 두고 사용자가 다시 누르게 한다.

### 2.4 `#review` (복습 모드)

- 주소가 `#review`로 끝나거나 머리의 '복습 모드' 단추를 누르면 복습 모드다.
- 복습은 사용자가 요청할 때만 한다(D16). 페이지는 복습을 재촉하지 않고, 날짜나 일정 말을 보이지 않는다.
- 복습할 점(0.3)을 차례로 묻는다. 복습할 점이 없으면 그 사실을 보이고, 다시 공부했던 점이 있으면 '전체 다시 풀기'로 확인한 점까지 다시 풀게 한다.
- 문제는 그 점의 쌍둥이(없으면 본 문제)를 보기 순서를 바꿔 낸다. 맞히고 틀린 뒤의 처리는 0.3의 복습 규칙을 따른다. 맞혀 확인하면 피드백에 "이 점은 복습에서 확인했어요."를 보인다.
- 결과 화면은 복습할 점의 수와 "복습하고 싶을 때 '복습 모드'를 누르거나 대화에서 /harness-james:learn-ste review를 부르면 돼요."를 보인다. 점 표의 '복습' 칸은 없음(다시 공부한 적 없음), 확인 전, 확인함 가운데 하나다.
- 기록(db)이 없으면 복습 모드는 "이 기기에서 연 기록이 없어요"를 보이고 처음부터 풀게 한다.

### 2.5 기록

- 답을 낼 때마다 `progress`와 `answers`를 한 번씩 쓴다. 같은 문서에는 앞 쓰기가 끝난 뒤에 쓴다.
- 처음 열 때 `progress`를 읽어 이어 할 자리로 간다. 읽기가 끝나기 전에는 답, 힌트, 깊이 학습 점검을 받지 않고("기록을 불러오는 중이에요") db에도 쓰지 않는다. 그래야 일찍 낸 답이 저장된 기록을 덮지 않는다. 10초 안에 답이 없거나 db가 null이면 기록 없이 처음부터 풀게 하고, 머리에 "기록이 남지 않아요"를 보인다.
- 브라우저 저장소(localStorage)는 db가 없을 때 이어 하기용으로만 쓴다.

---

## 3. 만들기 도구 (`bin/`)

모두 Node만으로 돈다(의존성 없음). `<learn-ste>`는 learn-ste 스킬 폴더다(맨 위 참고). `quiz-page-check`는 Node 22 이상(전역 WebSocket)과 Chrome이 있어야 한다. Chrome 경로는 `CHROME_BIN`으로 바꾸고, 기본은 macOS 경로(`/Applications/Google Chrome.app/…`)다.

| 명령 | 하는 일 |
|---|---|
| `node <learn-ste>/bin/quiz-check.mjs <quiz.json> [--card card.md] [--json]` | 은행 꼴, 점·문제 짝, 근거 문장, 힌트 3칸, 쌍둥이, 문제 종류와 토막, 글의 ste-check를 본다. 줄마다 `PASS|FAIL|WARN  규칙  내용`. FAIL이 있으면 종료 코드 1 |
| `node <learn-ste>/bin/quiz-build.mjs <quiz.json> [--out quiz.html] [--publish-out <파일>]` | 틀에 은행을 넣어 한 파일 페이지를 만든다. `--publish-out`은 게시용(문서 틀 태그를 뺀 것)도 만든다. 빌드 전에 quiz-check를 돌려 FAIL이면 멈춘다 |
| `node <learn-ste>/bin/quiz-page-check.mjs <quiz.html> [--deep] [--shots <폴더>]` | 헤드리스 Chrome으로 페이지를 연다. 390·1280 × 밝음·어두움의 콘솔 오류와 가로 넘침, 키보드 입력만으로 끝까지 풀기(`claude` 없음 = `sample`·db null), 가짜 런타임으로 db 기록 꼴·복습할 점(확인, 옛 progress/1 읽기, 날짜 말 없음)·서술형 채점, 틀린 길(다시 설명 → 쌍둥이 → 두 번째에 풀이 → 마무리 점검), `#review`, 느린 db(기록을 불러오기 전의 답은 받지 않고 저장된 기록을 덮지 않음)를 본다. Chrome이 있어야 한다 |
| `node <learn-ste>/bin/quiz-index.mjs <quiz.json> --url <URL> [--index ~/learn/index.json]` | `quiz.json`의 `publish`와 `~/learn/index.json`의 `quiz` 칸을 채운다. 옆에 `card.md`가 있고 `card` 칸이 비었으면 채운다 |
| `node <learn-ste>/bin/quiz-index.mjs --card ~/learn/<slug>/card.md [--title <제목>] [--index ~/learn/index.json]` | normal 카드를 남긴 뒤 부른다. 그 개념 줄의 `card` 칸과 `updated`만 바꾸고, 줄이 없으면 덧붙인다. 카드가 `<index 폴더>/<slug>/card.md`가 아니면 거절한다(종료 코드 1) |
| `node <learn-ste>/bin/quiz-review.mjs --dir <폴더> [--index ~/learn/index.json] [--learn ~/learn] [--json]` | review용. `<폴더>/<slug>/` 아래에서 ArtifactData가 저장한 `progress.json`을 찾아, 복습할 점(0.3)이 있는 개념마다 점 이름, 다시 공부한 횟수, `<quiz.url>#review`를 보인다. 날짜는 보지 않는다. 복습할 점이 없으면 '복습할 점 없음'(확인한 점 수), 기록이 없으면 '아직 풀지 않음', schema가 `learn-ste.progress/1`·`/2`가 아니거나 JSON이 깨졌으면 그 개념만 '기록을 읽지 못함'. 읽기만 한다 |

### 3.1 게시

**올릴지 정하기.** quiz와 deep도 learn-viz(`<learn-viz>/guide/publish.md`)와 같은 기준을 쓴다.

| 경우 | 하는 일 |
|---|---|
| 사내 기밀이 든 개념으로 보임 | 올리지 않는다. `quiz.html` 로컬 경로와 "게시 확인 필요"를 돌려준다. 사용자가 허락하면 `/harness-james:learn-ste quiz --publish <slug>`(deep이면 `/harness-james:learn-ste deep --publish <slug>`)로 다시 부른다 |
| 그 밖 | claude.ai 비공개 페이지로 올린다 |

- 사내 기밀로 보는 것: `--from`으로 받은 사내 문서의 고객 이름, 주문·계정 값, 내부 주소, 키, 사내 시스템 이름이 은행 글(토막, 문제, 보기, 힌트, 풀이, deep 칸)에 들어간 경우다. 일반 기술 개념(예: 지수 백오프, JWT)은 여기에 들지 않는다.
- 페이지는 `sample`로 사용자의 답을 Claude에게 보낸다. 그래서 기밀이 은행에 없어도, 사용자가 사내 값을 적어 넣게 하는 문제(예: "우리 서버 주소를 쓰시오")는 만들지 않는다.
- `--publish <slug>`는 다시 만들지 않는다. `~/learn/<slug>/quiz.json`으로 게시용 사본만 만들어(`quiz-build --publish-out`) 올린다.

**올리기.**

- Artifact 도구로 올린다: `file_path`는 `--publish-out` 파일(부른 세션의 scratchpad), `capabilities: {sample: {}, db: {}, user: {}}`, `icon: "quiz"`. 새 페이지는 먼저 `action: "quickstart"`(intent `other`)를 부른다.
- 같은 개념을 다시 만들면 `quiz.json`의 `publish.url`을 `url`로 주고, 먼저 `action: "read"`로 읽는다. 같은 주소를 이어 쓴다. db 기록은 다시 올려도 남는다.
- 게시 승인 창은 사용자가 답한다. Artifact 도구가 없는 컨텍스트면 올리지 않고 게시용 사본 경로를 돌려준다.
- 올린 뒤 `quiz-index <quiz.json> --url <URL>`을 한 번 부른다.

**돌려줄 것.** 게시 URL(또는 `quiz.html` 로컬 경로와 올리지 않은 까닭), 점 수와 문제 수, 검사 결과 한 줄(quiz-check, quiz-page-check).

---

## 4. 통과 기준

- `quiz-check` FAIL 0(글의 ste-check FAIL 0과 근거 문장 확인을 포함한다).
- 콘솔 오류 0. 390·1280 폭 × 밝음·어두움에서 가로 넘침 0. 키보드만으로 끝까지 풀린다.
- `sample`이 null이어도 처음부터 끝까지 풀린다.
- 위 셋과 db 기록 꼴은 `quiz-page-check`가 모두 PASS면 된다.
- 사내 기밀이 든 개념으로 보이면 올리지 않고, 로컬 경로와 "게시 확인 필요"를 돌려준다(3.1).
- 게시한 뒤 `ArtifactData`로 `data/users/me` 컬렉션을 한 번 읽어, 페이지가 쓴 `progress`가 0.3의 꼴로 남는지 본다. 아직 아무도 풀지 않았으면 "기록 없음(정상)"과 확인하지 못한 것을 함께 적는다.
- layout-check가 있으면 그것도 FAIL 0이다.
