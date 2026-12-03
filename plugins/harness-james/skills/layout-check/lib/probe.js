(() => {
  const round = (n) => Math.round(n);
  const rectOf = (b) => ({ x: round(b.left), y: round(b.top), w: round(b.width), h: round(b.height) });
  let nextId = 0;
  const idOf = (el) => {
    if (!el.dataset.lcId) el.dataset.lcId = String(++nextId);
    return el.dataset.lcId;
  };
  const describe = (el) => {
    const parts = [];
    let node = el;
    for (let depth = 0; node && node.nodeType === 1 && node !== document.body && depth < 3; depth += 1) {
      const classes = [...node.classList].filter((c) => !c.startsWith('lc-')).slice(0, 2);
      let part = node.tagName.toLowerCase() + (classes.length ? `.${classes.join('.')}` : '');
      const parent = node.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === node.tagName && c.className === node.className);
        if (same.length > 1) part += `:nth-of-type(${[...parent.children].filter((c) => c.tagName === node.tagName).indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(' > ');
  };
  const textOf = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const visible = (el) => {
    if (!el.isConnected) return false;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const b = el.getBoundingClientRect();
    return b.width >= 2 && b.height >= 2;
  };
  const parseColor = (value) => {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(value || '');
    if (!m) return null;
    let a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
  };
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  const WHITE = { r: 255, g: 255, b: 255, a: 1 };
  const backgroundOf = (el) => {
    const layers = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const cs = getComputedStyle(node);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return { color: null, unknown: 'background-image' };
      const c = parseColor(cs.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let color = WHITE;
    for (let i = layers.length - 1; i >= 0; i -= 1) color = blend(layers[i], color);
    return { color };
  };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => round(v).toString(16).padStart(2, '0')).join('');
  const isBoxy = (el, cs) => {
    const sides = ['Top', 'Right', 'Bottom', 'Left'].filter((s) => {
      const w = parseFloat(cs[`border${s}Width`]);
      const c = parseColor(cs[`border${s}Color`]);
      return w > 0 && cs[`border${s}Style`] !== 'none' && c && c.a > 0;
    }).length;
    if (sides >= 3) return true;
    if (cs.boxShadow && cs.boxShadow !== 'none') return true;
    const bg = parseColor(cs.backgroundColor);
    if (bg && bg.a > 0 && el.parentElement) {
      const under = backgroundOf(el.parentElement).color;
      if (under && hex(bg.a >= 1 ? bg : blend(bg, under)) !== hex(under)) return true;
    }
    return false;
  };
  const CONTROL = 'input:not([type=hidden]), select, textarea, button, [role=button], [role=tab], [role=combobox]';
  const firstOffset = (item, selector) => {
    const top = item.getBoundingClientRect().top;
    const found = [...item.querySelectorAll(selector)].find(visible);
    return found ? round(found.getBoundingClientRect().top - top) : null;
  };
  const contentBox = (el) => {
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const left = b.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
    const right = b.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
    return { left: round(left), right: round(right), w: round(right - left) };
  };

  const contentFill = (item) => {
    const inner = item.getBoundingClientRect();
    const cs = getComputedStyle(item);
    const top = inner.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop);
    const bottom = inner.bottom - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom);
    const kids = [...item.children].filter((c) => visible(c) && !['absolute', 'fixed'].includes(getComputedStyle(c).position));
    if (!kids.length || bottom - top <= 0) return null;
    const used = Math.max(...kids.map((c) => c.getBoundingClientRect().bottom)) - Math.min(...kids.map((c) => c.getBoundingClientRect().top));
    return { used: round(used), room: round(bottom - top) };
  };
  const out = {
    url: location.href,
    vw: innerWidth,
    docScrollWidth: document.documentElement.scrollWidth,
    scrollers: [],
    peerRows: [],
    tables: [],
    graphicOverlaps: [],
    textOverlaps: [],
    contrast: [],
  };
  const all = [...document.querySelectorAll('body *')].filter((el) => !(el instanceof SVGElement && el.ownerSVGElement));

  for (const el of all) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const ox = cs.overflowX;
    if (['auto', 'scroll', 'hidden', 'clip'].includes(ox) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
      const textLeaf = [...el.children].every((c) => getComputedStyle(c).display.startsWith('inline'));
      out.scrollers.push({
        id: idOf(el), sel: describe(el), text: textLeaf ? textOf(el) : '', overflowX: ox, textOverflow: cs.textOverflow,
        textLeaf, sw: el.scrollWidth, cw: el.clientWidth, rect: rectOf(el.getBoundingClientRect()),
      });
    } else if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 1) {
      out.scrollers.push({
        id: idOf(el), sel: describe(el), text: textOf(el), overflowX: 'line-clamp', textOverflow: 'ellipsis', textLeaf: true,
        sw: el.scrollHeight, cw: el.clientHeight, rect: rectOf(el.getBoundingClientRect()),
      });
    }

    const kids = [...el.children].filter((c) => visible(c));
    if (kids.length >= 2) {
      const boxes = kids.filter((c) => {
        const b = c.getBoundingClientRect();
        return b.width >= 120 && b.height >= 48 && getComputedStyle(c).position !== 'absolute' && getComputedStyle(c).position !== 'fixed' && isBoxy(c, getComputedStyle(c));
      });
      const rows = [];
      for (const box of boxes) {
        const top = box.getBoundingClientRect().top;
        const row = rows.find((r) => Math.abs(r.top - top) <= 8);
        if (row) row.items.push(box);
        else rows.push({ top, items: [box] });
      }
      const cb = contentBox(el);
      for (const row of rows.filter((r) => r.items.length >= 2)) {
        out.peerRows.push({
          parent: { id: idOf(el), sel: describe(el), display: cs.display, alignItems: cs.alignItems, content: cb },
          items: row.items.map((item) => ({
            id: idOf(item), sel: describe(item), text: textOf(item).slice(0, 24), rect: rectOf(item.getBoundingClientRect()),
            controlTop: firstOffset(item, CONTROL), headingTop: firstOffset(item, 'h1, h2, h3, h4, h5, h6, legend, [role=heading]'),
            fill: contentFill(item),
          })),
        });
      }
    }

    if (el.tagName === 'TABLE') {
      const parent = el.parentElement;
      out.tables.push({
        id: idOf(el), sel: describe(el), w: round(el.getBoundingClientRect().width),
        parent: { id: idOf(parent), sel: describe(parent), content: contentBox(parent), overflowX: getComputedStyle(parent).overflowX },
      });
    }
  }

  const escapes = (el) => {
    const position = getComputedStyle(el).position;
    if (position === 'fixed') return true;
    let waitingForContainer = position === 'absolute';
    for (let node = el.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      const cs = getComputedStyle(node);
      if (waitingForContainer) {
        if (cs.position !== 'static' || cs.transform !== 'none') waitingForContainer = false;
        else continue;
      }
      if (cs.overflowX !== 'visible' && node.getBoundingClientRect().right <= innerWidth + 1) return false;
      if (cs.position === 'fixed') return true;
    }
    return true;
  };
  if (out.docScrollWidth > out.vw + 1) {
    out.pageOverflow = all
      .filter((el) => el.getBoundingClientRect().right > innerWidth + 1 && (el.getBoundingClientRect().width > 0 || el.getBoundingClientRect().height > 0))
      .filter(escapes)
      .filter((el, _, list) => !list.some((other) => other !== el && other.contains(el)))
      .slice(0, 10)
      .map((el) => ({ id: idOf(el), sel: describe(el), text: textOf(el).slice(0, 24), right: round(el.getBoundingClientRect().right), position: getComputedStyle(el).position }));
  }

  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.textContent.trim() && n.parentElement && !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(n.parentElement.tagName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!visible(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width < 2 || r.height < 2) continue;
      texts.push({ node: n, el: parent, inSvg: !!parent.closest('svg'), r });
    }
  }
  const overlap = (a, b) => ({
    w: Math.min(a.right, b.right) - Math.max(a.left, b.left),
    h: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
  });
  const clipToAncestors = (t) => {
    let left = t.r.left;
    let right = t.r.right;
    let top = t.r.top;
    let bottom = t.r.bottom;
    for (let node = t.el; node && node !== document.body; node = node.parentElement) {
      const cs = getComputedStyle(node);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const b = node.getBoundingClientRect();
        left = Math.max(left, b.left);
        right = Math.min(right, b.right);
        top = Math.max(top, b.top);
        bottom = Math.min(bottom, b.bottom);
      }
    }
    if (right - left < 2 || bottom - top < 2) return null;
    return { ...t, r: { left, right, top, bottom, width: right - left, height: bottom - top } };
  };
  const shown = texts.map(clipToAncestors).filter(Boolean);

  const sorted = [...shown].sort((a, b) => a.r.top - b.r.top);
  const seenPairs = new Set();
  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length && sorted[j].r.top < a.r.bottom; j += 1) {
      const b = sorted[j];
      if (a.el === b.el || a.node === b.node) continue;
      const o = overlap(a.r, b.r);
      if (o.w > 2 && o.h > 0.35 * Math.min(a.r.height, b.r.height)) {
        const key = [idOf(a.el), idOf(b.el)].sort().join('|');
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        out.textOverlaps.push({
          a: { id: idOf(a.el), sel: describe(a.el), text: a.node.textContent.trim().slice(0, 24) },
          b: { id: idOf(b.el), sel: describe(b.el), text: b.node.textContent.trim().slice(0, 24) },
          w: round(o.w), h: round(o.h),
        });
      }
    }
  }

  const graphics = all.filter((el) => (el.tagName === 'svg' || el.tagName === 'CANVAS' || el.tagName === 'IMG') && visible(el)).filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width >= 24 && b.height >= 12;
  });
  for (const g of graphics) {
    const gr = g.getBoundingClientRect();
    const hits = new Map();
    for (const t of shown) {
      if (g.contains(t.el)) continue;
      const o = overlap(gr, t.r);
      if (o.w > 2 && o.h > 2 && o.w * o.h >= 0.1 * t.r.width * t.r.height) {
        const prev = hits.get(t.el);
        if (!prev || prev.area < o.w * o.h) hits.set(t.el, { area: o.w * o.h, text: t.node.textContent.trim().slice(0, 24) });
      }
    }
    for (const [el, hit] of hits) {
      out.graphicOverlaps.push({
        graphic: { id: idOf(g), sel: describe(g), rect: rectOf(gr) },
        text: { id: idOf(el), sel: describe(el), text: hit.text },
        area: round(hit.area),
      });
    }
  }

  const combos = new Map();
  for (const t of shown) {
    if (t.inSvg) continue;
    const el = t.el;
    if (el.closest('[disabled], [aria-disabled=true]')) continue;
    const cs = getComputedStyle(el);
    const fg = parseColor(cs.color);
    if (!fg) continue;
    const bg = backgroundOf(el);
    if (!bg.color) continue;
    const opacity = (() => {
      let o = 1;
      for (let node = el; node && node.nodeType === 1; node = node.parentElement) o *= Number(getComputedStyle(node).opacity);
      return o;
    })();
    const ink = blend({ ...fg, a: fg.a * opacity }, bg.color);
    const size = parseFloat(cs.fontSize);
    const weight = Number(cs.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const key = `${hex(ink)}|${hex(bg.color)}|${large}`;
    const entry = combos.get(key);
    if (entry) {
      entry.count += 1;
      continue;
    }
    combos.set(key, { fg: hex(ink), bg: hex(bg.color), large, size: round(size), weight, count: 1, sample: { id: idOf(el), sel: describe(el), text: t.node.textContent.trim().slice(0, 24) } });
  }
  out.contrast = [...combos.values()];
  return out;
})()
