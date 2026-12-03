const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function maskLines(text) {
  const out = [];
  let fence = null;
  let inComment = false;
  for (const raw of text.split("\n")) {
    if (fence) {
      if (raw.trimStart().startsWith(fence)) fence = null;
      out.push("");
      continue;
    }
    const opened = !inComment && /^\s*(```|~~~)/.exec(raw);
    if (opened) {
      fence = opened[1];
      out.push("");
      continue;
    }
    let rest = raw;
    let kept = "";
    while (rest.length) {
      if (inComment) {
        const end = rest.indexOf("-->");
        if (end < 0) break;
        inComment = false;
        rest = rest.slice(end + 3);
      } else {
        const start = rest.indexOf("<!--");
        if (start < 0) {
          kept += rest;
          break;
        }
        kept += rest.slice(0, start);
        inComment = true;
        rest = rest.slice(start + 4);
      }
    }
    out.push(kept);
  }
  return out;
}

export function headings(lines) {
  const found = [];
  lines.forEach((line, i) => {
    const m = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (m) found.push({ level: m[1].length, text: m[2], line: i + 1 });
  });
  return found;
}

export function sectionEnd(heads, index, lineCount) {
  const self = heads[index];
  const next = heads.slice(index + 1).find((h) => h.level <= self.level);
  return next ? next.line - 1 : lineCount;
}

const key = (prefix, digits) => `${prefix}${Number(digits)}`;

export function extractIds(text, prefixes, { ranges = true } = {}) {
  const found = new Map();
  if (!prefixes.length) return found;
  const alt = prefixes.map(escape).sort((a, b) => b.length - a.length).join("|");
  const add = (prefix, digits) => {
    const k = key(prefix, digits);
    if (!found.has(k)) found.set(k, `${prefix}${digits}`);
  };
  for (const m of text.matchAll(new RegExp(`(?<![A-Za-z0-9])(${alt})(\\d+)`, "g"))) add(m[1], m[2]);
  if (!ranges) return found;
  for (const m of text.matchAll(new RegExp(`(?<![A-Za-z0-9])(${alt})(\\d+)\\s*[~–]\\s*(${alt})?(\\d+)`, "g"))) {
    if (m[3] && m[3] !== m[1]) continue;
    const from = Number(m[2]);
    const to = Number(m[4]);
    if (to <= from || to - from > 500) continue;
    for (let n = from + 1; n <= to; n++) add(m[1], String(n).padStart(m[2].length, "0"));
  }
  return found;
}

export function definedIds(lines, prefixes) {
  const found = new Map();
  for (const prefix of prefixes) {
    const id = `(${escape(prefix)})(\\d+)`;
    const shapes = [new RegExp(`^\\|\\s*\\**${id}\\**\\s*\\|`), new RegExp(`^#{1,6}\\s+\\**${id}(?!\\d)`), new RegExp(`^\\s*[-*]\\s+\\**${id}(?!\\d)`)];
    const own = new Map();
    for (const line of lines) {
      for (const shape of shapes) {
        const m = shape.exec(line);
        if (m && !own.has(key(m[1], m[2]))) own.set(key(m[1], m[2]), `${m[1]}${m[2]}`);
      }
    }
    const use = own.size ? own : extractIds(lines.join("\n"), [prefix], { ranges: false });
    for (const [k, shown] of use) found.set(k, shown);
  }
  return found;
}

export const idKey = (id) => {
  const m = /^(.*?)(\d+)$/.exec(id);
  return m ? key(m[1], m[2]) : id;
};
