import { counts } from './rules.mjs';

export function markScript(findings) {
  const marks = [];
  findings.forEach((f, i) => {
    if (f.level === 'ALLOW') return;
    for (const id of f.ids) marks.push({ id, n: i + 1, color: f.level === 'FAIL' ? '#d72c0d' : '#b98900' });
  });
  return `(() => {
    const marks = ${JSON.stringify(marks)};
    for (const m of marks) {
      const el = document.querySelector('[data-lc-id="' + m.id + '"]');
      if (!el) continue;
      const b = el.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'lc-mark';
      box.style.cssText = 'position:absolute;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:2px solid ' + m.color + ';left:' + (b.left + scrollX) + 'px;top:' + (b.top + scrollY) + 'px;width:' + Math.max(b.width, 4) + 'px;height:' + Math.max(b.height, 4) + 'px';
      const tag = document.createElement('span');
      tag.textContent = m.n;
      tag.style.cssText = 'position:absolute;left:-2px;top:-16px;background:' + m.color + ';color:#fff;font:bold 11px/14px system-ui;padding:0 4px;border-radius:3px';
      box.appendChild(tag);
      document.body.appendChild(box);
    }
    return marks.length;
  })()`;
}

export function slug(url) {
  try {
    const u = new URL(url);
    const path = u.protocol === 'file:' ? u.pathname.split('/').pop().replace(/\.html?$/, '') : u.pathname;
    const base = `${path}${u.search}`.replace(/[^a-zA-Z0-9가-힣]+/g, '-').replace(/^-|-$/g, '');
    return (base || 'page').slice(0, 60);
  } catch {
    return 'page';
  }
}

export function renderMarkdown(run) {
  const lines = [];
  const all = run.pages.flatMap((p) => p.findings);
  const total = counts(all);
  lines.push(`# layout-check 결과`, '');
  lines.push(`- 시각: ${run.startedAt}`);
  lines.push(`- 폴더: \`${run.out}\`(캡처 \`*.png\`, 표시한 캡처 \`*-marked.png\`, 원자료 report.json)`);
  lines.push(`- 판정: ${total.FAIL ? 'FAIL' : total.WARN ? 'WARN' : 'PASS'} (FAIL ${total.FAIL} · WARN ${total.WARN}${total.ALLOW ? ` · 허용 ${total.ALLOW}` : ''})`);
  lines.push(`- 기계 검사가 못 보는 것(묶음, 위계, 못 쓰는 칸 표시, 꺾이는 자리)은 캡처를 기준표(references/rubric.md)로 봐요.`, '');
  lines.push('| 페이지 | 폭 | FAIL | WARN | 캡처 |', '|---|---|---|---|---|');
  for (const p of run.pages) {
    const c = counts(p.findings);
    const shots = [p.shot, p.marked].filter(Boolean).map((s) => `\`${s.split('/').pop()}\``).join(' · ');
    lines.push(`| ${p.label} | ${p.widthLabel} | ${c.FAIL} | ${c.WARN} | ${shots || '-'} |`);
  }
  lines.push('');
  for (const p of run.pages) {
    if (!p.findings.length && !p.warnings.length && !p.error) continue;
    lines.push(`## ${p.label} · ${p.widthLabel}`, '');
    if (p.error) lines.push(`- 오류: ${p.error}`);
    for (const w of p.warnings) lines.push(`- 주의: ${w}`);
    p.findings.forEach((f, i) => {
      lines.push(`${i + 1}. **${f.level}** \`${f.rule}\` ${f.title} — ${f.message}${f.level === 'ALLOW' ? ` (허용: ${f.allowedBecause})` : ''}`);
    });
    lines.push('');
  }
  return lines.join('\n');
}
