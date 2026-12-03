export const story = (n, priority, { cite = "", why = true, test = true, scenarios = 1 } = {}) =>
  [
    `### User Story ${n} - 이야기 ${n}${priority ? ` (Priority: ${priority})` : ""}`,
    "",
    `운영자가 무엇을 한다. ${cite}`,
    "",
    why ? "**Why this priority**: 먼저 필요해요." : "",
    "",
    test ? "**Independent Test**: 따로 시험해요." : "",
    "",
    "**Acceptance Scenarios**:",
    "",
    ...Array.from({ length: scenarios }, (_, i) => `${i + 1}. **Given** 조건, **When** 동작, **Then** 결과.`),
    "",
    "---",
    "",
  ].join("\n");

export const spec = ({ stories = story(1, "P1") + story(2, "P2"), frs = ["- **FR-001**: 시스템은 목록을 보여야 해요. (REQ-001, BR-01) [US1]", "- **FR-002**: 시스템은 상세를 보여야 해요. (REQ-002) [US2]"], extra = "" } = {}) =>
  [
    "# Feature Specification: 시험 기능",
    "",
    "**Feature Branch**: `001-sample`",
    "",
    "**반영한 결정**: 없음 ([decisions.md](decisions.md))",
    "",
    "## User Scenarios & Testing *(mandatory)*",
    "",
    stories,
    "### Edge Cases",
    "",
    "- 0건이면 빈 표시를 보여요.",
    "",
    "## Requirements *(mandatory)*",
    "",
    "### Functional Requirements",
    "",
    ...frs,
    "",
    "## Success Criteria *(mandatory)*",
    "",
    "### Measurable Outcomes",
    "",
    "- **SC-001**: 합이 직접 센 값과 같아요.",
    "",
    extra,
  ].join("\n");

export const source = [
  "# 요구사항",
  "",
  "| 번호 | 규칙 |",
  "|---|---|",
  "| BR-01 | 기간 규칙 |",
  "| BR-02 | (삭제) |",
  "",
  "다른 문서의 번호 SRC-04 BR-15는 여기 것이 아니다.",
  "",
  "### REQ-001 목록",
  "",
  "### REQ-002 상세",
  "",
].join("\n");

export const plan = ({ body = "FR-001과 FR-002를 조회 API로 다뤄요.", context = "**Language/Version**: Java 21" } = {}) =>
  ["# Implementation Plan: 시험 기능", "", "**반영한 결정**: 없음 ([decisions.md](decisions.md))", "", "## Summary", "", body, "", "## Technical Context", "", context, "", "## Constitution Check", "", "| 원칙 | 결과 |", "|---|---|", "| I | 통과 |", "", "## Project Structure", "", "```text", "src/list/", "```", ""].join("\n");

export const tasks = (lines) =>
  ["# Tasks: 시험 기능", "", "## Phase 1: Setup", "", "- [ ] T001 프로젝트 설정을 더한다", "", "## Phase 2: User Story 1 - 이야기 1 (Priority: P1)", "", ...lines.us1, "", "## Phase 3: User Story 2 - 이야기 2 (Priority: P2)", "", ...lines.us2, "", "## Phase 4: Polish & Cross-Cutting Concerns", "", ...(lines.polish || []), ""].join("\n");

export const goodTasks = tasks({
  us1: ["- [ ] T002 [P] [US1] 목록 조회를 `src/list/ListQuery.java`에 만든다 (FR-001)"],
  us2: ["- [ ] T003 [US2] 상세 조회를 src/detail/DetailQuery.java에 만든다 (FR-002)"],
  polish: ["- [ ] T004 quickstart.md 순서로 끝에서 끝까지 확인한다"],
});

export const ledger = "# 결정 기록: 시험 기능\n\n## 지금 유효한 결정\n\n| 번호 | 결정 | 반영 |\n|---|---|---|\n\n## 기록\n";
