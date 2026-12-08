---
name: sdd-write
description: spec-kit SDD 문서 본문 쓰기. 기능 폴더(specs/NNN-*)의 spec.md → plan 전 질문과 답 반영 → plan.md(research·data-model·contracts·quickstart) → tasks.md를 단계별로 쓸 때, 단계마다 입력과 문서가 담아야 할 것과 끝난 조건을 정하고, sdd-check로 템플릿 형식과 번호 잇기(근거 문서 번호 → FR → plan → 작업)를 기계로 확인한다. 요구사항 문서나 기능 설명으로 spec을 새로 쓸 때, 사용자 답을 spec에 반영할 때, plan이나 tasks를 쓸 때, 이 일을 서브에게 맡기는 지시서를 쓸 때, 사용자가 SDD 작성·spec 쓰기·plan 쓰기·tasks 쓰기나 speckit specify·clarify·plan·tasks를 요청할 때 쓴다. 결정만 적는 일(decision-log), 폴더 놓기(spec-kit), 설계 검증(verify-design), 구현은 하지 않는다.
argument-hint: "<spec|clarify|plan|tasks|check> <기능 폴더> [근거 문서…]"
allowed-tools: Read(/${CLAUDE_SKILL_DIR}/**) Bash(node ${CLAUDE_SKILL_DIR}/bin/sdd-check.mjs *) Bash(node ${CLAUDE_PLUGIN_ROOT}/skills/decision-log/bin/decision-check.mjs *)
---

# sdd-write

인자: `$ARGUMENTS`

spec-kit 원본은 문서를 쓰는 기준을 `/speckit.specify`·`clarify`·`plan`·`tasks` 명령 안에 둔다. 같은 플러그인의 spec-kit 스킬은 템플릿만 놓고 명령은 담지 않아서, 그 기준이 없으면 맡길 때마다 새로 적히고 쓰는 쪽의 그때 판단에 따라 결과가 달라진다. 이 스킬은 그 기준을 이 플러그인의 규칙(결정 기록, 근거 번호)에 맞춰 한곳에 둔다.

스킬이 정하는 것은 단계마다 **무엇을 받아, 무엇을 내놓고, 어떤 조건이면 끝난 것인지**다. 입력을 어떤 순서로 읽고 어떻게 생각할지는 정하지 않는다.

```bash
node ${CLAUDE_SKILL_DIR}/bin/sdd-check.mjs <기능 폴더>                  # 있는 문서까지 검사한다
node ${CLAUDE_SKILL_DIR}/bin/sdd-check.mjs <기능 폴더> --stage plan     # plan 단계까지 있어야 하는 문서를 모두 검사한다
node ${CLAUDE_SKILL_DIR}/bin/sdd-check.mjs <기능 폴더> --table          # 근거 번호 ↔ FR ↔ plan ↔ 작업 대조표를 함께 낸다
```

기준 문서가 부르는 `decision-check`는 decision-log 스킬의 `node ${CLAUDE_PLUGIN_ROOT}/skills/decision-log/bin/decision-check.mjs <기능 폴더> [--current | --sync-table]`이다.

검사기는 읽기만 한다. 기능 폴더가 프로젝트 폴더(`CLAUDE_PROJECT_DIR`, 없으면 명령을 부른 현재 폴더) 밖이면 검사하지 않고 종료 코드 2로 끝낸다. 다른 프로젝트에 놓인 문서가 이 프로젝트의 단계가 끝난 것으로 보이지 않게 하려는 것이다. 프로젝트 루트에서 부르면 된다. Node 18 이상, 의존성 없음.

## 단계

| 단계 | 기준 문서 | 내놓는 것 | 끝난 조건 |
|---|---|---|---|
| `spec` | [references/spec.md](references/spec.md) | `spec.md`, `decisions.md`, `checklists/requirements.md`, `sdd.json`, 스펙 루트 README의 기능 행 | `--stage spec` FAIL 0 |
| `clarify` | [references/clarify.md](references/clarify.md) | 질문: decisions.md의 `P` 다섯 개까지. 답 반영: `D` 묶음, 고친 spec, 다시 채점한 점검표 | 질문마다 안과 추천이 있다. 답 반영 뒤 `--stage spec` FAIL 0 |
| `plan` | [references/plan.md](references/plan.md) | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` | `--stage plan` FAIL 0 |
| `tasks` | [references/tasks.md](references/tasks.md) | `tasks.md` | `--stage tasks` FAIL 0 |
| `check` | 아래 "검사기" | 검사 결과 | 없음 |

- 단계 인자에 맞는 기준 문서 하나를 읽는다. 그 문서에 그 단계의 입력, 문서가 담아야 할 것, 보고할 것이 있다.
- 한 번에 한 단계만 한다. 단계 사이에는 사용자 답이 낀다(spec 뒤의 질문, plan에서 나온 새 제안). 답 없이 다음 단계를 쓰면 가정 위에 문서가 쌓이고, 답이 달라지면 모두 다시 써야 한다.
- 검사에서 FAIL이 남으면 그 단계는 끝난 것이 아니다. WARN은 고치거나, 그대로 두는 까닭을 결과 보고에 적는다. INFO는 알림이다.
- 검사기가 보는 것은 형식과 번호가 이어졌는지뿐이다. 내용이 맞는지(기술 중립인지, 질문이 정말 필요한지, 설계가 요구사항을 만족하는지)는 기준 문서에 비춰 쓰는 쪽이 본다.

## 모든 단계에 걸친 규칙

1. **자리.** 문서는 스펙 루트 아래 `specs/NNN-<짧은 이름>/`에 둔다. 스펙 루트를 어디에, 어느 저장소에 둘지는 프로젝트가 정한다(spec-kit 스킬 "폴더 구조"). 대상 레포의 코드는 읽기만 한다.
2. **템플릿.** 스펙 루트의 `.specify/templates/`에 있는 템플릿을 복사해 쓴다. 없으면 spec-kit 스킬의 `init`이 놓는다. 그 템플릿 파일은 고치지 않는다. 섹션 제목은 템플릿의 영문 그대로 두고 본문은 한국어로 쓴다. 템플릿의 안내 주석과 예시 줄은 지우고, 이 기능에 해당 없는 선택 절은 "N/A"로 남기지 않고 절째 지운다. 기능에 필요한 절은 더해도 된다.
3. **결정은 `decisions.md`에만 쓴다.** 규칙은 decision-log 스킬에 있다. spec·plan·tasks에는 지금 유효한 결과만 쓰고 근거는 `(D12)`처럼 번호로 가리킨다. `D`는 사용자가 정한 것에만 붙인다. 쓰는 쪽이 고른 기본값은 결정이 아니다. spec에서는 Assumptions, plan에서는 research.md에 적는다. 사용자 답이 필요한 것은 `P`로 적는다. 원본 clarify가 spec에 쌓는 `## Clarifications` 절은 만들지 않는다. 같은 내용이 두 곳에 있으면 한쪽만 고쳐져 어긋난다.
4. **번호를 잇는다.** 근거 문서의 번호(예: `REQ-`, `BR-`) → spec의 FR과 사용자 이야기 → plan 묶음 → tasks의 작업으로, 앞 문서의 번호를 뒤 문서가 가리킨다. 빠진 요구사항과 근거 없는 설계를 사람 눈이 아니라 검사기로 찾으려는 것이다.
   - 같은 글자를 쓰는 번호는 출처를 붙여 가른다. spec의 `Priority: P1`, decisions.md의 제안 `P1`, 근거 문서가 자기 안에서 매긴 번호(전제 P1 등)가 겹친다. 본문에서 decisions.md의 제안은 `decisions.md P2`로, 근거 문서의 번호는 그 문서가 부르는 이름을 앞에 붙여 `전제 P6`으로 쓴다.
   - 한 번 보고한 번호(FR, SC, 사용자 이야기, 점검표의 CHK)는 다시 매기지 않는다. 뺀 번호는 비워 두고 새 항목은 가장 큰 번호 다음을 쓴다. 놓는 자리는 번호 순이 아니어도 된다. decisions.md의 지난 묶음, 결과 보고, plan과 tasks가 그 번호를 가리키고 있어서, 다시 매기면 고치지 않는 기록이 모두 틀린 번호가 된다.
   - 다른 문서의 `D` 번호는 번호로 옮기지 않고 글로 풀어 쓴다. decision-check가 `D`+숫자를 이 기능의 결정 번호로 읽어 `unknown-cite`를 낸다(`회의록 D6`·`결정명세 D4` 꼴만 예외다).
5. **정해진 것은 다시 정하지 않고, 입력 문서는 고치지 않는다.** 근거 문서와 decisions.md에 이미 답이 있는 것은 묻지 않고 그대로 옮긴다. 근거 문서의 어긋남과 빈틈은 고치지 않고 결과 보고에 적는다.
6. **확인한 것과 옮긴 것과 가정한 것을 가른다.** 코드에서 직접 확인한 사실, 다른 문서에서 옮긴 사실, 쓰는 쪽의 가정을 섞지 않는다. 외부 시스템의 동작은 그 시스템의 공식 문서가 근거다. 확인하지 못한 것은 '미확인'으로 적는다.
7. **이 스킬이 하지 않는 것.** 커밋, 설계 검증 실행, 구현. 설계 검증(`/harness-james:verify-design`)은 사용자가 부르고, tasks까지 쓴 뒤 한 번만 한다.

## 검사기

근거 번호 대조는 기능 폴더의 `sdd.json`으로 켠다. spec 단계에서 만든다. 누가 다시 돌려도 같은 기준으로 검사하게 하려는 것이다.

```json
{
  "sources": ["../../requirements/<기능>.md"],
  "ids": ["REQ-", "BR-"],
  "skip": { "BR-03": "근거 문서 새 판에서 삭제됨" },
  "defer": { "UI-01": "표시 방식(표인지 그림인지)은 화면 설계로" }
}
```

- `sources`: 근거 문서 경로. **기능 폴더 기준**이라 스펙 루트가 놓인 깊이에 따라 `../`의 수가 달라진다(위 예는 스펙 루트가 프로젝트 루트라 기능 폴더가 `specs/NNN-*/`이고, 근거 문서가 `requirements/` 아래에 있을 때). 경로가 틀리면 종료 코드 2로 알린다.
- `ids`: 대조할 번호의 접두어. 무엇을 넣는지는 [references/spec.md](references/spec.md) "근거 번호의 범위"에 있다.
- `skip`: spec이 다루지 않는 번호와 그 까닭. `defer`: spec이 FR로 올리지 않고 plan으로 넘긴 번호와 그 까닭. spec 단계에서는 이어지지 않아도 되고, plan 단계부터 plan 묶음이 가리켜야 한다.
- 근거 문서에서 "정의된 번호"는 표의 첫 칸, 제목, 목록 머리에 나오는 번호다. 그런 자리가 하나도 없는 접두어는 문서에 나온 번호 모두를 센다.
- `--source <파일>`, `--ids <접두어,…>`, `--skip <번호,…>`를 주면 sdd.json 대신 그것을 쓴다. `--source`의 경로는 sdd.json과 달리 **명령을 실행한 폴더 기준**이다. 근거 문서가 없는 기능(사용자 설명으로 시작한 것)은 sdd.json 없이 두고, 대조는 건너뛴다.
- `decisions.md`가 있으면 decision-check도 함께 돌려 한 줄로 보인다.

항목마다 한 줄(`PASS|FAIL|WARN|INFO  ID  문서  요약`)이 나오고 상세가 아래에 붙는다. PASS는 `--verbose`에서 모두 보인다. 종료 코드는 0 = FAIL 없음, 1 = FAIL 있음, 2 = 인자·설정 오류, 프로젝트 폴더 밖의 폴더다.

| ID | 무엇 | 수준 |
|---|---|---|
| `spec-sections` · `plan-sections` | 템플릿의 필수 절이 없다 | FAIL |
| `*-placeholder` | 템플릿 자리표시, 안내 주석, 예시 항목이 남아 있다 | FAIL |
| `spec-stories` | 사용자 이야기가 없거나, 우선순위·Why this priority·Independent Test·받아들임 시나리오 가운데 빠진 것이 있다 | FAIL |
| `spec-scenarios` | Given/When/Then 꼴이 아닌 시나리오 | WARN |
| `spec-fr` · `spec-sc` | FR·SC 항목이 없거나 번호가 겹친다 | FAIL |
| `spec-fr-story` | FR의 이야기 표시(`[US1]`)가 spec에 없는 이야기를 가리키면 WARN, 표시가 없는 FR은 INFO | WARN/INFO |
| `spec-clarify` | `[NEEDS CLARIFICATION]`이 넷 이상이면 FAIL. 셋까지는 spec 단계에서 INFO, plan이 있으면 WARN | FAIL/WARN/INFO |
| `spec-checklist` | 점검표가 없으면 WARN, 미통과 항목은 INFO | WARN/INFO |
| `trace-source` | 근거 문서에 정의된 번호가 spec 어디에도 없다(`skip`·`defer`에 적은 번호는 뺀다) | FAIL |
| `trace-defer` · `trace-defer-plan` | `defer`에 근거 문서에 없는 번호가 있다 · `defer`의 번호를 plan 묶음이 가리키지 않는다 | WARN |
| `trace-unknown` | spec이 근거 문서에 없는 번호를 가리킨다(오타, 다른 문서의 번호) | WARN |
| `trace-bare-fr` | 근거 번호도 결정 번호(`D`)도 없는 FR | INFO |
| `plan-clarify` | plan.md에 NEEDS CLARIFICATION이 남아 있다 | FAIL |
| `plan-artifacts` | plan.md가 가리키는 산출물(research.md 등)이 폴더에 없다 | WARN |
| `trace-fr-plan` · `trace-fr-tasks` | plan 묶음이나 tasks.md가 가리키지 않는 FR, spec에 없는 FR 번호 | WARN |
| `tasks-format` | 작업 줄이 `- [ ] T001 [P] [US1] 설명` 꼴이 아니다 | FAIL |
| `tasks-ids` | 작업 번호가 겹치면 FAIL, 순서가 뒤섞이면 WARN | FAIL/WARN |
| `tasks-story` | 작업이 없는 이야기, spec에 없는 이야기 표시, 이야기 단계인데 표시가 없는 작업. 통과하면 이야기별 작업 수를 보인다 | FAIL |
| `tasks-phase` · `tasks-path` | 단계와 이야기 표시가 어긋남, 이야기 작업에 파일 경로가 안 보임 | WARN |
| `decisions` | decision-check 결과(FAIL·WARN을 그대로 옮긴다). 결정 기록이 없으면 WARN | FAIL/WARN |

## 서브에게 맡길 때

지시서에는 이 스킬이 모르는 것만 적는다. 문서가 담아야 할 것과 끝난 조건은 기준 문서에 있으니 옮겨 적지 않는다.

- 단계 하나와 기능 폴더(spec 단계에서 폴더가 없으면 스펙 루트와 기능을 가리키는 말)
- 근거 문서와 그 판, 번호 접두어
- 이미 정해진 것과 그 자리(근거 문서의 어느 표, decisions.md, 사용자 말의 원자료 경로)
- 기준으로 삼을 헌법·컨벤션 문서(plan, tasks)
- 이번에 하지 않는 것과 건드리지 않는 것
- 결과 파일의 자리

문서의 질은 쓰는 모델의 판단에 달려 있다. SDD 단계를 맡는 서브의 모델(pane-lead `spawn --fable` 등)을 사용자가 정해 두었으면 맡길 때마다 다시 묻지 않고 그 모델로 띄운다. 정한 모델로 띄우지 못하면(한도 등으로 spawn이 다른 모델을 고르면) 맡기기 전에 사용자에게 알린다.

서브는 사용자에게 직접 묻지 않는다. 물을 것은 decisions.md의 `P`와 결과 파일의 "메인에게"에 적고, 묻는 것은 메인이 한다. 사용자 답을 `D`로 적는 일은 사용자 말의 원문을 본 쪽이 한다. 서브에게 맡길 때는 원자료 경로와 줄을 지시서에 준다.

## 결과 보고

단계가 끝나면 다음을 보고한다(서브는 결과 파일에 적는다). 단계별로 더 넣을 것은 기준 문서에 있다.

- 만들거나 고친 파일
- 검사 결과 한 줄(`결과: FAIL n · WARN n · INFO n`)과, 남긴 WARN마다 그대로 두는 까닭
- `--table`이 낸 대조표
- 쓰는 쪽이 정한 가정의 목록(사용자 결정이 아닌 것)
- 사용자 답이 필요한 것(새 `P`)
- 입력 문서에서 본 어긋남과 빈틈
- 확인하지 못한 것
