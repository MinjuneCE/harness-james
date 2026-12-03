export const VERDICTS = ["FAIL", "WARN", "INFO", "PASS"];

export const finding = (verdict, kind, message, extra = {}) => ({ verdict, kind, message, ...extra });
export const ok = (message, extra = {}) => finding("PASS", "ok", message, extra);

export function worst(findings) {
  for (const v of VERDICTS) if (findings.some((f) => f.verdict === v)) return v;
  return "PASS";
}
