import { loadMemory } from "./memory.mjs";
import { pairingCheck, alwaysOnCheck, snapshotCheck } from "./structure.mjs";
import { budgetCheck } from "./budget.mjs";
import { formatCheck, duplicatesCheck, staleCheck } from "./format.mjs";
import { linksCheck } from "./links.mjs";
import { pointersCheck } from "./pointers.mjs";
import { usageCheck } from "./usage.mjs";
import { snapshotDirOf, transcriptsDirOf } from "./locate.mjs";
import { worst } from "./finding.mjs";
import { countVerdicts } from "./report.mjs";

export function runChecks({ memoryDir, config, configPath, configFound, root, cwd, env, now, usage, since }) {
  const mem = loadMemory(memoryDir, config.layout);
  const steps = [
    ["pairing", "짝 맞추기", () => pairingCheck(mem)],
    ["budget", "예산", () => budgetCheck(mem, config)],
    ["format", "형식", () => formatCheck(mem)],
    ["links", "링크 표기", () => linksCheck(mem)],
    ["pointers", "포인터", () => pointersCheck(mem, { root, env })],
    ["always-on", "상시 목록", () => alwaysOnCheck(mem, config, configFound)],
    ["duplicates", "중복 의심", () => duplicatesCheck(mem, config)],
    ["stale", "오래된 것", () => staleCheck(mem, config, now)],
    ...(usage ? [["usage", "열람률", () => usageCheck(mem, { transcriptsDir: transcriptsDirOf(memoryDir, cwd, env), since, memoryDir })]] : []),
    ["snapshot", "스냅숏 대조", () => snapshotCheck(mem, snapshotDirOf(memoryDir, env))],
  ];
  const checks = steps.map(([id, title, fn]) => {
    const findings = fn();
    return { id, title, verdict: worst(findings), findings };
  });
  return {
    memoryDir, configPath, configFound, projectRoot: root, layout: mem.layout, generatedAt: now.toISOString(),
    counts: countVerdicts(checks), checks,
  };
}
