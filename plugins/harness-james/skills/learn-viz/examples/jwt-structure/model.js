const MODEL = {
  get TOKEN() { const enc = (o) => MODEL.b64urlEncode(MODEL.utf8(JSON.stringify(o))); const hp = `${enc(MODEL.HEADER)}.${enc(MODEL.PAYLOAD)}`; return `${hp}.${MODEL.hs256(hp)}`; },
  SIG_TAMPERED: 'MZKNZ4TDh3SZ1gt7tTHnUnKlRD9D1708f2jLL4z3Liw',
  DEMO_KEY: 'learn-viz-demo-secret-32-bytes!!',
  HEADER: { alg: 'HS256', typ: 'JWT', kid: 'demo-key-1' },
  PAYLOAD: { iss: 'login.example', sub: 'user-1001', aud: 'orders-api', exp: 1796086800, iat: 1796083200, nbf: 1796083200, role: 'support' },
  TAMPER: { role: 'admin' },
  ALLOWED: ['HS256'],
  KST: 9 * 3600,

  utf8(s) { return Array.from(new TextEncoder().encode(s)); },
  b64urlEncode(bytes) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      out += A[(n >> 18) & 63] + A[(n >> 12) & 63];
      if (i + 1 < bytes.length) out += A[(n >> 6) & 63];
      if (i + 2 < bytes.length) out += A[n & 63];
    }
    return out;
  },
  b64urlDecode(s) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const out = [];
    let buf = 0;
    let bits = 0;
    for (const ch of s) {
      const v = A.indexOf(ch);
      if (v < 0) throw new Error(`base64url이 아닌 글자: ${ch}`);
      buf = (buf << 6) | v;
      bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return out;
  },
  text(bytes) { return new TextDecoder().decode(new Uint8Array(bytes)); },
  json(part) { return JSON.parse(MODEL.text(MODEL.b64urlDecode(part))); },

  sha256(msg) {
    const K = [];
    const H = [];
    const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
    for (let p = 2, found = 0; found < 64; p += 1) {
      let prime = true;
      for (let d = 2; d * d <= p; d += 1) if (p % d === 0) { prime = false; break; }
      if (!prime) continue;
      if (found < 8) H.push(frac(Math.sqrt(p)));
      K.push(frac(Math.cbrt(p)));
      found += 1;
    }
    const bytes = msg.slice();
    const bitLen = msg.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i -= 1) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 255);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    const w = new Array(64);
    for (let off = 0; off < bytes.length; off += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = ((bytes[off + 4 * i] << 24) | (bytes[off + 4 * i + 1] << 16) | (bytes[off + 4 * i + 2] << 8) | bytes[off + 4 * i + 3]) >>> 0;
      for (let i = 16; i < 64; i += 1) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i += 1) {
        const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
    }
    const out = [];
    for (const v of H) out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
    return out;
  },
  hmac(key, msg) {
    let k = key.length > 64 ? MODEL.sha256(key) : key.slice();
    while (k.length < 64) k.push(0);
    const inner = MODEL.sha256(k.map((x) => x ^ 0x36).concat(msg));
    return MODEL.sha256(k.map((x) => x ^ 0x5c).concat(inner));
  },
  hs256(input) { return MODEL.b64urlEncode(MODEL.hmac(MODEL.utf8(MODEL.DEMO_KEY), MODEL.utf8(input))); },

  parts(token) { return (token || MODEL.TOKEN).split('.'); },
  tamperedPayload() { return MODEL.b64urlEncode(MODEL.utf8(JSON.stringify({ ...MODEL.PAYLOAD, ...MODEL.TAMPER }))); },
  tamperedToken() { const [h, , s] = MODEL.parts(); return `${h}.${MODEL.tamperedPayload()}.${s}`; },
  noneToken() {
    const h = MODEL.b64urlEncode(MODEL.utf8(JSON.stringify({ alg: 'none', typ: 'JWT' })));
    return `${h}.${MODEL.parts()[1]}.`;
  },
  verify(token, now) {
    const p = MODEL.parts(token);
    if (p.length !== 3) return { ok: false, why: '세 부분이 아니에요' };
    let header;
    let payload;
    try { header = MODEL.json(p[0]); payload = MODEL.json(p[1]); } catch (e) { return { ok: false, why: '읽을 수 없어요' }; }
    if (!MODEL.ALLOWED.includes(header.alg)) return { ok: false, why: `허용하지 않은 alg ${header.alg}` };
    if (MODEL.hs256(`${p[0]}.${p[1]}`) !== p[2]) return { ok: false, why: '서명이 안 맞아요' };
    if (now != null && now < payload.nbf) return { ok: false, why: 'nbf 전이에요' };
    if (now != null && now >= payload.exp) return { ok: false, why: 'exp가 지났어요' };
    return { ok: true, why: '받아요' };
  },
  clock(t) {
    const d = new Date((t + MODEL.KST) * 1000);
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  },

  vars(s) {
    const sig = MODEL.parts()[2];
    const re = MODEL.hs256(`${MODEL.parts()[0]}.${s.tamper ? MODEL.tamperedPayload() : MODEL.parts()[1]}`);
    return {
      sigShort: `${sig.slice(0, 10)}…`,
      recalcShort: `${re.slice(0, 10)}…`,
      nowClock: MODEL.clock(s.now),
    };
  },

  readout(s) {
    const P = MODEL.PAYLOAD;
    const a = P.nbf <= s.now;
    const b = s.now < P.exp;
    return {
      rows: [
        { piece: 'nbf', code: `nbf ${P.nbf} ≤ 지금 ${s.now}`, value: a ? '맞아요' : '아니에요' },
        { piece: 'exp', code: `지금 ${s.now} < exp ${P.exp}`, value: b ? '맞아요' : '아니에요' },
      ],
      total: { text: `받는 쪽 시계 ${MODEL.clock(s.now)}(한국 시각)일 때`, value: a && b ? '받아요' : '거절해요' },
    };
  },

  chart(g, s) {
    const { W, H, el } = g;
    const P = MODEL.PAYLOAD;
    const t0 = P.iat - 3600;
    const t1 = P.exp + 3600;
    const m = { l: 16, r: 16, t: 30, b: 34 };
    const x = g.linear(t0, t1, m.l, W - m.r);
    const yb = H - m.b;
    const ok = P.nbf <= s.now && s.now < P.exp;
    let o = '';
    o += el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: yb, y2: yb });
    for (let t = t0; t <= t1; t += 1800) {
      o += el('line', { class: 'grid', x1: x(t), x2: x(t), y1: yb, y2: yb + 4 });
      if ((t - t0) % 3600 === 0) o += el('text', { x: x(t), y: yb + 17, 'text-anchor': 'middle' }, MODEL.clock(t));
    }
    o += el('text', { x: W - m.r, y: H - 2, 'text-anchor': 'end' }, '한국 시각');
    o += el('g', { 'data-focus': 'nbf exp' }, el('rect', { x: x(P.nbf), y: m.t, width: x(P.exp) - x(P.nbf), height: yb - m.t, fill: 'var(--s2)', opacity: 0.16 })
      + el('text', { x: (x(P.nbf) + x(P.exp)) / 2, y: m.t + 16, 'text-anchor': 'middle' }, '쓸 수 있는 때'));
    o += el('g', { 'data-focus': 'nbf' }, el('line', { x1: x(P.nbf), x2: x(P.nbf), y1: m.t - 6, y2: yb, stroke: 'var(--s1)', 'stroke-width': 2 })
      + el('text', { x: x(P.nbf) - 4, y: m.t - 10, 'text-anchor': 'end' }, 'nbf'));
    o += el('g', { 'data-focus': 'iat' }, el('circle', { cx: x(P.iat), cy: m.t + 34, r: 5, fill: 'var(--s1)', stroke: 'var(--surface)', 'stroke-width': 2 })
      + el('text', { x: x(P.iat) - 8, y: m.t + 38, 'text-anchor': 'end' }, 'iat'));
    o += el('g', { 'data-focus': 'exp' }, el('line', { x1: x(P.exp), x2: x(P.exp), y1: m.t - 6, y2: yb, stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-dasharray': '5 3' })
      + el('text', { x: x(P.exp) + 4, y: m.t - 10 }, 'exp'));
    o += el('g', { 'data-focus-label': 'nbf iat', class: 'lbl' }, el('text', { x: x(P.nbf) + 6, y: yb - 8 }, MODEL.clock(P.nbf)));
    o += el('g', { 'data-focus-label': 'exp', class: 'lbl' }, el('text', { x: x(P.exp) - 6, y: yb - 8, 'text-anchor': 'end' }, MODEL.clock(P.exp)));
    const nx = x(s.now);
    const ny = (m.t + yb) / 2 + 14;
    const markShape = ok
      ? el('circle', { cx: nx, cy: ny, r: 6, fill: 'var(--ok)' })
      : el('path', { d: `M${nx - 5},${ny - 5}L${nx + 5},${ny + 5}M${nx + 5},${ny - 5}L${nx - 5},${ny + 5}`, stroke: 'var(--fail)', 'stroke-width': 2.5, 'stroke-linecap': 'round' });
    const anchor = nx > W - 90 ? 'end' : 'start';
    const tx = anchor === 'end' ? nx - 10 : nx + 10;
    o += el('g', {}, el('line', { x1: nx, x2: nx, y1: m.t + 4, y2: yb, stroke: 'var(--text)', 'stroke-width': 1.5 }) + markShape
      + el('text', { class: 'lbl', x: tx, y: ny + 4, 'text-anchor': anchor }, `지금 ${MODEL.clock(s.now)} · ${ok ? '받아요' : '거절해요'}`));
    const zones = [[t0, P.nbf, 1796081400], [P.nbf, P.exp, 1796083800], [P.exp, t1, 1796088600]];
    for (const [a, b, v] of zones) o += el('rect', { x: x(a), y: m.t, width: x(b) - x(a), height: yb - m.t, fill: 'transparent', 'data-set': `now=${v}`, 'data-tip': `지금을 ${MODEL.clock(v)}로\n누르면 시계가 바뀌어요` });
    return {
      svg: o,
      legend: [
        { label: '쓸 수 있는 때(nbf ≤ 지금 < exp)', kind: 'band', color: 'var(--s2)' },
        { label: 'nbf', kind: 'line', color: 'var(--s1)' },
        { label: 'exp', kind: 'dash', color: 'var(--s1)' },
        { label: 'iat', kind: 'dot', color: 'var(--s1)' },
      ],
    };
  },

  checks() {
    const [h, p, sig] = MODEL.parts();
    const rows = [
      { name: '토큰은 점 두 개로 나눈 세 부분', want: 3, got: MODEL.parts().length },
      { name: '헤더를 되돌려 읽은 값', want: MODEL.HEADER, got: MODEL.json(h) },
      { name: '페이로드를 되돌려 읽은 값', want: MODEL.PAYLOAD, got: MODEL.json(p) },
      { name: '헤더 JSON을 다시 base64url로 적은 값', want: h, got: MODEL.b64urlEncode(MODEL.utf8(JSON.stringify(MODEL.HEADER))) },
      { name: 'SHA-256("abc") 알려진 값', want: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', got: MODEL.sha256(MODEL.utf8('abc')).map((b) => b.toString(16).padStart(2, '0')).join('') },
      { name: '페이지에서 다시 계산한 HS256 서명', want: sig, got: MODEL.hs256(`${h}.${p}`) },
      { name: '서명은 32바이트, 43글자', want: [32, 43], got: [MODEL.b64urlDecode(sig).length, sig.length] },
      { name: 'base64url에는 = + / 가 없음', want: false, got: /[=+/]/.test(MODEL.TOKEN) },
      { name: 'role을 바꾼 페이로드의 서명', want: MODEL.SIG_TAMPERED, got: MODEL.hs256(`${h}.${MODEL.tamperedPayload()}`) },
      { name: '원래 토큰은 09:10에 받음', want: true, got: MODEL.verify(MODEL.TOKEN, 1796083800).ok },
      { name: 'role을 바꾼 토큰은 거절', want: '서명이 안 맞아요', got: MODEL.verify(MODEL.tamperedToken(), 1796083800).why },
      { name: 'alg none 토큰은 거절', want: '허용하지 않은 alg none', got: MODEL.verify(MODEL.noneToken(), 1796083800).why },
      { name: '10:30이면 exp가 지나 거절', want: 'exp가 지났어요', got: MODEL.verify(MODEL.TOKEN, 1796088600).why },
      { name: 'iat는 2026-12-01 09:00 한국 시각', want: '2026-12-01T00:00:00.000Z', got: new Date(MODEL.PAYLOAD.iat * 1000).toISOString() },
      { name: 'exp - iat = 1시간', want: 3600, got: MODEL.PAYLOAD.exp - MODEL.PAYLOAD.iat },
    ];
    if (typeof DATA !== 'undefined' && DATA && DATA.stage && DATA.stage.assembled) {
      rows.push({ name: '조립한 모습의 글 = 토큰', want: MODEL.TOKEN, got: DATA.stage.assembled.parts.map((x) => x.text).join('') });
    }
    return rows;
  },
};
