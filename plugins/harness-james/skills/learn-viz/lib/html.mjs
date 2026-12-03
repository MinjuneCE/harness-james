export function jsonForScript(value, space = 0) {
  return JSON.stringify(value, null, space)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .split(String.fromCharCode(0x2028)).join('\\u2028')
    .split(String.fromCharCode(0x2029)).join('\\u2029');
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const RAW_BLOCK = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

export function blankRawBlocks(html) {
  return html.replace(RAW_BLOCK, (m) => {
    const open = m.indexOf('>') + 1;
    const close = m.lastIndexOf('<');
    return m.slice(0, open) + 'x'.repeat(close - open) + m.slice(close);
  });
}

export function scriptBlocks(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) out.push({ attrs: m[1], body: m[2], index: m.index });
  return out;
}

export function styleBlocks(html) {
  return [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1]);
}

export function jsonScript(html, id) {
  const re = new RegExp(`<script\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</script\\s*>`, 'i');
  const m = re.exec(html);
  if (!m) return { found: false };
  try {
    return { found: true, value: JSON.parse(m[1]) };
  } catch (e) {
    return { found: true, error: e.message };
  }
}

export function stripForPublish(html) {
  const masked = blankRawBlocks(html);
  const cuts = [];
  const cutFirst = (re) => {
    const m = re.exec(masked);
    if (m) cuts.push([m.index, m.index + m[0].length]);
  };
  const cutLast = (re) => {
    let last = null;
    for (const m of masked.matchAll(re)) last = m;
    if (last) cuts.push([last.index, last.index + last[0].length]);
  };
  cutFirst(/<!doctype[^>]*>\s*/i);
  cutFirst(/<html\b[^>]*>\s*/i);
  cutLast(/\s*<\/html\s*>/gi);
  cutFirst(/<head\b[^>]*>\s*/i);
  cutFirst(/\s*<\/head\s*>/i);
  cutFirst(/<body\b[^>]*>\s*/i);
  cutLast(/\s*<\/body\s*>/gi);
  const headEnd = masked.search(/<\/head\s*>/i);
  const limit = headEnd < 0 ? masked.length : headEnd;
  for (const m of masked.matchAll(/<meta\b[^>]*>\s*/gi)) {
    if (m.index > limit) break;
    if (/\bcharset\s*=|\bname\s*=\s*["']?viewport\b/i.test(m[0])) cuts.push([m.index, m.index + m[0].length]);
  }
  cuts.sort((a, b) => b[0] - a[0]);
  let out = html;
  for (const [a, b] of cuts) out = out.slice(0, a) + out.slice(b);
  const title = /<title\b[^>]*>[\s\S]*?<\/title\s*>\s*/i.exec(blankRawBlocks(out));
  if (title) {
    const t = out.slice(title.index, title.index + title[0].length);
    out = `${t.trim()}\n${(out.slice(0, title.index) + out.slice(title.index + title[0].length)).trimStart()}`;
  }
  return `${out.trim()}\n`;
}
