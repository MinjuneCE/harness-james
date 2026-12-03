# plan 단계

spec이 말한 "무엇을, 왜"를 "어떻게"로 옮긴다. 대상 레포의 실제 구조 위에서, tasks가 작업을 뽑을 수 있을 만큼 구체적으로 쓴다.

## 시작할 수 있는 조건

- `sdd-check --stage spec`에 FAIL이 없다.
- plan을 막는 `P`와 `[NEEDS CLARIFICATION]`이 닫혀 있다. 열려 있으면 쓰지 않고 그 사실을 보고한다. 사용자나 메인이 "이 가정으로 진행"이라고 한 것만 예외이고, 그때는 plan에 가정이라고 적고 `P`는 열어 둔다.
- 기준으로 삼을 헌법·컨벤션 문서가 정해져 있다. 정해지지 않았으면 새로 만들지 않고 무엇을 기준으로 할지 묻는다.

## 입력

- spec.md 전부, `decision-check --current`가 내는 유효한 결정
- 헌법(스펙 루트의 `.specify/memory/constitution.md`)과 대상 레포의 컨벤션 문서
- 대상 레포의 코드(읽기 전용). Technical Context와 Project Structure는 코드에서 확인한 값으로 쓴다.
- 근거 문서에 딸린 내부 분석(데이터 출처, 준비 상태)이 있으면 그것
- spec이 plan으로 넘긴 것: `sdd.json`의 `defer`에 적힌 근거 번호와 근거 문서의 그 자리(표시 방식, 칸 구성 등), 그리고 근거 문서에 사용자가 정한 구현 제약의 원문. spec은 이것을 업무의 말로만 적었다.
- 템플릿 `plan-template.md`

## 내놓는 것

**plan.md**
- 머리에 `**반영한 결정**` 줄을 둔다.
- Summary: spec의 핵심 요구와 고른 기술 접근을 몇 문장으로.
- Technical Context: 언어와 판, 주요 의존, 저장소, 시험 도구, 대상 환경, 성능 목표, 제약, 규모. 대상 레포에서 확인한 실제 값을 쓴다. 모르는 칸은 처음에 `NEEDS CLARIFICATION`으로 두고 research에서 풀어, 끝날 때는 하나도 남지 않게 한다(검사기 `plan-clarify`).
- Constitution Check: 헌법의 원칙마다 이 설계가 지키는지를 적는다. 어기는 것이 있으면 설계를 바꾸거나, Complexity Tracking 표에 왜 필요한지와 더 단순한 안을 버린 까닭을 적는다. 설계(data-model, contracts)를 쓴 뒤 다시 보고, 다시 봤다는 것을 적는다. 설계를 쓰는 동안 원칙을 어기게 되는 일이 흔하기 때문이다.
- Project Structure: 이 기능이 닿는 실제 경로를 적는다. 템플릿의 Option 묶음과 `[REMOVE IF UNUSED]` 줄은 남기지 않는다. 레포가 여럿이면 레포마다 나눠 적는다.
- 기능에 필요한 설계 절(흐름, 실패 처리, 운영 순서 등)은 더해도 된다.

**research.md** (Phase 0)
- Technical Context의 모르는 것, 새로 쓰는 의존, 외부 연동마다 항목 하나를 둔다. 항목은 Decision(고른 것), Rationale(고른 까닭), Alternatives considered(견준 다른 안)로 쓴다.
- 근거를 단다: 코드는 `파일:줄`, 외부 시스템은 공식 문서 주소. 확인하지 못한 것은 '미확인'으로 적고 무엇으로 확인할 수 있는지 적는다.
- 여기의 Decision은 쓰는 쪽의 기술 선택이고 decisions.md의 `D`가 아니다. 번호를 붙이려면 `R-01`처럼 다른 글자를 쓴다. 비용, 운영 부담, 권한, 범위, 일정이 갈리는 선택은 여기서 정하지 않고 `P`로 올린다. 그것은 사용자가 고를 일이다.

**data-model.md** (Phase 1, 데이터를 다루는 기능일 때)
- spec의 Key Entities를 엔티티, 필드, 관계, 검증 규칙, 상태 전이로 옮긴다. 검증 규칙에는 근거 FR을 단다.
- 이미 있는 것을 쓰는지 새로 만드는지를 엔티티마다 밝힌다.

**contracts/** (Phase 1, 밖으로 드러나는 인터페이스가 있을 때)
- API, 이벤트, 명령, 화면 계약처럼 다른 시스템이나 사람이 기대는 약속을 적는다. 형식은 프로젝트에 맞춘다(OpenAPI, GraphQL, 표를 쓴 md). 안에서만 쓰는 것이면 만들지 않는다.

**quickstart.md** (Phase 1)
- 기능이 끝에서 끝까지 도는지 확인하는 순서다: 준비, 실행 명령, 기대하는 결과. 계약과 데이터 모델은 다시 적지 않고 가리킨다. 구현 코드는 넣지 않는다.

만들지 않은 산출물은 plan.md의 Documentation 목록에서도 지운다(검사기 `plan-artifacts`).

## 얼마나 구체적으로

- tasks가 "어느 파일에 무엇을 만든다"를 뽑을 수 있어야 한다. 모듈과 경로, 인터페이스의 모양, 데이터의 모양까지 쓴다.
- 구현 본문은 쓰지 않는다. 클래스 전체, 마이그레이션 전문, 테스트 코드는 구현 단계의 일이다. plan에 코드가 있으면 그것이 두 번째 원본이 되어 실제 코드와 어긋난다.

## 번호 잇기

- spec의 모든 FR이 plan 묶음(plan.md, research.md, data-model.md, quickstart.md, contracts/) 어딘가에서 다뤄지고 그 자리에 `FR-번호`가 있어야 한다. 한곳에 모은 표로 두든 본문에 괄호로 달든 형식은 자유다.
- 설계 없이 지켜지는 FR(예: "어떤 동작을 제공하지 않는다")도 어디서 지켜지는지 한 줄은 있어야 한다. 검사기가 빠진 FR을 WARN으로 낸다.
- 사용자 결정에서 온 설계에는 `(D번호)`를 단다.
- `sdd.json`의 `defer`에 적힌 근거 번호는 plan 묶음 어딘가에서 다루고 그 자리에 번호를 적는다(검사기 `trace-defer-plan`). 화면 계약이나 research.md의 표에 번호마다 한 줄이면 된다. 근거 문서의 값과 다르게 설계하면 그 까닭을 research.md에 적는다.

## 끝난 조건과 보고

- `sdd-check --stage plan`에 FAIL이 없다.
- SKILL.md "결과 보고"의 항목에 더해: Technical Context 요약, Constitution Check 결과(어긴 것과 그 정당화), research 항목 수와 '미확인'으로 남은 것, 코드에서 직접 확인한 것과 문서에서 옮긴 것의 구분, 새 `P`.
- plan에서 사용자가 골라야 하는 것이 새로 나왔으면 tasks로 가기 전에 답을 받는다.
