# learn-ste 결정

이 스킬이 따르는 결정이다. 코드, 시험, 안내 문서에 적힌 `D16` 같은 번호가 이 표를 가리킨다.

- 번호는 learn-viz와 learn-ste가 함께 쓰는 결정 번호다. 두 스킬에 걸친 결정(D3, D14)은 learn-viz의 `references/decisions.md`에도 같은 글로 있다.
- 이 표에는 learn-ste에 닿는 결정만 둔다. 빠진 번호(D1, D2, D4, D10~D13)는 learn-viz 몫이다.
- 번호는 문서와 코드를 잇는 고리다. 결정을 바꾸면 이 표와 그 번호를 쓰는 곳을 함께 고친다.

| 번호 | 규칙 | 스킬 안에서 이어지는 곳 |
|---|---|---|
| D3 | learn-viz는 별도 컨텍스트에서 페이지를 만들고, 부른 세션에는 결과와 요약만 돌려준다. learn-ste의 normal 모드는 별도 컨텍스트 없이 부른 대화 안에서 답한다. normal은 대화 답의 형식(개념 카드)이다. | `SKILL.md` normal 절 |
| D5 | 설명 언어는 한국어다. ASD-STE100의 규칙을 한국어에 옮겨 적용한다. 공식 규격은 영어뿐이라 한국어 규칙표는 따로 만든다(D9). | `rules/ko-ste.md` |
| D6 | 모드는 normal, quiz, deep, review 넷이다. | `SKILL.md` 모드 표 |
| D7 | quiz와 deep은 claude.ai 페이지(웹)에서 돌리고, normal만 대화 안에서 답한다. 객관식은 페이지가 바로 채점한다. 서술형 채점, 쌍둥이 문제, 다시 설명은 페이지가 Claude에게 묻는다(`sample`). 기록은 페이지 저장소(db)에 남기고 review가 읽는다. 퀴즈 페이지도 별도 컨텍스트에서 만든다. | `SKILL.md` quiz와 deep 절, `guide/quiz.md` 0.3·2절, `templates/quiz/` |
| D8 | 퀴즈는 통과가 아니라 개념을 다 익히는 것이 목적이다. 통과 기준을 두지 않는다. 틀린 개념은 다시 공부한 뒤 다시 확인해, 모두 익힐 때까지 이어 간다. 진행은 토막마다 설명 → 그 토막의 문제다. | `guide/quiz.md` 2.2, `templates/quiz/quiz-logic.js` |
| D9 | 한국어 STE 규칙표는 K1~K9(낱말, 기술 이름, 문장 길이 설명 17·절차 13어절 안팎, 능동, 단순 시제, 한 문장 한 생각, 명사 잇기, 절차·조건, 단락 6문장)로 하고, 수치는 예문으로 맞춘다. | `rules/ko-ste.md`, `rules/examples.json`, `bin/ste-check.mjs` |
| D14 | normal 카드는 `~/learn/<slug>/card.md`에 남기고, 카드만 있는 개념도 `~/learn/index.json` 개념 목록에 보이게 한다(`card` 칸). learn-viz는 목록에서 `visual` 칸과 `updated`만 바꾸고 `card` 칸은 그대로 둔다. | `SKILL.md` normal 절, `bin/quiz-index.mjs --card`, `guide/quiz.md` 0.1·0.2 |
| D15 | '글 검사'(개념 대신 글을 주면 한국어 STE 검사 결과와 고칠 문장만 보이기)는 모드가 아닌 보조 기능이다. 모드는 그대로 넷이다(D6). | `SKILL.md` '글 검사' |
| D16 | 복습은 사용자가 요청할 때만 한다. 복습 일정(복습일)을 두지 않는다. 요청하면(대화의 `/harness-james:learn-ste review`, 페이지의 '복습 모드') 다시 공부했던 점을 모아 다시 묻는다. | `SKILL.md` review 절, `bin/quiz-review.mjs`, `templates/quiz/quiz-logic.js`, `guide/quiz.md` 0.3 |
