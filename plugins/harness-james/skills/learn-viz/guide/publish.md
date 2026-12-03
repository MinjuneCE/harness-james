# 게시와 기록

## 올릴지 정하기

| 경우 | 하는 일 |
|---|---|
| `--local` | 올리지 않는다. 로컬 경로만 돌려준다. |
| 사내 기밀이 든 개념으로 보임 | 올리지 않는다. 로컬 경로와 "게시 확인 필요"를 돌려준다. 사용자가 허락하면 `--publish <slug>`로 다시 부른다. |
| 그 밖 | claude.ai 비공개 페이지로 올린다. |

사내 기밀로 보는 것: `--from`으로 받은 사내 문서의 고객 이름, 주문·계정 값, 내부 주소, 키, 사내 시스템 이름이 페이지 글에 들어간 경우다. 일반 기술 개념(예: JWT, OAuth)은 여기에 들지 않는다.

## 올리기

- 본 페이지는 게시용 사본(`viz-build --publish-dir`로 만든 것)이다. 게시할 때 문서 틀이 씌워지므로 사본에는 틀 태그가 없다.
- 게시용 사본은 개념 폴더에 두지 않는다. 부른 세션의 scratchpad 안에 둔다.
- Artifact 도구로 올린다.
  - 새 페이지: `action: "quickstart"`(intent `other`) 뒤에 `file_path`=게시용 사본, `icon`(예: `chart`), `description` 한 문장으로 올린다.
  - 같은 개념을 다시 올릴 때: `visual.json`의 `url`을 `url`로 주고, 먼저 `action: "read"`로 읽는다. 같은 주소를 지킨다.
- 게시 승인 창은 사용자가 답한다.
- Artifact 도구가 없는 컨텍스트면 올리지 않는다. 게시용 사본 경로를 돌려주고, 부른 쪽이 올린다.

## 기록

올린 뒤 아래를 한 번 부른다.

```
node bin/viz-record.mjs <개념 폴더> --url <게시 URL>
```

- `visual.json`의 `url`, `published`를 채운다.
- `~/learn/index.json`에서 그 개념 줄의 `visual` 칸(`url`, `format`, `published`)과 `updated`만 바꾼다. 다른 칸(`quiz` 등)은 그대로 둔다. 줄이 없으면 덧붙이고 `created`를 정한다.
- 시각은 KST 오프셋이 붙은 ISO 8601이다.

## `visual.json` (learn-visual/1)

```json
{
  "schema": "learn-visual/1",
  "slug": "oauth-authorization-code",
  "title": "OAuth 인가 코드 흐름",
  "format": "replay",
  "reason": "과정을 다루는 개념이라 단계 재생형으로 보여 줘요.",
  "url": "https://claude.ai/artifact/…",
  "published": "2026-12-01T17:10:00+09:00",
  "scenes": [
    { "id": "scene-1", "title": "로그인 버튼을 누른다", "covers": ["인가 요청"] },
    { "id": "scene-7", "title": "코드를 두 번 쓰면", "covers": ["코드 재사용"], "branch": "replay-attack" }
  ]
}
```

- `scenes[].id`는 페이지의 `id="scene-N"`과 같다. 장면 링크는 `<url>#<id>`다.
- `covers`는 그 장면이 설명하는 점이다. learn-ste 퀴즈가 다시 설명할 장면을 고를 때 쓴다.
- `branch`는 갈림길 안에만 있는 장면에만 붙는다.
- 게시 전에는 `url`, `published`가 `null`이다.

## 돌려줄 것

부른 세션에는 이것만 돌려준다.
- 게시 URL(또는 로컬 경로와 올리지 않은 까닭)
- 고른 형식과 이유 한 줄
- 장면 목록(`#scene-N` 제목)
- 검사 결과 한 줄(viz-check, viz-run)
