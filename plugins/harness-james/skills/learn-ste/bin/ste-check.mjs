#!/usr/bin/env node
// ste-check: 한국어 STE 규칙표(rules/ko-ste.md) K1~K9를 기계로 본다. Node 18 이상, 의존성 없음.
// 사람용 규칙 설명은 rules/ko-ste.md, 예문 모음은 rules/examples.json에 있다.

// ---- ste-core 시작 ----
// 이 구간은 다른 모듈을 불러오지 않고 Node 전용 API도 쓰지 않는다. 브라우저 페이지에 그대로 넣어 checkText를 부를 수 있다.

const STE_VERSION = '0.1.0';

const STE_RULES = {
  limits: {
    explain: { pass: 17, warn: 20 },
    proc: { pass: 13, warn: 16 },
    gloss: 8,
    paragraph: 6,
    connectives: 2,
    nounRun: 4,
    condLead: 7,
  },
  words: [
    { re: '^및$', level: 'FAIL', from: '및', use: '와/과, 그리고' },
    { re: '수행(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'FAIL', from: '수행하다', use: '하다' },
    { re: '활용(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'FAIL', from: '활용하다', use: '쓰다' },
    { re: '해당', level: 'FAIL', from: '해당', use: '그, 맞는, 드는' },
    { re: '실시(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'FAIL', from: '실시하다', use: '하다' },
    { re: '^상기(의)?$', level: 'FAIL', from: '상기', use: '위' },
    { re: '^금번', level: 'FAIL', from: '금번', use: '이번' },
    { re: '^익일', level: 'FAIL', from: '익일', use: '다음 날' },
    { re: '^차후', level: 'FAIL', from: '차후', use: '나중' },
    { re: '동일(하|한|할|했|해|함|합|히)', level: 'FAIL', from: '동일하다', use: '같다' },
    { re: '상이(하|한|할|했|해|함|합)', level: 'FAIL', from: '상이하다', use: '다르다' },
    { re: '기재(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'FAIL', from: '기재하다', use: '적다' },
    { re: '존재(하|한|할|했|해|함|합)', level: 'FAIL', from: '존재하다', use: '있다' },
    { re: '소요(되|된|될|됨|돼|됐|됩)', level: 'FAIL', from: '소요되다', use: '걸리다' },
    { re: '^의(하여|해|한|해서|하면)$', level: 'FAIL', from: '~에 의해', use: '하는 쪽을 주어로 쓴다' },
    { re: '^통하여$', level: 'FAIL', from: '통하여', use: '통해, (으)로' },
    { re: '^위하여$', level: 'WARN', from: '위하여', use: '위해' },
    { re: '사용(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '사용하다', use: '쓰다' },
    { re: '이용(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '이용하다', use: '쓰다' },
    { re: '진행(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '진행하다', use: '하다' },
    { re: '발생(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '발생하다', use: '생기다, 나다' },
    { re: '제공(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '제공하다', use: '주다' },
    { re: '구성(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '구성하다', use: '이루다, 짜다' },
    { re: '포함(하|한|할|했|해|함|합|되|된|될|됨|돼)', level: 'WARN', from: '포함하다', use: '넣다, 들어 있다' },
    { re: '불가능', level: 'WARN', from: '불가능하다', use: '할 수 없다' },
    { re: '가능(하|한|할|했|해|함|합)', level: 'WARN', from: '가능하다', use: '할 수 있다' },
    { re: '^경우', level: 'WARN', from: '경우', use: '~면, ~때' },
    { re: '^등(을|이|의|은|도|과|에|으로|만)?$', level: 'WARN', from: '등', use: '목록을 다 적거나 "같은 것"' },
    { re: '^즉$', level: 'WARN', from: '즉', use: '곧' },
    { re: '^단$', level: 'WARN', from: '단', use: '다만' },
    { re: '^기존', level: 'WARN', from: '기존', use: '원래, 지금까지' },
    { re: '^시(에|에는|에도)?$', level: 'WARN', from: '~ 시', use: '~할 때, ~면' },
  ],
  synonyms: [
    ['요청', '리퀘스트'],
    ['응답', '리스폰스'],
    ['오류', '에러'],
    ['지연', '딜레이'],
    ['시간 초과', '타임아웃'],
    ['재시도', '리트라이'],
    ['설정', '세팅'],
    ['사용자', '유저'],
  ],
  passive: {
    doeBlockEnd: '가이게도면로서야',
    doeBlockWords: ['그릇', '반드', '참', '헛'],
    badaBlockEnd: '고겨려네어아여워와떠본되돌',
    eojiChange: [
      '길어', '작아', '많아', '적어', '짧아', '높아', '낮아', '넓어', '좁아', '좋아', '멀어', '깊어', '얕아',
      '늦어', '밝아', '굳어', '맑아', '굵어', '얇아', '늙어', '젊어', '나아', '없어', '어려워', '쉬워',
      '가벼워', '무거워', '가까워', '어두워', '뜨거워', '차가워', '느려', '흐려', '붉어', '커', '같아',
      '흩어', '떨어', '넘어', '헤어', '벌어', '늘어',
    ],
    eojiNouns: ['강아지', '송아지', '망아지'],
    suffix: '^(열리|열린|열릴|열렸|열려|닫히|닫힌|닫힐|닫혔|닫혀|막히|막힌|막힐|막혔|막혀|끊기|끊긴|끊길|끊겼|끊겨|쓰이|쓰인|쓰일|쓰였|잡히|잡힌|잡힐|잡혔|잡혀|읽히|읽힌|읽힐|읽혔|읽혀|쌓이|쌓인|쌓일|쌓였|쌓여|묶이|묶인|묶일|묶였|묶여|나뉘|나뉜|나뉠|담기|담긴|담길|담겼|담겨|불리|불린|불릴|불렸|불려|섞이|섞인|섞일|섞였|섞여)',
  },
  connective: {
    goNouns: ['보고', '창고', '재고', '최고', '사고', '참고', '광고', '경고', '원고', '금고', '신고', '잔고', '수고', '비고', '그리고', '고'],
    goAux: '^(있|싶|계시|계신|계셨|말)',
  },
  nounRun: {
    notBareEnd: '은는이가을를에의와과도로만서터지다고며면게요니데까죠나야랑께엔든듯던할될한된인운른린긴진친온준줄둘볼쓴쓸낸낼갈올본',
    skip: [
      '더', '늘', '또', '잘', '꼭', '다시', '오래', '바로', '먼저', '함께', '같이', '모두', '아주', '매우', '가장', '다', '안', '못',
      '곧', '이미', '아직', '한', '두', '세', '네', '그', '이', '저', '각', '몇', '새', '첫', '이런', '그런', '저런', '어떤', '모든',
      '여러', '다른', '같은', '너무', '조금', '많이', '자주', '처음', '나중', '계속', '그냥', '왜', '어떻게', '얼마나', '또는',
      '그리고', '그러나', '하지만', '그래서', '따라서', '만약', '혹시', '보통', '대개', '흔히', '절대', '전혀', '약',
    ],
  },
  myeonNouns: ['화면', '측면', '장면', '반면', '표면', '전면', '이면', '정면', '단면', '방면', '국면', '지면', '대면', '면', '수면', '내면', '외면', '평면', '양면', '앞면', '뒷면', '옆면', '라면'],
  latinIgnore: ['ms', 'px', 'kb', 'mb', 'gb', 'tb', 'hz', 'ok', 'vs', 'etc', 'eg', 'ie', 'em', 'rem', 'pt'],
  card: {
    fields: ['이름', '정의', '왜', '동작 순서', '부분', '예', '헷갈리는 것', '한 줄 요약', '기술 이름', 'STE 검사'],
    required: ['이름', '정의', '왜', ['동작 순서', '부분'], '예', '헷갈리는 것', '한 줄 요약', '기술 이름', 'STE 검사'],
    unchecked: ['이름', '기술 이름', 'STE 검사'],
  },
};

const RULE_NAMES = {
  K1: '쉬운 말, 한 낱말 한 뜻',
  K2: '기술 이름 첫 풀이',
  K3: '문장 길이',
  K4: '능동',
  K5: '단순 시제',
  K6: '한 문장 한 생각',
  K7: '명사 잇기',
  K8: '절차와 조건',
  K9: '단락',
  CARD: '카드 칸',
};

function steJong(ch) {
  const c = (ch || '').charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 ? c % 28 : -1;
}

function steSplitParens(s) {
  let main = '';
  const parens = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '（') {
      if (depth > 0) cur += ch;
      depth++;
      continue;
    }
    if ((ch === ')' || ch === '）') && depth > 0) {
      depth--;
      if (depth === 0) {
        parens.push(cur);
        cur = '';
      } else cur += ch;
      continue;
    }
    if (depth > 0) cur += ch;
    else main += ch;
  }
  if (cur) parens.push(cur);
  return { main, parens };
}

const STE_LEAD = /^["'“‘「『\[<{*_~`]+/;
const STE_TAIL = /["'”’」』\]>}*_~`.,!?;:…·。、？！：；]+$/;

function steTokens(s) {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => {
      const lead = (raw.match(STE_LEAD) || [''])[0];
      const rest = raw.slice(lead.length);
      const tail = (rest.match(STE_TAIL) || [''])[0];
      const core = rest.slice(0, rest.length - tail.length);
      return { raw, core, tail };
    })
    .filter((t) => t.core || /[,，]/.test(t.tail));
}

function steWordCount(s) {
  return steTokens(s).filter((t) => /[가-힣A-Za-z0-9Ⓒ]/.test(t.core)).length;
}

const STE_CODE_OPEN = '\u0002';
const STE_CODE_CLOSE = '\u0003';
const STE_CODE_MARK = 'Ⓒ';

function steStripInline(s) {
  return s
    .split(/(`[^`]*`)/)
    .map((part, i) =>
      i % 2
        ? STE_CODE_OPEN + part.slice(1, -1) + STE_CODE_CLOSE
        : part
            .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
            .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/<[^>]+>/g, '')
            .replace(/\*\*|__/g, '')
            .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=$|[\s.,)!?])/g, '$1$2'),
    )
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function steCodeOut(text) {
  return {
    display: text.replace(/[\u0002\u0003]/g, ''),
    ana: text.replace(/\u0002[^\u0003]*\u0003?/g, STE_CODE_MARK),
  };
}

function steMarkdownUnits(text, lineBase = 0) {
  const lines = text.split(/\r?\n/);
  if (lineBase === 0 && lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) for (let i = 0; i <= end; i++) lines[i] = '';
  }
  const units = [];
  let para = null;
  let fence = null;
  let inComment = false;
  const flush = () => {
    if (para) units.push(para);
    para = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const ln = lineBase + i + 1;
    let line = lines[i];
    const fm = line.match(/^\s*(```|~~~)/);
    if (fm) {
      flush();
      if (!fence) fence = fm[1];
      else if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    if (fence) continue;
    if (inComment) {
      const end = line.indexOf('-->');
      if (end < 0) continue;
      inComment = false;
      line = line.slice(end + 3);
    }
    line = line.replace(/<!--[\s\S]*?-->/g, '');
    const open = line.indexOf('<!--');
    if (open >= 0) {
      inComment = true;
      line = line.slice(0, open);
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    line = line.replace(/^\s*>\s?/, '');
    let m;
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      continue;
    }
    if ((m = line.match(/^\s{0,3}#{1,6}\s+(.*)$/))) {
      flush();
      units.push({ text: m[1], line: ln, kind: 'heading' });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      if (/^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('-')) continue;
      for (const cell of line.trim().replace(/^\||\|$/g, '').split('|')) {
        if (cell.trim()) units.push({ text: cell.trim(), line: ln, kind: 'cell' });
      }
      continue;
    }
    if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
      flush();
      para = { text: m[2], line: ln, kind: 'item', ordered: true };
      continue;
    }
    if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
      flush();
      para = { text: m[1], line: ln, kind: 'item', ordered: false };
      continue;
    }
    if (para) para.text += ' ' + line.trim();
    else para = { text: line.trim(), line: ln, kind: 'para' };
  }
  flush();
  for (const u of units) u.text = steStripInline(u.text);
  return units.filter((u) => u.text);
}

const STE_CARD_FIELD = /^\s*(?:[-*+]\s+)?\*\*([^*]+?)\*\*\s*[:：]?\s*(.*)$/;

function steIsCard(text) {
  let n = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(STE_CARD_FIELD);
    if (m && STE_RULES.card.fields.includes(m[1].replace(/[:：]$/, '').trim())) n++;
  }
  return n >= 3;
}

function steCardUnits(text) {
  const lines = text.split(/\r?\n/);
  const fields = [];
  let cur = null;
  const pre = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(STE_CARD_FIELD);
    const label = m ? m[1].replace(/[:：]$/, '').trim() : null;
    if (label && STE_RULES.card.fields.includes(label)) {
      cur = { label, line: i + 1, body: [m[2]], bodyStart: i };
      fields.push(cur);
    } else if (cur) cur.body.push(lines[i].replace(/^ {2,4}/, ''));
    else pre.push(lines[i]);
  }
  const units = [];
  const info = { fields: fields.map((f) => f.label), name: '', terms: [] };
  for (const f of fields) {
    const body = f.body.join('\n');
    if (f.label === '이름') info.name = steStripInline(body);
    if (f.label === '기술 이름') {
      info.terms = steStripInline(body)
        .split(/[,，、·]/)
        .map((t) => steSplitParens(t).main.trim())
        .filter(Boolean);
    }
    if (STE_RULES.card.unchecked.includes(f.label)) continue;
    for (const u of steMarkdownUnits(body, f.bodyStart)) {
      u.field = f.label;
      if (f.label === '동작 순서' && u.kind === 'item') u.proc = true;
      units.push(u);
    }
  }
  return { units, info };
}

const STE_HTML_SKIP = new Set(['script', 'style', 'svg', 'pre', 'template', 'noscript', 'math', 'textarea', 'head', 'title']);
const STE_HTML_CODE = new Set(['code', 'kbd', 'samp', 'var']);
const STE_HTML_VOID = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'wbr', 'area', 'col', 'embed', 'param', 'track', 'base']);
const STE_HTML_BLOCK = new Set([
  'p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'header', 'footer', 'nav', 'aside', 'main',
  'figure', 'figcaption', 'td', 'th', 'tr', 'dt', 'dd', 'dl', 'ul', 'ol', 'table', 'blockquote', 'details', 'summary',
  'button', 'label', 'caption', 'br', 'hr', 'option', 'legend', 'fieldset', 'form', 'body', 'html',
]);

function steDecode(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
}

function steHtmlUnits(html) {
  const src = html.replace(/<!--[\s\S]*?-->|<![^>]*>|<\?[^>]*>/g, (c) => c.replace(/[^\n]/g, ' '));
  const units = [];
  const stack = [];
  let skip = 0;
  let buf = '';
  let bufLine = 0;
  let kind = 'para';
  let ordered = false;
  const lists = [];
  const lineAt = (idx) => src.slice(0, idx).split('\n').length;
  const flush = () => {
    const t = steDecode(buf).replace(/\s+/g, ' ').trim();
    if (t) units.push({ text: t, line: bufLine, kind, ordered });
    buf = '';
    kind = 'para';
    ordered = false;
  };
  const re = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (!skip) {
      const text = src.slice(last, m.index);
      if (text.trim()) {
        if (!buf) bufLine = lineAt(last + text.search(/\S/));
        buf += text;
      } else if (text && buf && !/\s$/.test(buf)) buf += ' ';
    }
    const prevEnd = last;
    last = re.lastIndex;
    const name = m[1].toLowerCase();
    const closing = m[0][1] === '/';
    if (!skip && !closing && prevEnd === m.index && /<\/([a-zA-Z0-9-]+)>$/.test(src.slice(Math.max(0, prevEnd - 20), prevEnd)) && buf && !/\s$/.test(buf)) buf += ' ';
    const selfClose = /\/\s*$/.test(m[2]) || STE_HTML_VOID.has(name);
    if (!closing) {
      const skipThis = STE_HTML_SKIP.has(name) || /\bdata-ste\s*=\s*["']?skip/i.test(m[2]) || /\baria-hidden\s*=\s*["']?true/i.test(m[2]);
      if (!skip && STE_HTML_BLOCK.has(name)) {
        flush();
        if (name === 'li') {
          kind = 'item';
          ordered = lists[lists.length - 1] === 'ol';
        } else if (/^h[1-6]$/.test(name)) kind = 'heading';
        else if (name === 'td' || name === 'th') kind = 'cell';
        else if (name === 'button' || name === 'label' || name === 'option' || name === 'summary' || name === 'legend') kind = 'heading';
      }
      if (selfClose) continue;
      if (!skip && !skipThis && STE_HTML_CODE.has(name)) {
        if (!buf) bufLine = lineAt(m.index);
        buf += STE_CODE_OPEN;
      }
      if (name === 'ol' || name === 'ul') lists.push(name);
      stack.push({ name, skip: skipThis });
      if (skipThis) skip++;
    } else {
      if (name === 'ol' || name === 'ul') lists.pop();
      if (!skip && STE_HTML_CODE.has(name)) buf += STE_CODE_CLOSE;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          for (let j = stack.length - 1; j >= i; j--) if (stack[j].skip) skip--;
          stack.length = i;
          break;
        }
      }
      if (!skip && STE_HTML_BLOCK.has(name)) flush();
    }
  }
  if (!skip) buf += src.slice(last);
  flush();
  return units;
}

function steJsonMarkup(v) {
  return v
    .split(/(`[^`]*`)/)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
            .replace(/\[\[([^\]|]+)\]\]/g, '`$1`')
            .replace(/\{[^{}\s]+\}/g, (m) => '`' + m + '`')
            .replace(/(^|\s)([A-Za-z_][\w.-]*=[^\s,)]+)/g, '$1`$2`'),
    )
    .join('');
}

function steJsonUnits(text) {
  const units = [];
  const walk = (v, path) => {
    if (typeof v === 'string') {
      const key = (path.match(/\.([^.[\]]+)(\[\d+\])*$/) || [])[1] || '';
      if (/[가-힣]/.test(v) && key !== 'code') {
        for (const u of steMarkdownUnits(steJsonMarkup(v))) {
          u.loc = path;
          if (/title$/i.test(key)) u.kind = 'heading';
          units.push(u);
        }
      }
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], `${path}.${k}`);
  };
  walk(typeof text === 'string' ? JSON.parse(text) : text, '$');
  return units;
}

function steSentences(unit) {
  const out = [];
  const re = /[.!?。？！]["'”’」』)\]]*(?=\s|$)/g;
  let start = 0;
  let m;
  const t = unit.text;
  while ((m = re.exec(t))) {
    const end = m.index + m[0].length;
    const prev = t[m.index - 1] || '';
    if (m[0][0] === '.' && /\d/.test(prev) && /^\s*\d/.test(t.slice(end))) continue;
    const s = t.slice(start, end).trim();
    if (s) out.push({ text: s, complete: true });
    start = end;
  }
  const rest = t.slice(start).trim();
  if (rest) out.push({ text: rest, complete: false });
  return out;
}

function steStyle(core) {
  if (/(니다|니까|세요|에요|예요|어요|아요|여요|해요|워요|와요|져요|돼요|죠|지요|요)$/.test(core)) return 'polite';
  if (/다$/.test(core)) return 'plain';
  return 'none';
}

function steIsMyeon(core) {
  if (!/[가-힣]면$/.test(core) || core.length < 2) return false;
  return !STE_RULES.myeonNouns.includes(core);
}

function steConnective(tok, next) {
  const c = tok.core;
  if (!/[가-힣]$/.test(c) || c.length < 2) return null;
  if (/면서$/.test(c)) return '-면서';
  if (/며$/.test(c)) return '-며';
  if (/지만$/.test(c) && c.length >= 3) return '-지만';
  if (/데$/.test(c)) {
    const p = c[c.length - 2];
    if ((p === '는' || steJong(p) === 4) && c !== '가운데') return '-는데';
    return null;
  }
  if (/고$/.test(c)) {
    if (STE_RULES.connective.goNouns.includes(c)) return null;
    if (/(다고|라고|자고|냐고)$/.test(c)) return null;
    if (next && new RegExp(STE_RULES.connective.goAux).test(next.core)) return null;
    return '-고';
  }
  return null;
}

function steIsBare(tok) {
  const c = tok.core;
  if (!c || !/^[가-힣A-Za-z0-9]+$/.test(c)) return false;
  if (STE_RULES.nounRun.skip.includes(c)) return false;
  const last = c[c.length - 1];
  if (/[가-힣]/.test(last) && STE_RULES.nounRun.notBareEnd.includes(last)) return false;
  return true;
}

function stePassive(tokens) {
  const out = [];
  const P = STE_RULES.passive;
  tokens.forEach((t, i) => {
    const c = t.core;
    if (!/[가-힣]/.test(c)) return;
    if (/되어[지진질짐져졌]/.test(c)) {
      out.push({ level: 'FAIL', at: c, msg: '"-되어지다"는 겹친 피동이다. 누가 하는지 주어로 밝힌다' });
      return;
    }
    const md = c.match(/([가-힣]{2,})(되|돼|됐|된|될|됨|됩)/);
    if (md) {
      const pre = md[1];
      if (!P.doeBlockEnd.includes(pre[pre.length - 1]) && !P.doeBlockWords.some((w) => pre.endsWith(w))) {
        out.push({ level: 'FAIL', at: c, msg: '"-되다" 피동이다. 누가 하는지 주어로 밝혀 "-하다"로 쓴다' });
        return;
      }
    }
    const mb = c.match(/([가-힣]{2,})받(?!아들|침)/);
    if (mb && !P.badaBlockEnd.includes(mb[1][mb[1].length - 1])) {
      out.push({ level: 'FAIL', at: c, msg: '"-받다" 피동이다. 주는 쪽을 주어로 쓴다' });
      return;
    }
    const me = c.match(/([가-힣])(어|아|여|워|와|눠|춰|둬|꿔|봐|뤄)(지|진|질|짐|져|졌)/);
    if (me && !P.eojiNouns.includes(c)) {
      const stem = c.slice(0, me.index + 2);
      const change = P.eojiChange.some((w) => stem.endsWith(w));
      const neg = me[3] === '지' && c.endsWith(me[0]) && tokens[i + 1] && /^(않|못|말)/.test(tokens[i + 1].core);
      if (!change && !neg) {
        out.push({ level: 'WARN', at: c, msg: '"-어지다" 피동으로 보인다. 누가 하는지 주어로 밝힌다' });
        return;
      }
    }
    if (new RegExp(P.suffix).test(c)) out.push({ level: 'WARN', at: c, msg: '피동 접미사(-이/-히/-리/-기)로 보인다. 누가 하는지 밝힌다' });
  });
  return out;
}

function steWordHits(tokens) {
  const out = [];
  for (const t of tokens) {
    const c = t.core;
    for (const w of STE_RULES.words) {
      if (new RegExp(w.re).test(c)) {
        out.push({ level: w.level, at: c, msg: `"${w.from}" 대신 "${w.use}"` });
        break;
      }
    }
  }
  return out;
}

function steTermIndex(text, term) {
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const before = /^[A-Za-z0-9]/.test(term) ? '(?<![A-Za-z0-9])' : '(?<![가-힣A-Za-z0-9])';
  const after = /[A-Za-z0-9]$/.test(term) ? '(?![A-Za-z0-9])' : '';
  const m = new RegExp(before + esc + after).exec(text);
  return m ? m.index : -1;
}

function steGlossed(text, idx, term, unit) {
  const before = text.slice(0, idx);
  const after = text.slice(idx + term.length);
  const opens = (before.match(/[(（]/g) || []).length;
  const closes = (before.match(/[)）]/g) || []).length;
  if (opens > closes) return true;
  if (/^[(（]/.test(after)) return true;
  if (/^['"’”]?\s*[:：]/.test(after)) return true;
  if (/^\s+[—–]\s/.test(after) || /^,\s*곧\s/.test(after) || /^\s*·\s*[가-힣]/.test(after)) return true;
  if (/^\s*['"‘“]?$/.test(before) && /^['"’”]?(은|는|이란|란|이라는|라는|이라고|라고)(\s|$)/.test(after)) return true;
  if (/(라는|이라는|뜻의|뜻인|뜻하는)\s+$/.test(before)) return true;
  if (unit.kind === 'cell' && steCodeOut(unit.text).ana.trim() === term) return true;
  return false;
}

function steLatinTerms(text) {
  const out = [];
  text = text.replace(/(^|\s)\/[A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?(\s+[a-z][\w-]*)*/g, ' ');
  const re = /(?<![A-Za-z0-9/\-])[0-9]*[A-Za-z][A-Za-z0-9+#]*(?:[-.][A-Za-z0-9+#]+)*/g;
  let m;
  while ((m = re.exec(text))) {
    const w = m[0];
    if ((w.match(/[A-Za-z]/g) || []).length < 2) continue;
    if (/^[0-9a-f]+$/i.test(w) && /\d/.test(w)) continue;
    if (STE_RULES.latinIgnore.includes(w.replace(/^[0-9]+/, '').toLowerCase())) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

function steCheckSentence(s, unit) {
  const L = STE_RULES.limits;
  const hits = [];
  const add = (rule, level, msg) => hits.push({ rule, level, msg });
  const { main, parens } = steSplitParens(s.ana);
  const toks = steTokens(main);
  const allToks = toks.concat(...parens.map((p) => steTokens(p)));

  const n = toks.filter((t) => /[가-힣A-Za-z0-9Ⓒ]/.test(t.core)).length;
  const lim = L[s.kind];
  const kindName = s.kind === 'proc' ? '절차는' : '설명은';
  if (n > lim.warn) add('K3', 'FAIL', `${n}어절이다. ${kindName} ${lim.pass}어절 안팎으로 나눈다`);
  else if (n > lim.pass) add('K3', 'WARN', `${n}어절이다. ${kindName} ${lim.pass}어절 안팎`);
  for (const p of parens) {
    const pn = steWordCount(p);
    if (pn > L.gloss) add('K3', 'WARN', `괄호 풀이가 ${pn}어절이다. ${L.gloss}어절 안으로 줄인다`);
  }

  for (const h of steWordHits(allToks)) add('K1', h.level, `${h.msg} ('${h.at}')`);
  for (const h of stePassive(allToks)) add('K4', h.level, `${h.msg} ('${h.at}')`);

  const prog = main.match(/([가-힣]+고)\s+(있|계시|계신|계셨)[가-힣]*/);
  if (prog) add('K5', 'FAIL', `"-고 있다" 대신 단순 현재로 쓴다 ('${prog[0]}')`);
  const jung = main.match(/[가-힣]+는\s+중(이|에|입)[가-힣]*/);
  if (jung) add('K5', 'WARN', `"-는 중이다" 대신 단순 현재로 쓸 수 있는지 본다 ('${jung[0]}')`);

  const conns = [];
  toks.forEach((t, i) => {
    const c = steConnective(t, toks[i + 1]);
    if (c) conns.push(t.core);
  });
  if (conns.length > L.connectives) add('K6', 'FAIL', `연결 어미가 ${conns.length}개다(${conns.join(', ')}). 문장을 나눈다`);

  let run = [];
  const runs = [];
  for (const t of toks) {
    if (steIsBare(t)) {
      run.push(t.core);
      if (t.tail) {
        if (run.length >= L.nounRun) runs.push(run.slice());
        run = [];
      }
    } else {
      if (run.length >= L.nounRun) runs.push(run.slice());
      run = [];
    }
  }
  if (run.length >= L.nounRun) runs.push(run);
  for (const r of runs) add('K7', 'WARN', `조사 없이 명사 ${r.length}개를 이었다 ('${r.join(' ')}'). 조사를 넣거나 풀어 쓴다`);

  const lastTok = toks.length ? toks[toks.length - 1] : null;
  if (lastTok) {
    s.style = s.complete || s.kind === 'proc' ? steStyle(lastTok.core) : 'none';
    if (s.kind === 'proc' && s.style === 'none') add('K8', 'FAIL', '절차는 "~한다"처럼 문장으로 끝맺는다');
    if (steIsMyeon(lastTok.core) && toks.length > 1 && /\.["'”’)\]]*$/.test(s.text.trim())) add('K8', 'FAIL', '조건("~면")은 문장 앞에 둔다');
    const ci = toks.findIndex((t) => steIsMyeon(t.core));
    if (ci >= L.condLead - 1 && ci < toks.length - 1 && !/[,，]/.test(toks[ci].tail)) {
      add('K8', 'WARN', `조건이 ${ci + 1}어절로 길다. "~면," 뒤에 쉼표를 둔다`);
    }
  }
  return hits;
}

function steUnits(text, opts) {
  const fmt = opts.format || 'auto';
  if (fmt === 'html' || (fmt === 'auto' && /^\s*(<!doctype|<html|<body|<main|<section|<div|<p[\s>])/i.test(text))) {
    return { units: steHtmlUnits(text), info: null, format: 'html' };
  }
  if (fmt === 'json') return { units: steJsonUnits(text), info: null, format: 'json' };
  if (fmt === 'card' || (fmt === 'auto' && steIsCard(text))) {
    const r = steCardUnits(text);
    return { units: r.units, info: r.info, format: 'card' };
  }
  return { units: steMarkdownUnits(text), info: null, format: fmt === 'text' ? 'text' : 'md' };
}

function checkText(text, opts = {}) {
  const { units, info, format } = steUnits(String(text), opts);
  const findings = [];
  const sentences = [];
  units.forEach((u, ui) => {
    const ss = steSentences(u)
      .map((s) => Object.assign(s, { text: steCodeOut(s.text).display, ana: steCodeOut(s.text).ana }))
      .filter((s) => /[가-힣]/.test(s.ana));
    ss.forEach((s) => {
      let kind = u.proc || (u.kind === 'item' && u.ordered && s.complete && u.field !== '부분') ? 'proc' : 'explain';
      if (opts.kind === 'proc' || opts.kind === 'explain') kind = opts.kind;
      s.kind = kind;
      s.unit = ui;
      s.loc = u.loc || (u.line ? `${u.line}줄` : '');
      s.hits = steCheckSentence(s, u);
      sentences.push(s);
    });
    const complete = ss.filter((s) => s.complete).length;
    if (complete > STE_RULES.limits.paragraph && ss[0]) {
      ss[0].hits.push({ rule: 'K9', level: 'FAIL', msg: `단락이 ${complete}문장이다. ${STE_RULES.limits.paragraph}문장 이하로 나눈다` });
    }
  });

  const terms = [...(opts.terms || []), ...((info && info.terms) || [])].filter(Boolean);
  const explained = new Set();
  if (info && info.name) {
    const { main, parens } = steSplitParens(info.name);
    if (main.trim()) explained.add(main.trim());
    for (const p of parens) {
      explained.add(p.trim());
      for (const w of steLatinTerms(p)) explained.add(w);
    }
  }
  const seen = new Set(explained);
  for (const s of sentences) {
    const u = units[s.unit];
    if (u.kind === 'heading') continue;
    const cands = [...terms, ...steLatinTerms(s.ana)];
    for (const term of cands) {
      if (seen.has(term)) continue;
      const idx = steTermIndex(s.ana, term);
      if (idx < 0) continue;
      seen.add(term);
      if (!steGlossed(s.ana, idx, term, u)) {
        s.hits.push({ rule: 'K2', level: 'FAIL', msg: `기술 이름 '${term}': 처음 나온 자리에 풀이가 없다. 바로 뒤 괄호나 정의 문장("'${term}'(이)란 …이다")으로 한 번 풀이한다` });
      }
    }
  }
  if (info) {
    for (const term of info.terms) {
      if (!seen.has(term) && !explained.has(term)) {
        findings.push({ level: 'WARN', rule: 'K2', sentence: '(기술 이름 칸)', msg: `'${term}': 기술 이름 칸에 적었지만 본문에 없다`, loc: '' });
      }
    }
  }

  const docText = sentences.map((s) => s.ana).join('\n');
  for (const group of STE_RULES.synonyms) {
    const used = group.filter((w) => steTermIndex(docText, w) >= 0);
    if (used.length < 2) continue;
    const s = sentences.find((x) => steTermIndex(x.ana, used[1]) >= 0) || sentences[0];
    s.hits.push({ rule: 'K1', level: 'WARN', msg: `같은 것을 '${used.join("', '")}'로 섞어 부른다. 한 말로 맞춘다` });
  }

  let style = opts.style && opts.style !== 'auto' ? opts.style : null;
  if (!style && format === 'card') style = 'plain';
  if (!style) {
    const plain = sentences.filter((s) => s.style === 'plain').length;
    const polite = sentences.filter((s) => s.style === 'polite').length;
    style = polite > plain ? 'polite' : 'plain';
  }
  const styleName = style === 'plain' ? '"~다"' : '"~요"';
  for (const s of sentences) {
    if (s.style === 'none' || !s.style || s.style === style) continue;
    if (s.kind === 'proc') s.hits.push({ rule: 'K8', level: 'FAIL', msg: `절차 끝맺음이 다른 절차와 다르다. ${styleName}로 맞춘다` });
    else s.hits.push({ rule: 'K8', level: 'WARN', msg: `끝맺음이 섞였다. 이 글은 ${styleName}로 맞춘다` });
  }

  if (info) {
    for (const req of STE_RULES.card.required) {
      const opts2 = Array.isArray(req) ? req : [req];
      if (!opts2.some((f) => info.fields.includes(f))) {
        findings.push({ level: 'FAIL', rule: 'CARD', sentence: '(카드)', msg: `'${opts2.join("' 또는 '")}' 칸이 없다`, loc: '' });
      }
    }
  }

  const only = opts.only && opts.only.length ? new Set(opts.only) : null;
  for (const s of sentences) {
    const hits = s.hits.filter((h) => !only || only.has(h.rule));
    const order = { FAIL: 0, WARN: 1 };
    hits.sort((a, b) => order[a.level] - order[b.level] || a.rule.localeCompare(b.rule));
    if (!hits.length) findings.push({ level: 'PASS', rule: '-', sentence: s.text, msg: '', loc: s.loc, kind: s.kind });
    for (const h of hits) findings.push({ level: h.level, rule: h.rule, sentence: s.text, msg: h.msg, loc: s.loc, kind: s.kind });
  }
  return only ? findings.filter((f) => f.level === 'PASS' || only.has(f.rule)) : findings;
}

function summarize(findings) {
  const sents = new Set(findings.filter((f) => f.sentence && !f.sentence.startsWith('(')).map((f) => `${f.loc}\u0000${f.sentence}`));
  return {
    fail: findings.filter((f) => f.level === 'FAIL').length,
    warn: findings.filter((f) => f.level === 'WARN').length,
    sentences: sents.size,
    version: STE_VERSION,
  };
}

function summaryLine(findings) {
  const s = summarize(findings);
  return `ste-check ${s.version} · FAIL ${s.fail} · WARN ${s.warn} · 문장 ${s.sentences}`;
}

// ---- ste-core 끝 ----

export { checkText, summarize, summaryLine, STE_RULES, STE_VERSION, RULE_NAMES };
export { steMarkdownUnits as markdownUnits, steHtmlUnits as htmlUnits, steSentences as sentences, steTokens as tokens };

const USAGE = `쓰는 법: node ste-check.mjs <파일 | -> [옵션]
  -                    표준 입력에서 읽는다
  --format <꼴>        auto(기본) | text | md | html | json | card
  --terms a,b,c        기술 이름(K2로 첫 풀이를 볼 말). 카드는 '기술 이름' 칸을 쓴다
  --kind proc|explain  모든 문장을 절차나 설명으로 본다(기본: 번호 목록 = 절차)
  --style plain|polite 끝맺음 기준(기본: 카드 = plain, 그 밖 = 많은 쪽)
  --only K3,K4         이 규칙만 본다
  --quiet              PASS 줄을 빼고 보인다
  --summary            요약 한 줄만 보인다
  --json               JSON으로 보인다
종료 코드: 0 FAIL 없음 · 1 FAIL 있음 · 2 인자 오류, 읽기 실패`;

function parseArgs(argv) {
  const o = { file: null, opts: {}, quiet: false, summary: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} 뒤에 값이 없다`);
      return v;
    };
    if (a === '--format') {
      o.opts.format = val();
      if (!['auto', 'text', 'md', 'html', 'json', 'card'].includes(o.opts.format)) throw new Error(`모르는 --format: ${o.opts.format}`);
    } else if (a === '--terms') o.opts.terms = val().split(',').map((x) => x.trim()).filter(Boolean);
    else if (a === '--kind') {
      o.opts.kind = val();
      if (!['proc', 'explain'].includes(o.opts.kind)) throw new Error(`모르는 --kind: ${o.opts.kind}`);
    } else if (a === '--style') {
      o.opts.style = val();
      if (!['plain', 'polite', 'auto'].includes(o.opts.style)) throw new Error(`모르는 --style: ${o.opts.style}`);
    } else if (a === '--only') o.opts.only = val().split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
    else if (a === '--quiet') o.quiet = true;
    else if (a === '--summary') o.summary = true;
    else if (a === '--json') o.json = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else if (a.startsWith('--')) throw new Error(`모르는 옵션: ${a}`);
    else if (o.file === null) o.file = a;
    else throw new Error(`입력은 하나만 받는다: ${a}`);
  }
  return o;
}

async function main(argv) {
  const fs = await import('node:fs');
  let o;
  try {
    o = parseArgs(argv);
  } catch (e) {
    process.stderr.write(`${e.message}\n${USAGE}\n`);
    return 2;
  }
  if (o.help) {
    process.stdout.write(USAGE + '\n');
    return 0;
  }
  if (!o.file) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  let text;
  try {
    text = o.file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(o.file, 'utf8');
  } catch (e) {
    process.stderr.write(`읽지 못했다: ${o.file} (${e.code || e.message})\n`);
    return 2;
  }
  if (!o.opts.format && o.file !== '-') {
    if (/\.html?$/i.test(o.file)) o.opts.format = 'html';
    else if (/\.json$/i.test(o.file)) o.opts.format = 'json';
  }
  let findings;
  try {
    findings = checkText(text, o.opts);
  } catch (e) {
    process.stderr.write(`검사하지 못했다: ${e.message}\n`);
    return 2;
  }
  const sum = summarize(findings);
  if (o.json) {
    process.stdout.write(JSON.stringify({ summary: sum, line: summaryLine(findings), findings }, null, 2) + '\n');
  } else {
    const lines = [];
    if (!o.summary) {
      for (const f of findings) {
        if (o.quiet && f.level === 'PASS') continue;
        const tail = [f.msg ? `← ${f.msg}` : '', f.loc].filter(Boolean).join(' · ');
        lines.push(`${f.level.padEnd(4)}  ${f.rule.padEnd(4)}  ${f.sentence}${tail ? '  ' + tail : ''}`);
      }
    }
    lines.push(summaryLine(findings));
    process.stdout.write(lines.join('\n') + '\n');
  }
  return sum.fail ? 1 : 0;
}

if (typeof process !== 'undefined' && process.argv && process.argv[1]) {
  const { realpathSync } = await import('node:fs');
  const { pathToFileURL } = await import('node:url');
  let self = '';
  try {
    self = pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {}
  const here = (() => {
    try {
      return pathToFileURL(realpathSync(new URL(import.meta.url).pathname)).href;
    } catch {
      return import.meta.url;
    }
  })();
  if (self === here) process.exitCode = await main(process.argv.slice(2));
}
