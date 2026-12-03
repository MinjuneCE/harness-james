---
name: memory-check
description: 자동 메모리 폴더 읽기 전용 점검(memory check, MEMORY.md 점검). 목차와 메모리 파일의 짝(허브 구조면 상위 층·허브 소속·교차 줄까지), 25KB·200줄 한도와 내부 예산, frontmatter 필수 칸, [[링크]] 표기 어긋남과 별칭 표, 본문 경로가 아직 있는지와 git 추적 여부, 상시 목록, 겹치는 description, 오래된 project·reference, 대화 기록 속 열람 수, 보호 hook 스냅숏 대비 사라진 목차 줄을 PASS·WARN·FAIL·INFO로 보고한다. 사용자가 메모리 점검이나 MEMORY.md 점검을 요청할 때, 메모리 정리 세션(합치기·지우기·허브로 접기)을 시작하기 전과 끝낸 뒤, 목차가 한도나 내부 예산에 다가갔을 때 쓴다. 메모리 파일과 목차를 고치지 않고(고치기는 세션이 한 항목씩 사용자 확인을 받아 한다), 합칠지 지울지 정하지 않으며, CLAUDE.md나 스킬 문서는 보지 않는다.
argument-hint: "[--usage [--since YYYY-MM-DD]] [--json] [--out <파일>] [--memory-dir <폴더>] [--config <파일>]"
allowed-tools: Read(/${CLAUDE_SKILL_DIR}/**) Bash(node ${CLAUDE_SKILL_DIR}/bin/memory-check.mjs *)
---

# memory-check

```bash
node ${CLAUDE_SKILL_DIR}/bin/memory-check.mjs                              # 마크다운 보고서
node ${CLAUDE_SKILL_DIR}/bin/memory-check.mjs --usage --since <YYYY-MM-DD>   # 열람 수까지, 날짜는 보고 싶은 기간의 첫날
node ${CLAUDE_SKILL_DIR}/bin/memory-check.mjs --json --out /tmp/mc.json    # 기계용
```

- 프로젝트 루트(또는 그 아래)에서 실행한다. 메모리 폴더와 설정 파일은 아래 "어디를 보나"대로 찾는다.
- 메모리 폴더에는 아무것도 쓰지 않는다. `--out`이 메모리 폴더 안이거나(대소문자만 다른 경로 포함) 메모리 파일을 가리키는 링크이거나, 심볼릭 링크면 거부한다.
- 종료 코드: FAIL이 없으면 0, FAIL이 있으면 1, 인자·설정·폴더 오류면 2.
- Node 18 이상, npm 패키지 없음. git 2.31 이상이 필요하다(레포 루트·worktree 확인과 추적 여부, `--path-format`). git이 없으면 포인터가 모두 미추적으로 나온다.

## 결과를 받은 뒤

- 보고서 맨 위 줄이 판정별 개수다. FAIL은 고쳐야 할 것, WARN은 볼 것, INFO는 참고 목록이다.
- 고칠 것이 있으면 사용자에게 보여 주고, 사용자가 고른 것만 한 항목씩 고친다. `MEMORY.md`는 Write로 통째로 쓰지 않고 줄 단위 Edit로 고친다. 여러 세션이 같은 폴더를 함께 쓰기 때문이다.
- 중복 의심, 오래된 것, 대상 없는 링크는 판단 재료일 뿐이다. 합치기·지우기는 사용자가 정한다.

## 점검 항목

| # | 점검 | FAIL | WARN | INFO |
|---|---|---|---|---|
| 1 | 짝 맞추기 | 목차나 허브가 가리키는데 파일 없음, 어디에도 없는 파일(고아), 소속이 둘, 목차에 없는 허브, 교차 줄이 없는 파일을 가리킴 | 교차 줄("Also applies here") 글자가 소속 줄과 다름, 교차 줄의 "(filed in hub X)"가 실제 소속과 다름, 허브 줄의 항목 수 `(N)`가 실제와 다름 | - |
| 2 | 예산 | 실리는 내용이 한도(25,000B·200줄)를 넘음 | 내부 예산(기본 10,000B) 초과, 허브가 허브 예산(기본 8KB) 초과, "New, not filed yet" 줄이 문턱(기본 15) 초과 | 원본과 실리는 내용(frontmatter·블록 HTML 주석 제외)의 줄·바이트와 한도 대비 % |
| 3 | 형식 | frontmatter 없음, `name`·`description`·`metadata.type` 없음, type이 user·feedback·project·reference가 아님, `name` 겹침 | - | `modified` 없는 파일 목록 |
| 4 | 링크 표기 | - | `[[x]]`가 파일 이름 줄기나 접두어·`_`/`-` 변형으로 씀 | 글자만 비슷한 이름이 있음(후보 목록만 보이고 하나로 정하지 않음, 뜻은 사람이 확인), 대상 없음(규칙상 아직 없는 이름을 가리켜도 됨), 별칭 표와 바른 표기 |
| 5 | 포인터 | - | 본문·허브의 백틱 경로와 `[ref → 경로]`가 없음, `.research/` 아래(git 밖) | 없지만 자리 표시(`T-YYMMDD-NN`, `x.md`, `-N`)·다른 레포 기준(`.git/…`)·서버 경로(`/etc`, `/opt`, `/app` 등)이거나 같은 줄이 지웠다·옮겼다고 적은 것, 레포 안 미추적 경로, 기준을 알 수 없는 상대 경로 |
| 6 | 상시 목록 | 설정의 상시 파일이 `MEMORY.md`에 없음(허브에만 있으면 따로 표시) | 상시 목록의 파일이 폴더에 없음 | 설정 파일 없음 |
| 7 | 중복 의심 | - | - | description 낱말 겹침(Jaccard)이 문턱(기본 0.5) 이상인 쌍 |
| 8 | 오래된 것 | - | - | project·reference 중 `modified`가 N일(기본 30) 넘은 것. 지우라는 뜻이 아니라 확인 목록 |
| 9 | 열람률(`--usage`) | - | - | 대화 기록 속 본문 읽기 횟수(파일별·세션별, 허브에 접힌 기억 따로) |
| 10 | 스냅숏 대조 | - | 보호 훅(같은 플러그인의 memory-guard)의 마지막 스냅숏에 있던 목차 줄이 지금 목차와 허브 어디에도 없음 | 스냅숏 없음 |

- 목차 구조는 아래 "목차 구조"의 표시 글로 알아낸다. 허브 파일이 없으면 평평한 목차로 보고 1번은 `MEMORY.md`만 맞춘다.
- 링크·포인터는 코드 블록과 인라인 코드 속 `[[…]]`를 링크로 세지 않는다. 포인터는 반대로 인라인 코드 속 경로를 본다. `/pr-verify` 같은 한 단 경로와 `:`가 든 절대 경로는 명령으로 보고 건너뛴다.
- 열람률은 각 대화 기록(`<프로젝트 폴더>/*.jsonl`, 서브에이전트 기록 제외)을 세션 하나로 센다. Read 도구와, 출력 리다이렉트·tee·sed -i·cp·mv·rm이 없는 Bash 읽기(cat, head, tail, sed -n, grep, rg, less, awk, wc)만 읽기로 본다. `2>/dev/null`과 `2>&1`은 리다이렉트로 보지 않는다. 변수로 쓴 경로(`$M/x.md`)는 세지 못한다. `--since`는 기록 파일의 마지막 수정 시각으로 거른다.

## 어디를 보나

- 메모리 폴더: `--memory-dir` → `autoMemoryDirectory`(공식 settings 우선순위대로 관리 정책 `managed-settings.json` → 프로젝트 `.claude/settings.local.json` → `.claude/settings.json` → 사용자 `${CLAUDE_CONFIG_DIR:-~/.claude}/settings.json`. 세션에만 주는 `--settings` 값과 workspace trust 여부는 알 수 없어 보지 않는다) → `${CLAUDE_CONFIG_DIR:-~/.claude}/projects/<프로젝트 이름>/memory`. 프로젝트 이름은 `CLAUDE_CONFIG_DIR`과 `CLAUDE_CODE_PROJECT_DIR_NAME`이 함께 있으면 그 값, 아니면 레포 루트(worktree여도 본 저장소 루트)를 슬러그로 바꾼 것이다.
- 설정 파일: `--config` → 메모리 폴더 바로 위의 `memory-check.json`(예: `~/.claude/projects/<slug>/memory-check.json`). 메모리 폴더 안에 두면 메모리로 오인되므로 두지 않는다. 없으면 기본값으로 돌고 상시 목록 점검만 INFO로 빠진다.
- 스냅숏: `${MEMORY_GUARD_STATE_DIR:-${XDG_STATE_HOME:-~/.local/state}/memory-guard}/<이름>/`. `<이름>`은 메모리 폴더가 기본 설정 폴더 `~/.claude/projects/<프로젝트 이름>/memory`(링크를 푼 실제 경로로 비교)면 `<프로젝트 이름>`, 그 밖(다른 프로필의 설정 폴더, `autoMemoryDirectory`)이면 메모리 폴더 실제 경로를 슬러그로 바꾼 것이다. 프로필마다 다른 메모리 폴더의 스냅숏이 섞이지 않는다. memory-guard가 같은 규칙으로 쓴다.
- 포인터의 상대 경로는 프로젝트 루트(`CLAUDE_PROJECT_DIR`, 없으면 git 최상위) 기준이다.

## 목차 구조

- **평평한 목차:** `MEMORY.md`가 모든 메모리 파일을 한 줄씩 가리킨다. 설정 없이 돈다.
- **상위 층 + 허브:** `MEMORY.md`(상위 층)에는 상시 기억 줄, 허브 줄, "새 줄" 칸만 두고, 나머지는 허브 파일이 한 줄씩 가리킨다. 표시 글은 설정 `layout`으로 바꾼다.

| 표시 | 기본값 | 설정 키 | 뜻 |
|---|---|---|---|
| 허브 파일 이름 앞부분 | `hub_` | `layout.hubPrefix` | 이것으로 시작하는 `.md`가 허브다. 하나라도 있거나 목차가 가리키면 허브 구조로 본다 |
| 교차 줄 머리 | `Also applies here` | `layout.crossHeading` | 허브 안에서 이 글로 시작하는 줄 아래는 교차 줄(다른 허브나 상시 층에 소속된 기억을 함께 보이는 줄), 위는 소속 줄이다 |
| "새 줄" 칸 머리 | `New, not filed yet` | `layout.unfiledHeading` | 목차에서 이 제목 아래 줄은 아직 허브로 접지 않은 새 줄이다. 칸이 있을 때만 `budget.unfiledLines` 문턱을 본다 |

- 글자를 정해 둔 표시(설정으로 바꾸지 않는다): 허브 줄 끝의 항목 수 `(N)`, 교차 줄의 소속 표시 `(filed in hub <이름>)`과 상시 기억을 가리키는 머리 `always-on:`, 줄 끝 꼬리표 `[ref → 경로]`·`[cleanup candidate]`. 교차 줄은 이 꼬리표를 떼고 소속 줄과 글자를 견준다. `<이름>`은 허브 파일 이름에서 앞부분과 `.md`를 뗀 것이다(`hub_ops.md` → `ops`).
- 목차 한 줄의 꼴은 `- [제목](파일.md) — 설명`이다. 허브 줄도 같다.

## 설정 파일

`${CLAUDE_SKILL_DIR}/memory-check.example.json`을 복사해 쓴다. 모든 칸은 선택이고, 빠진 칸은 기본값이다. 모르는 키는 오류(종료 2)다.

```json
{
  "alwaysOn": ["feedback_no_auto_push.md", "…"],
  "limits": { "bytes": 25000, "lines": 200 },
  "budget": { "indexBytes": 10000, "hubBytes": 8192, "unfiledLines": 15 },
  "staleDays": 30,
  "duplicateMinScore": 0.5,
  "layout": { "hubPrefix": "hub_", "crossHeading": "Also applies here", "unfiledHeading": "New, not filed yet" }
}
```

- `alwaysOn`: 허브로 접지 않는 상시 기억 파일 이름. 예시 파일의 이름은 자리표시다. 프로젝트마다 자기 메모리 파일 이름으로 채운다.
- `limits`: Claude Code가 시작 때 싣는 한도. 공식 문서 값이다. 바뀌면 여기만 고친다.
- `budget.indexBytes`: 메모리 정리 세션을 부를 내부 기준. `hubBytes`: 허브를 나눌 기준. `unfiledLines`: 접기 제안 문턱.
- `layout`: 위 "목차 구조"의 표시 글. 한 줄 글이어야 하고, `hubPrefix`는 영문·숫자·`_`·`-`로 된 파일 이름 앞부분이어야 한다.

## 유지보수 메모

- 시험: 스킬 폴더에서 `node --test test/`. 가짜 메모리 폴더 두 벌(`test/fixtures/v0` 평평한 목차, `test/fixtures/hub` 허브 구조)을 임시 폴더에 복사해 돈다. `MEMORY_CHECK_NOW`로 기준 시각을 고정한다.
- 짝이 되는 보호 훅은 같은 플러그인의 `hooks/memory-guard.mjs`다. 플러그인을 켜면 함께 걸린다. 이 스킬은 그 스냅숏을 읽기만 한다. 스냅숏 폴더 이름 규칙(`lib/locate.mjs` `snapshotKeyOf`)은 훅의 `snapshotKey`와 같아야 하고, 플러그인 `hooks/test/memory-guard.test.mjs`가 둘을 견준다.
