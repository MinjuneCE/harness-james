# deep 안내

`/harness-james:learn-ste deep <개념>`은 quiz 페이지([quiz.md](quiz.md))에 '깊이 학습' 단계를 더한다(D6). 흐름은 토막 1~3 → 마무리 점검 → **깊이 학습** → 결과다. 문제 은행, 기록(db), 게시(사내 기밀로 보이면 올리지 않고 "게시 확인 필요", [quiz.md 3.1](quiz.md#31-게시)), 통과 기준은 quiz와 같고, 이 문서는 더하는 것만 적는다.

## 목차

1. [은행의 `deep` 칸](#1-은행의-deep-칸)
2. [페이지가 하는 일](#2-페이지가-하는-일)
3. [기록](#3-기록)
4. [통과 기준](#4-통과-기준)

## 1. 은행의 `deep` 칸

`quiz.json`의 `mode`를 `"deep"`으로 두고 `deep` 칸을 채운다. 같은 은행을 quiz로 다시 만들면 `deep` 칸은 쓰지 않을 뿐 지우지 않아도 된다.

```json
"deep": {
  "explain": {
    "prompt": "지수 백오프를 처음 듣는 동료에게 3~5문장으로 설명한다. 한 문장에 한 생각만 담는다.",
    "model": "본보기 설명 3~5문장.",
    "rubric": ["꼭 들어갈 생각", "…"]
  },
  "boundaries": [
    { "id": "b1", "case": "이 개념을 쓸지 말지 갈리는 상황", "use": false, "why": "그렇게 판단하는 까닭" }
  ],
  "neighbors": {
    "before": [ { "title": "먼저 알 개념", "why": "왜 먼저 알아야 하는지" } ],
    "after":  [ { "title": "다음에 볼 개념", "why": "어떻게 이어지는지" } ]
  }
}
```

| 칸 | 갖출 것 |
|---|---|
| `explain.prompt` | 무엇을 누구에게 설명할지. 3~5문장, 한국어 STE로 쓰라고 적는다 |
| `explain.model` | 본보기 설명 3~5문장. `sample`이 없을 때 비교용으로 보인다 |
| `explain.rubric` | 꼭 들어갈 생각 2~5개. Claude 점검과 스스로 점검이 같은 기준을 쓴다 |
| `boundaries` | 2~4개. `use: false`(쓰면 안 되는 때)가 하나 이상 있다. `why`는 판단 까닭이다 |
| `neighbors` | `before`(먼저 알 것)와 `after`(다음에 볼 것). `title`은 `/harness-james:learn-ste`, `/harness-james:learn-viz` 명령에 그대로 들어가는 개념 이름이다 |

- 경계 사례는 그 개념의 한계에서 고른다. 예: 요청 내용이 틀린 응답(400)에 재시도, 멱등이 아닌 요청의 재시도.
- 글은 한국어 STE 규칙표를 따르고 `quiz-check`가 함께 본다(Q14 꼴, Q13 글).

## 2. 페이지가 하는 일

- **내 말로 설명**
  - 사용자가 3~5문장을 쓰고 '점검받기'를 누른다.
  - 페이지 안의 ste-check(`quiz-build`가 `bin/ste-check.mjs`의 ste-core 구간을 넣는다)로 규칙을 바로 보인다. FAIL과 WARN만 줄로 보이고, 걸린 데가 없으면 PASS 한 줄이다.
  - `sample`이 있으면 Claude가 뜻을 본다: 정확도(`ok`·`partial`·`wrong`), 빠진 생각, 틀린 말, 고쳐 쓴 본보기.
  - `sample`이 없거나 거절되면 `explain.model`과 `rubric`을 보이고 스스로 점검하게 한다.
  - 몇 번이든 고쳐 쓰고 다시 점검받을 수 있다.
- **쓸까, 말까:** 경계 사례마다 '쓴다'·'쓰지 않는다'를 고르면 맞고 틀림과 `why`를 보인다. 점(`points`)의 상태는 바꾸지 않는다.
- **이웃 개념:** 카드마다 `/harness-james:learn-ste <title>`과 `/harness-james:learn-viz <title>` 복사 단추가 있다. 복사가 막히면 글을 선택해 둔다.
- '결과 보기'를 누르면 결과 단계로 간다. 깊이 학습은 통과 조건이 없다(D8).

## 3. 기록

- '내 말로 설명'은 `data/users/<id>/deep` 문서(quiz.md 0.3의 문서 3)에 남는다: 시각, 글(500자), ste-check FAIL 수, 정확도, 채점한 쪽.
- '쓸까, 말까'의 답은 `answers`에 `stage: "deep"`으로 남는다.
- 복습할 점 고르기에는 들어가지 않는다.

## 4. 통과 기준

quiz의 통과 기준(quiz.md 4절)에 다음을 더한다.

- `quiz-check` Q14가 PASS다.
- `sample`이 없어도 깊이 학습 단계를 지나 결과까지 간다.
- 페이지 안 ste-check가 돈다: 규칙에 어긋난 글을 넣으면 FAIL 줄이 보인다(`quiz-page-check --deep`이 본다).
- 게시 뒤 `ArtifactData`로 `data/users/me` 컬렉션의 `deep` 문서를 읽을 수 있다. 아직 아무도 쓰지 않았으면 "기록 없음(정상)"으로 적는다.
