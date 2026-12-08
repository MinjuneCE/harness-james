# harness-james

james가 쓰는 Claude Code 하네스를 묶은 플러그인 마켓플레이스예요. 레포 자체가 마켓플레이스이고, 플러그인 5개가 들어 있어요. 최근에 바뀐 것은 아래 "0.9.2에서 바뀐 것"과 "0.9.1에서 바뀐 것"에 있어요.

## 이 레포가 보여 주는 것

특정 프로젝트에 묶이지 않고 쓰는 범용 Claude Code 하네스예요. 에이전트에게 일을 맡길 때 쓰는 가드, 검증, 협업 규칙, 결정 기록이 들어 있어요.

- **되돌릴 수 없는 동작 앞의 가드 훅:** push·merge는 확인을 받고 보호 브랜치 직접 push는 거부해요. 가드가 뜨지 못하거나 시간을 넘기면 통과시키지 않고 막아요. [`hooks/`](plugins/harness-james/hooks/)
- **만든 쪽이 채점하지 않는 검증:** 코드 변경과 설계 문서를 따로 띄운 판정 에이전트가 rubric으로 채점하고, 찾은 것은 다른 에이전트가 반증해요. [`pr-verify`](plugins/harness-james/skills/pr-verify/) · [`verify-design`](plugins/harness-james/skills/verify-design/)
- **역할 세션 협업과 장부 계산:** 메인 하나와 서브 여럿으로 일을 나누고, 역할 세션은 공용 게시판에 기록을 남겨요. 게시판과 등록부를 대어 어긋난 곳을 계산해요. [`pane-lead`](plugins/harness-james/skills/pane-lead/) · [`pane-sub`](plugins/harness-james/skills/pane-sub/) · [`pane-collab`](plugins/harness-james/skills/pane-collab/)
- **Spec Kit에 결정 기록과 반영 검사를 더한 것:** spec-kit 형식의 기능 폴더에 결정 기록을 두고, spec·plan이 기록보다 뒤처졌는지 검사해요. [`spec-kit`](plugins/harness-james/skills/spec-kit/) · [`decision-log`](plugins/harness-james/skills/decision-log/) · 돌려 본 예시 [`examples/sdd-sample/`](examples/sdd-sample/)

**확인한 방법:** 스크립트가 있는 스킬과 훅에는 `node --test` 시험이 있어요(mod는 `claude plugin test`). 아래 "개발" 절의 명령으로 돌려요.

**하지 않는 것**

- spec-kit CLI(`specify`)와 `/speckit.*` 명령은 들어 있지 않아요. 템플릿과 폴더 구조만이에요.
- decision-check는 결정 번호가 인용됐는지만 봐요. 내용이 결정대로 반영됐는지는 사람과 에이전트가 읽어야 알아요.
- pane-lead는 herdr pane 안에서만 동작하고, pr-verify는 프로파일이 있는 레포에서만 돌아요.

**만든 방식:** 설계·결정·승인은 본인이 하고, 구현은 Claude Code 에이전트와 함께 했어요.

## 무엇이 들어 있나

| 플러그인 | 구성요소 | 하는 일 |
|---|---|---|
| `harness-james` | 스킬 `pane-lead` | herdr 위에서 메인 Claude pane 하나와 서브 pane(계보당 최대 5개)으로 큰 작업을 나눠 해요. 0.8.0부터 서브 기본 모델은 Opus 5.5이고, `spawn --fable`이면 Fable 주간 한도 90%까지 Fable 5.2예요(아래 "pane-lead 서브 모델"). |
| | 스킬 `pane-sub` | pane-lead 서브가 지키는 공통 규칙(범위와 금지, 결과 파일 형식, "메인에게" 칸, 보통·실행 종류, Fable 모델 층). spawn이 시작 프롬프트 `/harness-james:pane-sub`로 불러요. 0.8.0에서 더했어요. |
| | 스킬 `skill-check` + 에이전트 `skill-check-judge` | 스킬 폴더 하나를 규칙 검사와 rubric 판정으로 채점해 S~F 등급과 고칠 점을 알려 줘요. |
| | 스킬 `pr-verify` + 에이전트 `verify-{orchestrator,judge,refuter,explorer}` | 프로파일이 있는 레포의 브랜치·PR을 보안·성능·아키텍처·신뢰성·관측성·테스트·접근성 차원에서 채점해 BLOCK·REVIEW_REQUIRED·PASS를 판정해요(Opus 5.5 max). 0.6.0부터 이름이 `verify`에서 `pr-verify`로 바뀌었어요(아래 "pr-verify"). |
| | 스킬 `pr-verify-profile` | pr-verify가 쓰는 레포 프로파일의 초안과 구조 목록 변경안을 만들어요. 레포를 읽기 전용 git으로 훑어 뼈대를 쓰고, 기계 점검을 한 뒤, 구조마다 몇 줄이 바뀌면 사람이 보는지 확인 표를 내요. 0.8.0에서 더했어요(아래 "pr-verify"). |
| | 스킬 `verify-design` + 에이전트 `design-verify-{judge,refuter}` | 설계 문서 묶음을 rubric 59기준으로 검증해요. light(무료) · standard · deep(Workflow). |
| | 스킬 `pane-collab` | 역할을 나눈 여러 메인 세션(기본 impl·qa·scenarios·infra·pm)이 SendMessage와 공용 게시판으로 일을 주고받는 규칙, 메시지 양식, 게시판 CLI(아래 "pane-collab"). 0.7.0에서 더했고, 0.8.0부터 게시판이 프로젝트별로 나뉘어요. |
| | 스킬 `project-sub` | 지금 게시판 프로젝트가 아닌 프로젝트의 간단한 일을, 게시판을 전환하지 않고 그 프로젝트에 고정된 서브 하나에 맡겨요. 0.8.0에서 더했어요. |
| | 스킬 `spec-kit` | GitHub spec-kit 형식의 스펙 폴더(`.specify/templates`·`.specify/memory/constitution.md`·`specs/NNN-이름/`)를 프로젝트에 놓고, 기능 폴더를 spec·plan과 결정 기록으로 시작해요. 템플릿은 spec-kit 고정 커밋 원본 그대로예요(MIT). 0.8.0에서 더했어요(아래 "spec-kit·sdd-write·decision-log"). |
| | 스킬 `decision-log` | 기능 폴더의 `decisions.md`에 사용자 결정(D)과 에이전트 제안(P)을 덧붙여 남기고, `decision-check`로 spec·plan의 "반영한 결정" 머리 줄이 기록보다 뒤처졌는지, 대체된 결정을 아직 가리키는지 봐요. 0.8.0에서 더했어요. |
| | 스킬 `sdd-write` | spec-kit 기능 폴더의 spec → clarify(질문과 답 반영) → plan → tasks 본문을 단계마다 정한 기준(입력, 담을 것, 끝난 조건)으로 쓰고, `sdd-check`로 템플릿 형식과 번호 잇기(근거 문서 번호 → FR → plan → 작업)를 확인해요. 0.9.0에서 더했어요(아래 "spec-kit·sdd-write·decision-log"). |
| | 스킬 `memory-check` | 자동 메모리 폴더(MEMORY.md와 메모리 파일)를 읽기만 하며 점검해요: 목차 짝, 200줄·25KB 한도와 예산, 형식, 링크 표기, 포인터, 상시 목록, 중복, 오래된 것, 열람률(`--usage`), memory-guard 스냅숏 대조. 허브 구조의 표시 글은 설정 `layout`으로 바꿔요. 0.9.0에서 더했어요(아래 "memory-check와 memory-guard"). |
| | 스킬 `layout-check` | localhost·`file://` 미리보기를 여러 창 폭과 200% 확대에서 헤드리스 Chrome으로 캡처하고 DOM을 재서, 가로 넘침·글 잘림·카드 높이 어긋남·표 폭·겹침·대비 미달을 FAIL·WARN으로 알려 줘요. 기계로 못 보는 것(묶음·위계)은 기준표로 캡처를 봐요. 바깥 주소는 열지 않아요. 0.9.0에서 더했어요. |
| | 스킬 `learn-viz` | 개념 하나를 다섯 형식(스크롤 이야기, 실험실, 단계 재생, 분해도, 나란히 비교) 가운데 성격에 맞는 하나로 만든 인터랙티브 한 파일 페이지로 보여 주고, claude.ai 비공개 페이지로 올려요. 별도 컨텍스트(fork)에서 만들어요. 0.9.0에서 더했어요(아래 "learn-viz와 learn-ste"). |
| | 스킬 `learn-ste` | 개념을 한국어 STE(ASD-STE100 규칙을 한국어에 옮긴 쉬운 기술 문장) 카드로 설명하고(normal), claude.ai 퀴즈 페이지로 다 익힐 때까지 묻고(quiz·deep), 요청할 때만 다시 공부했던 점을 모아 보여 줘요(review). 한국어 글 검사 도구 ste-check도 있어요. 0.9.0에서 더했어요. |
| | 훅 7개 | push·merge 확인, 보호 브랜치 직접 push 거부, PR 전 pr-verify 게이트, herdr pane 계정 프로필 확인, verify 에이전트 가드, 꺼 둔 pane-collab 역할에게 가는 SendMessage 거부, 자동 메모리 목차의 기존 줄을 지우는 쓰기 거부(아래 "훅"). |
| `work-trace` | mod | 세션 오른쪽 패널에 작업 진행, 막힌 곳, 모델이 무엇을 왜 골랐는지를 실시간으로 보여 줘요. |
| `context-band` | mod | 프롬프트 바로 위에 컨텍스트 사용량, 자동 압축까지 남은 양, 메모리 파일, 비용, 사용량 한도를 한 줄로 보여 줘요. 0.1.4부터 사용량 %·막대·색은 자동 압축 지점 대비로 읽어요(아래 "0.9.1에서 바뀐 것"). |
| `collab-board` | mod | 오른쪽 칸 "게시판" 탭: pane-collab 공용 게시판(`.loop/collab/board.jsonl`)의 진행 중인 일, 최근 끝난 일, 전체 목록, 역할별 처리 현황을 보여 줘요(읽기만). 역할·옛 이름은 `.loop/collab/config.json`을 따라요. `/board`로 열고 닫고, `/board <상태\|역할>`로 걸러요. 0.9.0 마켓플레이스에 더했어요. |
| `code-conventions` | 문서 + 스킬 `install` | 프로젝트에 묶이지 않은 코드 컨벤션(공통 S·V·T·K·C·X, 서버 B, 화면 코드 F)과 요약을 설정 폴더에 깔아 파일 종류마다 자동으로 읽히게 해요. 스택 문서는 예시 둘(Java·Spring, UI 확장)만 있어요. |

## 0.9.2에서 바뀐 것

새 스킬은 없어요. 결정 번호를 읽는 두 검사기(decision-check, verify-design), collab-board의 칩 줄 셈, skill-check의 실행 기록 이름을 고쳤어요.

- **decision-check가 '결정명세' 번호를 다른 체계로 봐요:** `결정명세 D4`처럼 바로 앞에 "결정명세"가 붙은 번호는 `회의록 D6`처럼 이 기록의 번호로 세지 않아요. sdd-write 규칙의 예외 문장도 같이 맞췄어요.
- **'이전 기록' 줄의 범위를 모두 읽어요:** `(D1~D40, D46~D52)`처럼 범위가 여럿이면 모두 아는 번호로 쳐요. 0.9.1까지는 첫 범위만 읽어서, 뒤 범위의 번호를 인용하면 `unknown-cite`가 났어요. 범위와 함께 적은 낱개 번호는 그 번호 하나예요.
- **링크한 기록 파일의 대체도 봐요:** '이전 기록' 줄에 마크다운 링크로 적은 기록 파일(이 기록 파일 기준 상대 경로)을 읽어, 그 파일의 `대체:` 줄도 대체로 쳐요.
  - 그 기록에서 대체된 번호만 가리키는 문서 줄은 `stale-cite`가 돼요.
  - 그 기록이 이 파일의 결정을 대체했으면, 그 결정은 유효한 결정(표, `--current`)에서 빠져요.
  - 링크한 파일을 읽지 못하면 WARN `prior`가 나와요.
- **verify-design이 decisions.md의 정의 줄을 알아봐요:** 역할이 `decision-log`인 문서에서는 들여 쓰지 않은 목록 줄 `- D40 본문`·`- **D41** 본문`을 정의로 읽어요. 0.9.1까지는 decision-log 양식으로 적은 결정을 정의로 찾지 못해서, "정의 없는 참조"와 범위 어긋남이 많이 났어요.
- **collab-board 0.2.2:** 거르기 칩이 차지할 줄 수를 엔진이 그리는 모양대로 세요. 칩은 `N: 이름`, 고른 칩은 `N: [이름]`이고, 단축키가 없는 열 번째 칩부터는 이름만 그려져요. 칩 사이는 한 칸이에요. 0.2.1은 칩마다 "이름 + 5칸"으로 세어서 줄 수를 실제보다 많게 잡을 때가 있었고, 그만큼 목록에 쓸 줄이 줄어 빈 줄이 남았어요.
- **skill-check 실행 기록이 덮어써지던 것:** 기록 이름이 초 단위라서, 같은 1초 안에 같은 스킬을 두 번 검사하면 두 번째 기록(`~/.claude/skill-check/runs/`)이 첫 번째를 덮어썼어요. 이제 초 뒤에 `.2`, `.3`을 붙여 따로 남겨요(`20261208-114012.2-good-skill.json`). 이 때문에 가끔 실패하던 시험도 고쳤어요.

## 0.9.1에서 바뀐 것

새 스킬은 없고, 문서 문장과 훅·mod를 고쳤고 pane-collab에 양식 하나를 더했어요.

- **PR 게이트가 이름을 바꾼 레포도 찾아요:** 프로파일에 새 칸 `repo.github_aliases`(같은 레포의 다른 `owner/repo` 이름)를 둘 수 있어요. 0.9.0까지는 GitHub에서 레포 이름을 바꾼 뒤 새 이름으로 `gh pr create -R`을 주면 프로파일을 못 찾아 게이트 없이 지나갔어요. pr-verify-profile의 점검도 이 칸의 모양과 다른 프로필과의 이름 겹침을 봐요.
- **pane 계정 훅의 잘못 막기 두 가지:** `herdr … --help`·`-h`는 pane을 만들지 않으니 통과해요. `--env` 값을 셸 변수(`$VAR`, `"${ARR[@]}"`, `$(…)`)로 넘긴 명령은 명령 글자에 `CLAUDE_CONFIG_DIR=`가 있으면 통과해요.
- **메인과 서브의 SendMessage는 양쪽으로:** pane-collab과 project-sub에서, 메인과 그 메인의 pane-lead 서브는 SendMessage를 서로 보내요. 서브는 결과와 질문을 자기 메인에 직접 보내고 결과 파일 "메인에게"에도 남겨요. 다른 역할의 메인에는 보내지 않고, 게시판은 메인만 써요.
- **pane-collab 설계 요청 양식:** 게시판 종류 `design-request`와 `templates/design-request.md`를 더했어요. 설계 문서를 맡은 역할이 따로 있는 프로젝트에서, 다른 역할이 설계 빈틈이나 바꿀 점을 그 역할에 보내는 양식이에요. 누가 설계를 맡는지는 프로젝트 안내(`.loop/collab/project.md`)의 "혼자 고치는 것"에 적어요. 결정 양식에는 다른 역할이 들은 설계 결정을 `decisions.md`에 덧붙이고 설계를 맡은 역할 앞 게시판 항목으로 남기는 줄이 생겼어요. collab-board mod는 이 종류를 영어 이름 그대로 보여 줘요.
- **프롬프트 점검 후속:**
  - skill-check rubric의 보고 항목에서 숫자 상한을 빼고 요지와 근거 파일:줄을 쓰게 했어요.
  - verify-judge에 `model` 칸을 시스템 프롬프트의 모델 ID로 채우는 이유를 적었어요.
  - verify-design은 건수 상한을 호출한 쪽이 반증 뒤에 걸어요. 판정자는 미리 줄이지 않고 찾은 것을 모두 내요.
  - pane-collab 구현 요청 양식: PR 전 검증은 계획에만 넣고, 사용자가 돌리라고 할 때 PR 직전 마지막 head에서 한 번 돌려요.
  - decision-log: 회의록이 아닌 다른 문서의 결정은 `D`를 떼고 문서 이름과 번호를 함께 적어요(0.9.0의 "글로 풀어 써요"를 바꿨어요. 번호는 그 문서와 잇는 고리라 남겨요).
- **context-band 0.1.4:** 자동 압축이 켜져 있으면 사용량 %와 막대, 색을 모두 자동 압축 지점 대비로 보여 주고, 줄 끝에 창 전체 대비 %를 흐리게 붙여요. 세션 첫 응답 전에는 그 지점이 아직 움직일 수 있어 창 전체 기준으로 보이고 "자동압축 지점은 첫 응답 뒤"라고 알려요. 펼친 줄에 "창" 줄(창 크기, 쓴 양, 압축 창, 압축 지점)이 생겼어요.
- **learn-viz 스크롤 이야기:** 넓은 화면에서 스크롤 안내 문장이 무대에 가려지던 것을 고쳤어요(안내 문장을 왼쪽 글 칸 안으로 옮김).

## 0.9.0에서 바뀐 것

- **새로 든 것:** 스킬 sdd-write·memory-check·layout-check·learn-viz·learn-ste, 훅 memory-guard, 플러그인 collab-board(mod)예요. 쓰는 법은 아래 각 절에 있어요.
- **pr-verify 고침:** 0.8.0까지 `pr:<번호>` 대상은 PR head 커밋이 로컬에 있어도 "PR head 커밋을 가져오지 못함"으로 멈췄어요. 커밋이 있는지 보는 명령이 성공해도 빈 출력이라 실패로 읽었기 때문이에요. 0.9.0에서 고쳤어요.
- **pr-verify Mac 안 재우기:** macOS에서 실행 동안 `caffeinate -s -i`로 Mac이 잠들지 않게 해요(최대 4시간). 준비 단계가 켜고, `--resume` 때 다시 켜고, 리포트 단계가 꺼요. 끄려면 `VERIFY_NO_KEEP_AWAKE=1`이에요.
- **decision-log:** 묻지 않게 된 제안(P)을 새 묶음에서 닫는 "거둔 제안" 줄을 더했어요. 이유 줄에는 사용자가 말한 까닭만 적고, 반영 위치에 설정 파일도 적을 수 있고, 회의록 밖 다른 문서의 D 번호는 글로 풀어 써요.
- **프롬프트 점검:** 스킬·에이전트 산문 속 모델 이름을 별칭(fable·opus)으로 바꾸고(verify-design과 그 에이전트), 숫자로 준 길이 상한을 숫자 없는 지시로 바꿨어요(pr-verify와 그 판정·오케스트레이터 에이전트). pr-verify-profile은 구조 수와 TEST 가중치를 숫자로 정하지 않고 등록된 프로필을 보고 정해요.
- **require-pr-flow 고침:** 훅 파일 경로에 링크(symlink)가 끼어 있으면 판정 없이 통과시키던 것을 고쳤어요. 보호 브랜치로 가는 push를 링크 경로로 불려도 막아요.
- spec-kit 안내가 본문 쓰기를 sdd-write로 이어요.

## 준비

- **Node 18 이상이 PATH에 있어야 해요.** 훅과 스킬 스크립트가 모두 `node`로 돌아요.
  - layout-check, learn-viz, learn-ste의 퀴즈 페이지 검사(`quiz-page-check`)는 **Node 22 이상**이에요(내장 `WebSocket`).
  - 가드 훅 7개는 모두 `onFailure: block`이에요(아래 "훅이 하는 일"). node를 PATH에서 못 찾으면 **그 맥의 모든 세션에서** Bash 호출과 SendMessage가 막히고, verify-guard가 걸린 Read·Edit·Grep 등도 막혀요.
- **Claude Code 2.1.295 이상**(`onFailure` 필요). 0.9.0은 2.1.335에서 시험했어요(시험 묶음은 0.9.1이 2.1.336, 0.9.2가 2.1.339). work-trace·context-band는 mod API를 써서 최신판이 필요해요. work-trace 0.4.0부터는 **2.1.326 이상**이어야 떠요(`tool.judge`·`tool.run` 이벤트를 써요. 그보다 낮으면 모듈이 통째로 거부돼요).
- git, gh(`pr-verify`의 `pr:N` 대상, 훅이 보는 명령).
- **herdr**(pane-lead용). pane-lead는 herdr pane 안에서만 동작해요. herdr의 에이전트 상태 훅은 herdr가 관리하고 이 플러그인에는 없어요.
- gitleaks(선택). skill-check 비밀값 검사에 써요. 없으면 정규식 검사로 대신해요. skill-check는 `python3`·`bash`가 있으면 대상의 .py·.sh 문법도 봐요.
- **Workflow 기능**(verify-design deep). Claude Code `/config`에서 켜요.
- **Chrome 또는 Chromium**(layout-check, learn-viz·learn-ste의 페이지 검사). layout-check와 learn-viz는 macOS `/Applications`와 Linux `/usr/bin`의 기본 경로를 찾고, learn-ste의 퀴즈 페이지 검사는 macOS 기본 경로만 봐요. 다른 곳이면 `CHROME_BIN`에 실행 파일 경로를 줘요. 없으면 layout-check는 그 안내와 함께 멈추고, learn-viz의 페이지 검사(`viz-run`)는 SKIP이에요.
- **claude.ai 페이지 올리기**(learn-viz, learn-ste의 quiz·deep·review). 세션에 claude.ai 페이지를 올리는 도구(Artifact)가 있어야 해요. 없으면 올리지 않고 로컬 페이지와 게시용 사본 경로를 돌려줘요. learn-ste의 normal 카드는 이 도구 없이 돌아요.

## 설치

```sh
claude plugin marketplace add MinjuneCE/harness-james
claude plugin install harness-james@harness-james
claude plugin install work-trace@harness-james
claude plugin install context-band@harness-james
claude plugin install collab-board@harness-james       # pane-collab 게시판을 화면에서 볼 때만
claude plugin install code-conventions@harness-james   # 쓸 때만. 설치 뒤 /code-conventions:install 실행
```

- 이미 다른 마켓플레이스(예: 로컬 폴더 마켓플레이스)로 work-trace·context-band를 설치했다면 하나만 켜요.
- 업데이트: `claude plugin marketplace update harness-james` → `claude plugin update harness-james@harness-james`(다른 플러그인도 같은 방식). 새 세션부터 적용돼요.
- **pane-lead 계보가 돌고 있을 때는 플러그인을 업데이트하지 않아요.** 실행 중인 계보의 settings에 플러그인 버전 경로가 들어가 있어서, 옛 버전 캐시가 정리되면 그 계보의 훅 경로가 깨져요.

## pane-lead 실행 스크립트(한 번만)

플러그인 설치 경로는 버전마다 바뀌어요. 셸에서 쓸 `pane-lead` 명령은 설치 기록을 읽어 지금 설치된 버전을 찾는 작은 스크립트예요.

```sh
node "$(ls -d ~/.claude/plugins/cache/*/harness-james/*/ | tail -1)skills/pane-lead/bin/pane-lead-shim.mjs" --install
```

- `~/.local/bin/pane-lead`가 생겨요. `~/.local/bin`이 PATH에 있어야 해요(다른 폴더는 `--install <폴더>`).
- 실행할 때마다 `~/.claude/plugins/installed_plugins.json`(`CLAUDE_CONFIG_DIR`을 쓰면 `$CLAUDE_CONFIG_DIR/plugins/…`)에서 user scope 설치를 먼저 찾아요. 업데이트해도 다시 설치할 필요가 없어요.
- 쓰는 법: herdr의 빈 셸 pane에서 `pane-lead main --prefix <접두어>`. 메인 세션은 `/harness-james:pane-lead start <접두어>`로 시작해요.
- Claude 계정 프로필을 여럿 쓰면(`CLAUDE_CONFIG_DIR`):
  - `CLAUDE_CONFIG_DIR=<프로필 폴더> pane-lead main --prefix <접두어>`로 띄워요. pane-lead가 띄우는 서브는 메인의 프로필을 이어받아요.
  - 인계 때 `handover --config-dir <폴더>`는 다음 메인부터 다른 프로필로, `--tab <이름>`은 다음 메인을 새 탭에 띄워요. 기본 프로필로 돌아갈 때는 `--config-dir ~/.claude`예요(`CLAUDE_CONFIG_DIR`를 붙이지 않고 띄워요).
  - 새 프로필에 로그인이 없으면 handover는 새 pane의 로그인·테마 화면을 보고 `login-required`로 멈춰요. 그 프로필로 한 번 로그인한 뒤 다시 실행해요.
  - 플러그인 설치는 프로필마다 따로예요. 쓰는 프로필마다 harness-james를 설치해요.
- 기록은 프로젝트 `.research/pane-lead/`와 `~/.local/state/pane-lead`에 남아요.
- 서브의 규칙은 같은 플러그인의 `pane-sub` 스킬에 있어요. spawn은 서브에 `/harness-james:pane-sub <종류> <모델 층> <지시서> <결과 파일>`을 보내요. 이 스킬이 없으면 spawn이 `no-pane-sub`로 멈춰요(플러그인을 다시 설치해요).
- `spawn --env NAME=value[,…]`은 그 서브의 설정 env에 값을 더해요(`project-sub`의 `COLLAB_PROJECT` 같은 표시). `PANE_LEAD_*`·`GIT_CONFIG_*`·`CLAUDE_CONFIG_DIR`은 거절해요.
- 선택: `.research/pane-lead/attach.json`에 계보별 명령을 적으면 handover가 그 출력을 인계 문서 끝 "기계 계산" 절로 붙여요. 형식은 `{ "handover": { "<접두어>": { "cmd": ["node", "x.mjs", "--doc", "{doc}"], "title": "…", "timeout": 10000 } } }`이고, `{prefix}`·`{doc}`·`{root}`가 채워져요. 실패해도 인계는 이어져요.

## 프로젝트에서 처음 쓰기

### skill-check

- `/harness-james:skill-check <스킬 폴더>`. 실행 기록은 `~/.claude/skill-check/runs/`에 남아요.

### verify-design

1. 프로젝트 루트(git)에 `docs/evaluation/design/profiles/<이름>.json`을 만들어요.
   - 틀: 플러그인의 `skills/verify-design/test/fixtures/bundle-a/profile.json`(합성 예시)
   - 필드 설명: `skills/verify-design/evaluation/profile-schema.md`
   - 묶음 문서 경로(`bundle.roots`·`documents`), 역할, 원 요구 절, 외부 1차 출처, 상한을 채워요.
2. 처음 확인: `/harness-james:verify-design <이름> light`. 비용이 없고 프로파일 경고와 후보가 나와요.
3. 설계 중간: `/harness-james:verify-design <이름>`(standard). 시작 전에 비용 줄이 나와요.
4. 구현 직전: `/harness-james:verify-design <이름> deep`(Workflow 필요, 명시 요청 때만).
5. 결과는 `docs/evaluation/design/reports/<이름>/`에 생겨요. 작업 폴더 `runs/`는 `.gitignore`에 넣기를 권해요.
6. 선택: 프로젝트 고유 금지어 검사 `DV_FORBIDDEN_TERMS_FILE=<목록 파일> node --test <플러그인>/skills/verify-design/test/`. 목록 파일은 한 줄에 정규식 하나예요.

### pr-verify

0.6.0부터 스킬 이름이 `verify`에서 `pr-verify`로 바뀌었어요. 옛 이름 `/harness-james:verify`는 더 이상 안 돼요. 실행 폴더 `.verify/`, 환경 변수 `VERIFY_*`, 평가 폴더, 에이전트 이름 `verify-*`는 그대로라 프로젝트에서 바꿀 것은 없어요. 짧게 `/verify`라고 치면 Claude Code 내장 `/verify`(앱을 빌드해 변경을 확인하는 스킬)가 떠요.

1. 프로젝트(워크스페이스) 루트에 `docs/evaluation/profiles/<이름>.json`을 둬요.
   - 틀: `skills/pr-verify/examples/profile.example.json`, 안내: `skills/pr-verify/references/profile-guide.md`
   - 초안 만들기: `/harness-james:pr-verify-profile <레포 폴더>`. 초안은 `.verify/profile-drafts/`에만 쓰고, `profiles/`로 옮기는 등록은 확인 표를 본 뒤에 해요. 이미 등록된 프로파일을 주면 구조 목록 변경안을 내요. `repo.path`는 워크스페이스 기준 상대 경로로 적어요(밖이면 `../…`).
2. `/harness-james:pr-verify <별칭> [브랜치|pr:N]`. 실행 한 번에 Opus 5.5 max 에이전트가 여러 개 떠서 비용이 커요.
   - `--full`은 갈림점(PR base 또는 `default_base`와 head의 merge-base)부터 전체를 봐요. 장기 브랜치(프로파일 `long_lived_branches`)를 PR로 올리기 전에 써요. `--merge-ref <머지 커밋>`을 더하면 머지 결과와도 비교해요.
   - 한도 등으로 멈추면 `--resume <run_id>`로 같은 실행을 이어 돌려요.
3. `.verify/`는 `.gitignore`에 넣기를 권해요.
4. 선택
   - 평가 폴더를 옮기려면 프로젝트 `.claude/settings.json`에 `"env": {"VERIFY_EVAL_DIR": "<경로>"}`.
   - 프로젝트 전용 위험 CLI 차단(`commands`)과 판정 에이전트가 읽으면 안 되는 리뷰·분석 기록(`blind`)은 `<평가 폴더>/config/guard.json`에 더해요.
   - diff 밖 신호 도구(도달성·대체 장부·복제본·피처맵)는 플러그인에 없어요. 프로젝트가 준비하면 `VERIFY_SIGNAL_BIN`·`VERIFY_FM_BIN`으로 위치를 알려 줘요. 프로파일에 `ledgers`·`dependents`·`feature_map`이 있거나 Gradle 레포인데 도구가 없으면 경고만 남기고 검증은 계속돼요(안내 `references/profile-guide.md` "diff 밖 신호 도구").
   - 플랫폼 검사 도구는 프로파일 `tools[]`에 `kind: "module"`로 더해요.
   - framework·scoring·rubrics는 플러그인 기본값을 쓰고, 프로젝트 평가 폴더에 같은 파일이 있으면 그쪽이 우선이에요.
   - macOS에서는 실행 동안 `caffeinate -s -i`로 Mac이 잠들지 않게 해요(최대 4시간, `--resume` 때 다시 켬, 7단계 report가 끔). 끄려면 `VERIFY_NO_KEEP_AWAKE=1`.

### pane-lead 서브 모델

- 서브는 기본 `claude-opus-5-5`로 떠요. 사용자가 Fable로 하라고 한 일만 `spawn --fable`로 띄우고, 그때 서브가 돌 계정의 Fable 주간 한도가 90% 미만이면 `claude-fable-5-2`, 90% 이상이면 Opus예요. `--model fable|opus`는 한도와 상관없이 정해요. 어느 쪽이든 `--effort`는 넘기지 않아요(모델별 effort는 사용자 settings).
- 한도는 그 계정으로 띄운 headless claude의 `get_usage` 응답에서 읽어요(모델 호출 없음). 계정(설정 폴더)별 마지막 값은 `~/.local/state/pane-lead/fable-limit/<default|dir-…>.json`에 두고 5분 동안 다시 묻지 않아요. `pane-lead status`의 `fable`·`next_sub`에 나와요.
- 일하던 Fable 서브가 한도 창에서 멈추면 `pane-lead switch <name>`이 "Switch to …"를 골라 같은 서브를 Opus로 이어 가요. 창이 없으면 닫고 `spawn --model opus`로 다시 띄워요. `/model`은 쓰지 않아요(새 세션 기본 모델로 저장돼요). 한도 창의 실제 화면은 아직 본 적이 없어서 Claude Code 2.1.325의 문자열로 알아봐요.
- 사용량 크레딧(추가 과금)을 켠 계정에서는 한도 창에 "Continue with usage credits"가 나올 수 있어요. `switch`는 그것을 고르지 않아요.
- `pane-lead model-layer off|on|status`는 `pane-sub`의 Fable 모델 층(네 줄)만 끄고 켜요. 그 뒤에 띄우는 서브부터예요.
- 서브의 결과 파일 맨 위가 `진행:` 줄이면 아직 일하는 중이에요. `status`의 `progress`와 `wait`의 `in_progress`로 보여요.
- 서브 가드(sub-guard)는 원격에 올리는 git 명령과 PR 만들기·머지 명령에 더해, `gh api`·`curl`로 PR을 만들거나 머지하는 호출도 막아요.

### pane-collab

여러 메인 세션이 역할을 나눠 한 작업 공간에서 일할 때 써요. 역할 메인은 pane-lead 계보로 띄워요(기본 계보 `impl`·`qa`·`scn`·`infra`·`pm`, 세션 이름 `<계보>-main-N`). 메시지를 보내거나 받을 때 모델이 스스로 부르기도 하고, `/harness-james:pane-collab`으로 직접 불러도 돼요.

1. 아무것도 준비하지 않아도 돼요. 기본 역할 다섯이 모두 켜져 있고, 게시판 `<작업 공간>/.loop/collab/board.jsonl`은 첫 `collab add` 때 생겨요. 팀 레포 안이라면 `.loop/`를 `.gitignore`에 넣기를 권해요.
2. 선택: 프로젝트 몫은 게시판 옆에 둬요. 안내는 `skills/pane-collab/references/project-guide.md`예요.
   - `.loop/collab/config.json`: 역할 더하기·켜고 끄기, 계보, 옛 이름, 어긋남 규칙. 틀은 `skills/pane-collab/examples/config.example.json`. 깨졌으면 기본값으로 돌고 CLI 출력에 `config` 칸이 붙어요.
   - `.loop/collab/project.md`: 역할별로 혼자 고치는 것, worktree 표, 공유 자원, 프로젝트의 지킬 선. 스킬이 먼저 읽어요.
3. 역할을 끄려면 `{ "roles": { "pm": false } }`. 그 역할은 `collab add --to`에서 거절되고, `pm-main-*`에게 가는 SendMessage는 훅 `role-switch-guard`가 막아요. 지금 값은 `collab roles`로 봐요.
4. 어긋남 계산(`collab gaps`)은 게시판, pane-lead 등록부(`.research/pane-lead/<계보>/registry.json`), 티켓 장부(선택, 기본 `.loop/tickets`)를 대어 봐요. 티켓 장부가 없으면 티켓 규칙은 조용히 건너뛰어요.
5. 프로젝트별 게시판(0.8.0): 항목마다 `project` 칸이 있고, 목표 프로젝트와 역할마다 보고 있는 프로젝트는 `.loop/collab/projects.json`(도구가 씀)에 있어요. `collab switch <이름> --new --title "<뜻>" --by <역할>`로 처음 만들기 전에는 프로젝트 없이 지금처럼 전부 보여요(출력에 `warn`). 전환은 사용자가 시킬 때만이고, 다른 역할은 알림을 받아 `collab switch --accept`로 넘어가요. 서브(`PANE_LEAD_ROLE=sub`)는 전환하지 못하고, 다른 프로젝트 게시판은 `project-sub` 스킬이 `COLLAB_PROJECT`로 고정한 서브만 봐요.
   - 0.7.0 게시판의 옛 줄(`project` 칸 없음)은 공통(`common`)으로 읽어서 어느 프로젝트에서나 보여요. 나누려면 설정 `legacyProjects`에 규칙을 적어요(project-guide "옛 게시판 줄 나누기"). 줄은 고치지 않아요.
6. CLI는 `node <플러그인>/skills/pane-collab/bin/collab.mjs <명령>`이에요. 스킬을 부르면 경로가 채워진 명령이 보여요. 작업 공간은 `--root` > `COLLAB_ROOT` > `PANE_LEAD_ROOT` > `CLAUDE_PROJECT_DIR` > cwd 위로 처음 만나는 `.loop/collab` > cwd 순서로 찾아요.
7. 게시판을 세션 오른쪽 칸에서 보려면 플러그인 `collab-board`를 켜요(읽기만). 기본 역할 다섯(impl·qa·scenarios·infra·pm)을 보이고, `.loop/collab/config.json`의 역할·옛 이름·`legacyProjects`가 있으면 따라요.

### spec-kit·sdd-write·decision-log

스펙을 spec-kit 형식으로 쓰고, 본문은 단계마다 정한 기준으로 쓰고, 진행 중에 바뀐 결정을 기능 폴더마다 기록해요. spec-kit CLI(`specify`)와 `/speckit.*` 명령은 들어 있지 않아요. 템플릿과 폴더 구조만이에요.

1. 스펙 루트를 정해요. 레포 하나면 레포 루트(`.`), 작업 공간 하나에서 레포 여럿을 다루면 `docs/sdd/<레포>`처럼 레포마다 둬요.
2. `/harness-james:spec-kit init <스펙 루트>`: 원본 템플릿 5개와 `LICENSE`·`SOURCE.txt`를 `<스펙 루트>/.specify/templates/`에, constitution 자리를 `.specify/memory/constitution.md`에 놓아요. 있는 파일은 덮어쓰지 않아요.
3. `/harness-james:spec-kit feature <스펙 루트> <짧은 이름>`: 다음 번호의 `specs/NNN-이름/`에 spec.md·plan.md(제목 아래 `**반영한 결정**: 없음` 줄)와 decisions.md를 만들어요. `--no-decisions`면 원본 템플릿 그대로 spec·plan만이에요.
4. 결정이 나오면 decisions.md에 적고(`/harness-james:decision-log`), spec·plan을 고친 뒤 머리 줄 번호를 올려요. `decision-check <기능 폴더>`가 뒤처진 문서, 대체된 결정을 가리키는 줄, 반영 위치에 인용이 없는 결정을 알려 줘요. `--current`는 유효한 결정과 다음 번호, `--sync-table`은 decisions.md의 "지금 유효한 결정" 표를 다시 만들어요.
5. 본문은 `/harness-james:sdd-write <spec|clarify|plan|tasks> <기능 폴더>`로 한 단계씩 써요. 단계 사이에는 사용자 답이 껴요(질문은 decisions.md의 P, 답은 D). `sdd-check <기능 폴더> [--stage spec|plan|tasks] [--table]`은 템플릿 자리표시, 사용자 이야기·FR·SC 형식, tasks 줄 꼴, 근거 번호 잇기(기능 폴더의 `sdd.json`으로 켬)를 보고 decision-check도 함께 돌려요. 읽기만 하고, 프로젝트 폴더 밖의 기능 폴더는 검사하지 않아요.
- spec-kit·decision-log 스크립트는 프로젝트 폴더(`CLAUDE_PROJECT_DIR`, 없으면 명령을 부른 현재 폴더) 밖에는 쓰지 않아요. 프로젝트 루트에서 부르면 돼요.
- 결정 기록을 어느 저장소에 둘지는 프로젝트가 정해요. 여럿이 쓰는 레포에 개인 작업 기록을 넣지 않으려면 작업 공간 쪽 문서 폴더에 스펙 루트를 둬요.
- 템플릿 출처: [github/spec-kit](https://github.com/github/spec-kit) `0443760542e7`의 `templates/`(2026-10-12에 받음), MIT License, Copyright GitHub, Inc. 전문은 `skills/spec-kit/templates/LICENSE`예요.
- pane-collab의 결정 기록 양식(`templates/decision.md`)은 설계 결정의 기록 위치로 기능 폴더 `decisions.md`를 먼저 가리켜요.

### memory-check와 memory-guard

설정 없이 돌아요. 상시 목록·문턱·허브 표시 글을 바꾸려면 `skills/memory-check/memory-check.example.json`을 메모리 폴더 바로 위(`<설정 폴더>/projects/<프로젝트>/memory-check.json`)에 복사해 고쳐요. 메모리 폴더 안에는 두지 않아요.

- memory-guard는 플러그인을 켜면 모든 프로젝트의 자동 메모리 목차에 걸려요(아래 "훅이 하는 일"). 같은 훅을 프로젝트 settings에도 따로 걸어 두었다면 하나만 켜요.

### learn-viz와 learn-ste

두 스킬은 따로 부르지만 개념 폴더를 함께 써요.

1. `/harness-james:learn-viz <개념> [--format story|lab|replay|anatomy|compare] [--from <문서>] [--slug <이름>] [--local]`: 개념 페이지를 만들어 올리고, URL과 고른 형식·이유, 장면 목록(`#scene-N`)을 돌려줘요.
2. `/harness-james:learn-ste <개념>`: 개념 카드를 대화에 답하고 `~/learn/<slug>/card.md`에 남겨요. `quiz <개념>`·`deep <개념>`은 퀴즈 페이지를 만들어 올리고, `review`는 퀴즈 기록에서 복습할 점을 모아 보여 줘요.

- 개념 폴더는 `~/learn/<slug>/`, 목록은 `~/learn/index.json`이에요. 사용자 홈 아래 한 곳이라, 어느 설정 폴더(`CLAUDE_CONFIG_DIR`)로 불러도 같은 곳을 써요.
- 사내 기밀이 든 개념(예: `--from`으로 받은 사내 문서)으로 보이면 올리지 않고, 로컬 경로와 "게시 확인 필요"를 돌려줘요. 허락하면 `--publish <slug>`로 올려요.
- 올릴 도구가 없을 때는 위 "준비"의 claude.ai 줄을 봐요. 부른 쪽이 올린 뒤 기록 명령을 불러요. learn-viz는 `--local`이면 늘 올리지 않아요. review는 퀴즈 페이지의 기록을 ArtifactData로 읽어요.
- 두 스킬의 결정은 각 스킬의 `references/decisions.md`에 있어요. 코드와 문서의 `D14` 같은 번호가 거기를 가리켜요.

### code-conventions

플러그인은 `CLAUDE.md`나 `rules/`를 컨텍스트로 싣지 못해요(공식 문서 plugins manifest-reference "Standard layout"). 그래서 설치 스킬이 문서와 요약을 설정 폴더에 복사하고, 그 뒤로는 Claude Code의 rules 기능이 파일 경로에 맞춰 요약을 읽어요. 플러그인을 켜기만 해서는 아무 일도 일어나지 않아요.

1. 플러그인 설치 뒤 세션에서 `/code-conventions:install`을 한 번 실행해요.
   - `<설정 폴더>/conventions/`에 전체 문서, `<설정 폴더>/rules/conventions-*.md`에 요약 3개(공통, 서버, 화면)가 생겨요. 설정 폴더는 `CLAUDE_CONFIG_DIR`, 없으면 `~/.claude`예요. 프로필마다 따로 실행해요.
   - 요약은 다음 세션부터, 해당 종류의 파일을 읽거나 고칠 때 읽혀요(공통: 주요 언어 파일, 서버: `*.java`·`*.kt`·`*.go`·`*.py` 등 서버 언어 파일, 화면: `*.jsx`·`*.tsx`·`*.vue`·`*.svelte`·`*.liquid`).
2. 플러그인을 업데이트한 뒤에는 `/code-conventions:install check`로 비교하고, 다르면 `/code-conventions:install`로 갱신해요. 깐 파일은 자동으로 따라오지 않아요.
3. 같은 자리에 이 스크립트가 깔지 않은 파일이나 깐 뒤 손으로 고친 파일이 있으면 덮어쓰지 않고 멈춰요. 덮어쓰려면 `--force`.
4. 걷어 낼 때는 `/code-conventions:install uninstall`. 이 스크립트가 깐 파일만 지워요.
5. 프로젝트 몫(쓰는 층, 스택 문서, 폴더 이름, 예외)은 프로젝트 문서에 적어요. 목록은 `conventions/README.md` "프로젝트가 적는 것"이에요.
6. 스택 문서는 규칙이 아니라 예시예요(`conventions/examples/`, Java·Spring 하나, UI 확장 하나). 자동으로 읽히지 않고, 프로젝트가 그 스택을 쓰면 예시 요약을 프로젝트의 `.claude/rules/`로 옮겨 켜요. 방법은 `conventions/examples/README.md`예요.

### 권한

- pr-verify·verify-design은 `node <플러그인>/skills/<스킬>/scripts/*.mjs`를 Bash로 실행해요. 자주 쓰면 `Bash(node:*)` 허용을 고려해요.
- pane-collab은 스킬 `allowed-tools`로 자기 collab CLI 실행과 양식 읽기를 허용해 둬요. 스킬을 부른 세션에서는 확인 창 없이 돌아요(2.1.322 default 모드에서 확인, 스킬 없이 같은 명령은 확인을 요구).
- pane-sub는 자기 폴더 읽기(`layers/fable.md`)를, project-sub는 pane-collab CLI 실행과 pane-lead 지시서 양식 읽기를 허용해 둬요. spec-kit·decision-log는 자기 스크립트 실행과 자기 폴더 읽기(템플릿·양식)를 허용해 둬요. project-sub는 이웃 스킬을 `${CLAUDE_PLUGIN_ROOT}/skills/<스킬>/…`로 가리켜요. Bash 허용 규칙은 명령 글자 그대로 맞춰 보고 Read 규칙은 정리한 경로로 맞춰 봐서, `${CLAUDE_SKILL_DIR}/../` 꼴은 Read에서 막혀요(2.1.330 `--plugin-dir`에서 확인).
- sdd-write는 자기 검사기 실행, 자기 폴더 읽기(기준 문서), decision-log의 decision-check 실행(`${CLAUDE_PLUGIN_ROOT}/skills/decision-log/…`)을 허용해 둬요(2.1.335 `--plugin-dir`에서 확인).
- memory-check·layout-check는 자기 스크립트 실행과 자기 폴더 읽기를 허용해 둬요(2.1.335 `--plugin-dir`에서 확인). layout-check 캡처는 기본이 OS 임시 폴더라 볼 때 확인 창이 떠요. `--out`을 작업 폴더 안으로 주면 확인 없이 읽혀요.
- learn-viz·learn-ste는 자기 폴더 읽기와 자기 도구(`bin/*.mjs`) 실행을 허용해 둬요. 이웃 스킬은 `${CLAUDE_PLUGIN_ROOT}/skills/<스킬>/…`로 허용해요(learn-viz → learn-ste `ste-check` 실행, learn-ste → learn-viz `guide/` 읽기). learn-viz 포크와 learn-ste가 띄운 하위 에이전트도 확인 창 없이 읽고 실행했고, 규칙을 뺀 대조군은 막혔어요(2.1.335 `--plugin-dir`에서 확인). `~/learn/`에 파일을 쓰는 것(Write)은 따로 허용하지 않아서 세션의 권한 설정을 따라요.

## 훅이 하는 일

플러그인 훅은 플러그인을 켠 맥의 **모든 레포·모든 세션**에 걸려요. 개인 레포도 포함이에요.

| 훅 | 범위 | 동작 |
|---|---|---|
| require-push-approval | 모든 레포 | 모든 `git push`와 `gh pr merge`에 사용자 확인을 받아요. settings의 `permissions.ask`가 따로 필요 없어요. |
| require-pr-flow | 모든 레포 | 보호 브랜치(main·master·dev·develop·development·stg·stage·staging·prd·prod·production)로 직접 push하면 거부해요. |
| require-verify-before-pr | pr-verify 프로파일이 있는 레포만 | `gh pr create` 전에 지금 HEAD의 pr-verify 리포트를 봐요. 없거나 BLOCK·REVIEW_REQUIRED면 확인을 받아요. 장기 브랜치(`long_lived_branches`) PR은 갈림점 기준 `--full` 리포트가 있어야 넘어가요. 확인 사유에 어느 검증 범위에도 안 든 커밋 수를 붙여요. worktree·다른 곳의 clone에서도 레포를 찾아요. `-R` 값과 origin 주소는 프로파일의 `repo.github`과 `repo.github_aliases`(GitHub에서 바꾼 이름)로 찾아요. 다른 레포에서는 조용해요. |
| require-pane-account | `CLAUDE_CONFIG_DIR`을 쓰는 세션만 | `herdr pane split`·`tab create`·`workspace create`에 `--env CLAUDE_CONFIG_DIR=…`가 없으면 거부해요. herdr는 새 pane을 herdr 서버의 환경으로 띄워서, 그대로면 서브가 기본 계정으로 떠요. 값을 직접 준 명령과 원격 대상(`--machine`·`--remote`), 도움말(`--help`·`-h`)은 통과해요. 인자를 셸 변수로 넘긴 명령은 명령 글자에 `CLAUDE_CONFIG_DIR=`가 있으면 통과해요. 기본 프로필 세션에서는 바로 끝나요. |
| verify-guard | verify 에이전트만 | 훅 입력의 `agent_type`이 `harness-james:verify-*`일 때만 판정해요(쓰기 제한, 보정·정답 자료와 다른 실행 폴더, 프로젝트가 `guard.json` `blind`로 정한 기록을 경로 규칙으로 차단 — 재귀 검색·glob·git 기록 포함, 하위 에이전트 제한). /pr-verify 1단계가 실행을 세션에 등록하고, 판정 에이전트는 그 세션의 실행 폴더만 읽어요. 다른 세션은 내장 모듈과 정규식 하나만 쓰고 바로 끝나요. |
| role-switch-guard | `.loop/collab/config.json`에서 역할을 끈 작업 공간만 | SendMessage 받는 이름이 꺼진 역할의 메인(`<계보>-main-*`, 옛 계보 포함)이면 거부해요. 꺼 둔 역할을 메시지로 깨워 토큰을 쓰지 않게 하려는 거예요. 프로젝트 설정이 없거나 깨졌으면 아무것도 막지 않아요. 설정은 pane-collab CLI와 같은 모듈로 읽어요. |
| memory-guard | 자동 메모리 목차(`…/projects/<프로젝트>/memory/MEMORY.md`, settings `autoMemoryDirectory`)만 | Write로 기존 항목 줄이 하나라도 사라지면, Edit로 3줄 이상(`MEMORY_GUARD_EDIT_LIMIT`) 사라지면, Bash로 목차를 덮어쓰거나 지우거나 옮기거나 제자리에서 고치면(`>`·tee·cp·mv·rm·`sed -i` 등) 거부해요. `>>`·`tee -a` 덧붙이기와 한 줄 Edit는 지나가고, 지나간 쓰기 직전 목차를 스냅숏으로 남겨요(`${MEMORY_GUARD_STATE_DIR:-${XDG_STATE_HOME:-~/.local/state}/memory-guard}/<이름>/`, 50개까지). 여러 세션이 함께 쓰는 목차가 통째 쓰기로 줄을 잃지 않게 하려는 거예요. memory-check가 이 스냅숏과 대조해요. |

- **가드가 실패하면 막아요(`onFailure: block`, Claude Code 2.1.295 이상):** 위 일곱 훅과 pane-lead 서브의 sub-guard가 해당해요. 가드가 시작하지 못하거나(node·스크립트를 못 찾음), 0·2 밖의 코드로 끝나거나, 정한 시간(5~15초)을 넘기면 그 도구 호출을 막고 `… failed; blocking because onFailure is "block"`(시간 초과는 `timed out; blocking …`)과 원인을 보여 줘요. 이 필드가 없으면 그런 실패는 조용히 통과해서 가드가 꺼진 것과 같아요. 2.1.316에서 플러그인 훅(Bash)으로, 2.1.322에서 SendMessage 훅으로 확인했어요.
- push 확인과 보호 브랜치 거부 메시지는 "프로젝트 규칙:"으로 시작해요.
- 플러그인 에이전트에서는 frontmatter `hooks`가 돌지 않아서, verify-guard는 플러그인 `hooks/hooks.json`에 걸려 있어요.

## 알려진 점

- **플러그인 경로 읽기 권한:** 플러그인 설치 경로는 작업 폴더 밖이라 하위 에이전트의 Read와 Workflow `scriptPath`가 권한을 묻거나 막혀요. 그래서 pr-verify·verify-design은 실행할 때 판정 기준(framework·rubric 등)과 deep 워크플로를 작업 폴더(RUN_DIR)에 복사해 써요. 플러그인 경로에 Read 허용을 따로 줄 필요는 없어요.
- **계보가 돌 때 업데이트하지 않기:** 위 "설치" 참고.
- **짧은 이름이 모호할 때:** 플러그인 스킬은 `/harness-james:<스킬>`이 정식 이름이에요. 같은 이름의 사용자·프로젝트 스킬이 없으면 `/<스킬>`도 돼요. 같은 이름이 있으면 접두어를 붙여요. 에이전트는 항상 `harness-james:<에이전트>`로 불러야 해요(스킬 `agent:`에 짧은 이름을 쓰면 오류 없이 다른 에이전트로 떨어져요).
- 플러그인 이름 `harness-james`는 코드(skill-check·pr-verify·verify-design의 에이전트 참조, `verdict.mjs`, `deep.mjs`)에 박혀 있어요. 이름을 바꾸면 그곳들도 같이 바꿔야 하고, 테스트가 어긋남을 잡아요.
- **mod 훅이 건너뛰어지는 환경:** 다른 플러그인이 맨 바깥 단계에 앉아 `classic.*`와 `session.compact` 이벤트에서 사용자 mod의 훅을 건너뛰는 환경이 있어요. work-trace 0.4.0과 context-band 0.1.3부터는 도구 실행 시간·실패, 자동 판정과 거부, 확인 창 대기를 건너뛰어지지 않는 이벤트(`tool.judge`, `tool.run`, `tool.call`)에서 얻어요. `classic.StopFailure`와 `session.compact` 두 훅은 남아 있어서, 그런 환경에서는 API 오류로 멈출 때와 압축 때 "hook was skipped" 알림이 세션마다 한 번 뜨고, 그 정보는 추정으로 채워져요.
- **0.9.2에서 재지 않은 것:** 0.9.2도 시험 묶음과 `claude plugin validate`만 돌렸어요. collab-board의 칩 줄 수는 엔진 문서에 적힌 plain 단추 모양대로 손으로 센 값과 맞춰 봤고, 실제 화면에서 다시 재지는 않았어요.
- **0.9.1에서 재지 않은 것:** 0.9.1은 시험 묶음과 `claude plugin validate`만 돌렸어요. `--plugin-dir` 실측과 실제 설치는 다시 하지 않았고, context-band의 새 표시는 `claude plugin test`로만 봤어요.
- **0.9.0에서 재지 않은 것:**
  - 실제 설치본(캐시 경로 `~/.claude/plugins/cache/…/0.9.0/`)에서의 새 스킬 허용 규칙, memory-guard 훅 경로, collab-board 로드. 모두 `--plugin-dir`에서만 확인했어요.
  - collab-board "게시판" 탭이 화면 있는 대화형 세션에 그려지는 모습과 `/board` 단축키·마우스 조작. `claude plugin test`의 시험 엔진과 렌더 덤프로만 봤어요.
  - learn-viz·learn-ste를 처음부터 끝까지 돌린 결과(claude.ai 올리기, `~/learn` 쓰기, 퀴즈 기록 읽기). 페이지 빌드와 검사는 스크립트로만 확인했어요.
  - pr-verify의 실제 `caffeinate` 잠자기 방지 효과와 원격 PR head 가져오기. 가짜 명령과 원격 없는 레포로만 시험했어요.
  - 모델이 sdd-write로 실제 근거 문서에서 spec → plan → tasks를 쓰는 흐름. 검사기와 기준 문서 읽기만 확인했어요.
  - Chrome이 없는 Mac과 Linux. Chrome이 없을 때의 동작은 코드로만 봤어요.

## 개발

```sh
# harness-james
(cd plugins/harness-james/skills/pane-lead && node --test test/*.test.mjs)
(cd plugins/harness-james/skills/skill-check && SKILL_CHECK_RUNS_DIR="$(mktemp -d)" node --test test/)
(cd plugins/harness-james/skills/pr-verify && node --test test/)
(cd plugins/harness-james/skills/pr-verify-profile && node --test test/)
(cd plugins/harness-james/skills/verify-design && node --test test/ && node scripts/check-workflow.mjs)
(cd plugins/harness-james/skills/pane-collab && node --test test/)
(cd plugins/harness-james/skills/decision-log && node --test test/)
(cd plugins/harness-james/skills/spec-kit && node --test test/)
(cd plugins/harness-james/skills/sdd-write && node --test test/)
(cd plugins/harness-james/skills/memory-check && node --test test/)
(cd plugins/harness-james/skills/layout-check && node --test test/)   # 일부는 헤드리스 Chrome을 띄워요
(cd plugins/harness-james/skills/learn-viz && node --test test/)      # 일부는 헤드리스 Chrome을 띄워요
(cd plugins/harness-james/skills/learn-ste && node --test test/*.test.mjs bin/*.test.mjs)
(cd plugins/harness-james/hooks && node --test test/)
# mod
claude plugin test plugins/work-trace
claude plugin test plugins/context-band
claude plugin test plugins/collab-board
# code-conventions
(cd plugins/code-conventions && node --test test/)
# 매니페스트
claude plugin validate . && for p in plugins/*; do claude plugin validate "$p"; done
```
