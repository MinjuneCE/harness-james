export const THRESHOLDS = {
  smallOverflowPx: 24,
  smallOverflowRatio: 0.03,
  rowHeightPx: 4,
  rowTopPx: 2,
  rowAlignPx: 4,
  rowFillRatio: 0.85,
  rowFillMinParentPx: 400,
  rowEmptyRatio: 0.6,
  rowEmptyMinPx: 48,
  tableFillRatio: 0.98,
  tableFillPx: 8,
  contrastNormal: 4.5,
  contrastLarge: 3,
};

export const RULES = {
  'page-overflow': { level: 'FAIL', title: '페이지 가로 넘침' },
  'scroll-small': { level: 'FAIL', title: '조금 넘쳐 생긴 가로 스크롤' },
  'scroll': { level: 'WARN', title: '안쪽 가로 스크롤' },
  'cut': { level: 'FAIL', title: '내용이 잘림' },
  'text-clip': { level: 'WARN', title: '글 잘림(말줄임)' },
  'row-height': { level: 'FAIL', title: '같은 줄 상자 높이 다름' },
  'row-align': { level: 'WARN', title: '같은 줄 상자 안 첫 줄 높이 어긋남' },
  'row-fill': { level: 'WARN', title: '같은 줄 상자들이 줄 폭을 안 채움' },
  'row-empty': { level: 'WARN', title: '늘어난 상자 안이 비어 보임' },
  'table-fill': { level: 'FAIL', title: '표가 담은 칸 폭을 안 채움' },
  'graphic-overlap': { level: 'FAIL', title: '그림과 글이 겹침' },
  'text-overlap': { level: 'FAIL', title: '글끼리 겹침' },
  'contrast': { level: 'FAIL', title: '글자 대비 부족' },
};

function luminance(hex) {
  const ch = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrastRatio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const finding = (rule, message, ids, detail = {}) => ({ rule, level: RULES[rule].level, title: RULES[rule].title, message, ids, detail });
const spread = (values) => Math.max(...values) - Math.min(...values);

export function judge(raw, t = THRESHOLDS) {
  const out = [];

  if (raw.docScrollWidth > raw.vw + 1) {
    const culprits = [...new Map((raw.pageOverflow ?? []).map((c) => [c.sel, c])).values()];
    const who = culprits.length ? ` · 넘친 요소: ${culprits.map((c) => `${c.sel}${c.text ? ` '${c.text}'` : ''} (오른쪽 ${c.right}px, ${c.position})`).join('; ')}` : '';
    out.push(finding('page-overflow', `문서 폭 ${raw.docScrollWidth}px > 창 ${raw.vw}px (${raw.docScrollWidth - raw.vw}px 넘침)${who}`, culprits.map((c) => c.id), { culprits }));
  }

  for (const s of raw.scrollers) {
    const over = s.sw - s.cw;
    if (s.textLeaf) {
      out.push(finding('text-clip', `${s.sel} '${s.text}' 이 ${s.overflowX === 'line-clamp' ? '줄 수 제한으로' : `${over}px`} 잘림`, [s.id], s));
    } else if (s.overflowX === 'hidden' || s.overflowX === 'clip') {
      out.push(finding('cut', `${s.sel} 내용 ${s.sw}px가 칸 ${s.cw}px에 잘림(${over}px)`, [s.id], s));
    } else if (over <= Math.max(t.smallOverflowPx, t.smallOverflowRatio * s.cw)) {
      out.push(finding('scroll-small', `${s.sel} 내용 ${s.sw}px > 칸 ${s.cw}px — ${over}px 때문에 가로 스크롤이 생김`, [s.id], s));
    } else {
      out.push(finding('scroll', `${s.sel} 가로 스크롤(내용 ${s.sw}px / 칸 ${s.cw}px). 의도한 스크롤인지 캡처로 판단`, [s.id], s));
    }
  }

  for (const row of raw.peerRows) {
    const items = row.items;
    const sameTop = spread(items.map((i) => i.rect.y)) <= t.rowTopPx;
    const label = items.map((i) => `${i.sel.split(' > ').pop()} ${i.rect.h}px`).join(' / ');
    if (sameTop && spread(items.map((i) => i.rect.h)) > t.rowHeightPx) {
      out.push(finding('row-height', `${row.parent.sel} 안 나란한 상자 높이가 다름: ${label}`, items.map((i) => i.id), row));
    }
    for (const key of ['controlTop', 'headingTop']) {
      const values = items.map((i) => i[key]);
      if (values.every((v) => v !== null) && spread(values) > t.rowAlignPx) {
        const what = key === 'controlTop' ? '첫 조작 요소' : '제목';
        out.push(finding('row-align', `${row.parent.sel} 안 나란한 상자의 ${what} 높이가 다름: ${items.map((i) => `${i.sel.split(' > ').pop()} +${i[key]}px`).join(' / ')}`, items.map((i) => i.id), row));
      }
    }
    for (const item of items) {
      const fill = item.fill;
      if (sameTop && fill && item.controlTop !== null && item.headingTop === null && fill.room - fill.used >= t.rowEmptyMinPx && fill.used < t.rowEmptyRatio * fill.room) {
        out.push(finding('row-empty', `${row.parent.sel} 안 ${item.sel.split(' > ').pop()}: 내용 ${fill.used}px / 칸 ${fill.room}px — 칸 안 ${fill.room - fill.used}px가 빔`, [item.id], { row: row.parent.sel, item, fill }));
      }
    }
    const left = Math.min(...items.map((i) => i.rect.x));
    const right = Math.max(...items.map((i) => i.rect.x + i.rect.w));
    const content = row.parent.content;
    if (content.w >= t.rowFillMinParentPx && right - left < t.rowFillRatio * content.w) {
      out.push(finding('row-fill', `${row.parent.sel} 줄 폭 ${content.w}px 가운데 상자들이 ${right - left}px만 씀(오른쪽 ${content.right - right}px 빔)`, items.map((i) => i.id), row));
    }
  }

  for (const table of raw.tables) {
    const room = table.parent.content.w;
    if (table.w < room - t.tableFillPx && table.w < t.tableFillRatio * room) {
      out.push(finding('table-fill', `${table.sel} 폭 ${table.w}px < 담은 칸 ${room}px(${Math.round((table.w / room) * 100)}%)`, [table.id], table));
    }
  }

  for (const g of raw.graphicOverlaps) {
    out.push(finding('graphic-overlap', `${g.graphic.sel}(그림)이 ${g.text.sel} '${g.text.text}'와 겹침(${g.area}px²)`, [g.graphic.id, g.text.id], g));
  }

  for (const o of raw.textOverlaps) {
    out.push(finding('text-overlap', `'${o.a.text}'(${o.a.sel})와 '${o.b.text}'(${o.b.sel})가 ${o.w}×${o.h}px 겹침`, [o.a.id, o.b.id], o));
  }

  for (const c of raw.contrast) {
    const ratio = contrastRatio(c.fg, c.bg);
    const need = c.large ? t.contrastLarge : t.contrastNormal;
    if (ratio < need) {
      out.push(finding('contrast', `${c.fg} on ${c.bg} = ${ratio.toFixed(2)}:1 < ${need}:1 (${c.size}px${c.large ? ', 큰 글자' : ''}, ${c.count}곳, 예: ${c.sample.sel} '${c.sample.text}')`, [c.sample.id], { ...c, ratio }));
    }
  }

  return out;
}

export function applyAllow(findings, allow, width) {
  return findings.map((f) => {
    const hit = allow.find(
      (a) => a.rule === f.rule && (!a.widths || a.widths.includes(width)) && (!a.match || f.message.includes(a.match)),
    );
    return hit ? { ...f, level: 'ALLOW', allowedBecause: hit.why ?? '' } : f;
  });
}

export function counts(findings) {
  const c = { FAIL: 0, WARN: 0, ALLOW: 0 };
  for (const f of findings) c[f.level] += 1;
  return c;
}
