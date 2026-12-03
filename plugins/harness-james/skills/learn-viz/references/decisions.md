# learn-viz 결정

이 스킬이 따르는 결정이다. 코드, 시험, 안내 문서에 적힌 `D14` 같은 번호가 이 표를 가리킨다.

- 번호는 learn-viz와 learn-ste가 함께 쓰는 결정 번호다. 두 스킬에 걸친 결정(D3, D14)은 learn-ste의 `references/decisions.md`에도 같은 글로 있다.
- 이 표에는 learn-viz에 닿는 결정만 둔다. 빠진 번호는 learn-ste 몫이거나, 다른 결정으로 바뀐 것이다(D1은 D10으로 바뀌었다).
- 번호는 문서와 코드를 잇는 고리다. 결정을 바꾸면 이 표와 그 번호를 쓰는 곳을 함께 고친다.

| 번호 | 규칙 | 스킬 안에서 이어지는 곳 |
|---|---|---|
| D2 | 페이지를 만드는 방식은 섞는다. 단계 재생형과 나란히 비교형은 재생 엔진(무대)을 고정하고 개념마다 대본(데이터)만 바꾼다. 실험실형은 개념마다 모형 코드를 새로 짠다. | `engines/replay-engine.js`, `guide/replay.md`, `guide/compare.md`, `guide/lab.md` |
| D3 | learn-viz는 별도 컨텍스트에서 페이지를 만들고, 부른 세션에는 결과와 요약만 돌려준다. learn-ste의 normal 모드는 별도 컨텍스트 없이 부른 대화 안에서 답한다. | `SKILL.md`의 `context: fork`와 '결과물' |
| D4 | 결과물은 claude.ai 비공개 페이지(Artifact)로 올린다. | `guide/publish.md` |
| D10 | 다섯 형식(스크롤 이야기, 실험실, 단계 재생, 분해도, 나란히 비교)을 모두 두고, 설명할 개념의 성격을 보고 하나를 골라 쓴다. 머리, 정리, 아래띠, 색 같은 뼈대는 다섯 형식이 같다. | `guide/choose.md`, `frame/`, `templates/` |
| D11 | 한 페이지에는 형식 하나만 쓴다. | `SKILL.md` '하지 않는 것' |
| D12 | 형식은 스킬이 고르고, 고른 이유를 페이지 맨 위에 한 줄로 보인다. 사용자는 `--format`으로 바꿀 수 있다. | `guide/choose.md`, `viz-check`의 형식 배지·이유 줄 검사 |
| D13 | 다섯 형식의 틀은 설계 때 만든 형식별 시안을 다듬어 쓴다. 그 결과가 `templates/`와 `engines/`다. | `templates/`, `engines/` |
| D14 | normal 카드는 `~/learn/<slug>/card.md`에 남기고, 카드만 있는 개념도 `~/learn/index.json` 개념 목록에 보이게 한다(`card` 칸). learn-viz는 목록에서 `visual` 칸과 `updated`만 바꾸고 `card` 칸은 그대로 둔다. | `bin/viz-record.mjs`, `test/viz-record.test.mjs` |
