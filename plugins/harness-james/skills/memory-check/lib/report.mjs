import { VERDICTS } from "./finding.mjs";

const REASON = { placeholder: "자리 표시", "other-repo": "다른 레포 기준", server: "서버·컨테이너 경로", "said-removed": "본문이 지웠다·옮겼다고 적음" };
const line = (s) => String(s).replace(/\n/g, " ");

function itemText(item) {
  if (typeof item === "string") return line(item);
  if (item.a && item.b) return `${item.a} ↔ ${item.b} (${item.score})`;
  if (item.spellings) return `${item.file} (name \`${item.name ?? "-"}\`): ${item.spellings.map((s) => `\`[[${s.text}]]\`×${s.count}`).join(", ")}`;
  if (item.days !== undefined) return `${item.file} — ${item.modified.slice(0, 10)} (${item.days}일)`;
  if (item.path !== undefined) return `${item.file}: \`${item.path}\`${item.reason ? ` (${REASON[item.reason] ?? item.reason})` : ""}`;
  return line(JSON.stringify(item));
}

function usageTable(data) {
  const out = [];
  out.push(`- 세션당 연 본문 수: 중앙값 ${data.readsPerSession.median}, p90 ${data.readsPerSession.p90}`);
  if (data.files.length) {
    out.push("", "| 파일 | 열람 | 세션 | 읽기만 한 세션 |", "|---|---|---|---|");
    for (const r of data.files) out.push(`| ${r.file}${r.exists ? "" : " (지금 없음)"} | ${r.reads} | ${r.sessions} | ${r.readOnlySessions} |`);
  }
  if (data.hubs.length) {
    out.push("", "허브 파일 열람:", "", "| 허브 | 열람 | 세션 |", "|---|---|---|");
    for (const h of data.hubs) out.push(`| ${h.file} | ${h.reads} | ${h.sessions} |`);
    out.push("", `- 허브에 접힌 기억 ${data.folded.members}개 중 열린 것 ${data.folded.files.length}개, 열람 ${data.folded.reads}번`);
  }
  if (data.neverRead.length) out.push("", `- 한 번도 안 열린 파일 ${data.neverRead.length}개: ${data.neverRead.join(", ")}`);
  return out;
}

export function renderMarkdown(report) {
  const c = report.counts;
  const out = [
    "# 메모리 점검 보고서",
    "",
    `- 판정: FAIL ${c.FAIL} · WARN ${c.WARN} · INFO ${c.INFO} · PASS ${c.PASS} (구조: ${report.layout === "hubs" ? "상위 층 + 허브" : "평평한 목차"})`,
    `- 메모리 폴더: \`${report.memoryDir}\` (읽기만 함)`,
    `- 설정: \`${report.configPath}\`${report.configFound ? "" : " (없음, 기본값 사용)"}`,
    `- 기준 시각: ${report.generatedAt}`,
    "",
  ];
  report.checks.forEach((chk, i) => {
    out.push(`## ${i + 1}. ${chk.title} — ${chk.verdict}`, "");
    for (const f of chk.findings) {
      out.push(`- **${f.verdict}** ${line(f.message)}`);
      if (f.items?.length) for (const it of f.items) out.push(`  - ${itemText(it)}`);
      if (f.kind === "cross-mismatch") out.push(`  - 교차: ${f.data.cross}`, `  - 소속: ${f.data.filed}`);
      if (chk.id === "usage" && f.data?.sessions) out.push("", ...usageTable(f.data), "");
    }
    out.push("");
  });
  out.push(`판정 기준: FAIL은 고쳐야 할 것, WARN은 볼 것, INFO는 참고 목록입니다. 이 보고서는 아무것도 고치지 않습니다.`);
  return out.join("\n") + "\n";
}

export function countVerdicts(checks) {
  const counts = Object.fromEntries(VERDICTS.map((v) => [v, 0]));
  for (const c of checks) for (const f of c.findings) counts[f.verdict]++;
  return counts;
}
