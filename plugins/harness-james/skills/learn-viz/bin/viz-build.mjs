#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { ROOT, loadViz, readFrame } from '../lib/frame.mjs';
import { escapeHtml, jsonForScript, stripForPublish } from '../lib/html.mjs';
import { VISUAL_SCHEMA, normalizeScenes, validateCommon, validateScenes } from '../lib/schema.mjs';

const USAGE = `쓰는 법: node bin/viz-build.mjs <원본 폴더> --out <개념 폴더> [--publish-dir <폴더>] [--templates <폴더>] [--engines <폴더>]`;
const REQUIRED = ['TITLE', 'COMMON_CSS', 'FRAME_TOP', 'FRAME_BOTTOM', 'DATA', 'SCENES', 'MODEL', 'COMMON_JS'];
const OPTIONAL = ['ENGINE', 'STAGE'];
const PLACEHOLDER = /\/\*@@([A-Z_]+)@@\*\/|<!--@@([A-Z_]+)@@-->/g;

class BuildError extends Error {
  constructor(lines) {
    super(Array.isArray(lines) ? lines.join('\n') : lines);
    this.lines = Array.isArray(lines) ? lines : [lines];
  }
}

function parseArgs(argv) {
  const opts = { src: null, out: null, publishDir: null, templates: join(ROOT, 'templates'), engines: join(ROOT, 'engines') };
  const flags = { '--out': 'out', '--publish-dir': 'publishDir', '--templates': 'templates', '--engines': 'engines' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (flags[a]) {
      if (!argv[i + 1]) throw new BuildError(`${a} 뒤에 폴더를 적어요.\n${USAGE}`);
      opts[flags[a]] = resolve(argv[(i += 1)]);
    } else if (a === '-h' || a === '--help') {
      console.log(USAGE);
      process.exit(0);
    } else if (a.startsWith('-')) throw new BuildError(`모르는 옵션이에요: ${a}\n${USAGE}`);
    else if (!opts.src) opts.src = resolve(a);
    else throw new BuildError(`원본 폴더는 하나만 줘요: ${a}\n${USAGE}`);
  }
  if (!opts.src || !opts.out) throw new BuildError(USAGE);
  return opts;
}

function readJson(path, label) {
  if (!existsSync(path)) throw new BuildError(`${label}이 없어요: ${path}`);
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw new BuildError(`${label}을 JSON으로 읽지 못했어요: ${path}\n  ${e.message}`);
  }
}

function checkInlineScript(code, label) {
  const errs = [];
  if (/<\/script/i.test(code)) errs.push(`${label}: </script 글자가 있어요. 문자열 안이면 <\\/script로 적어요.`);
  if (/<!--/.test(code)) errs.push(`${label}: <!-- 글자가 있어요. 스크립트 안에서는 쓰지 않아요.`);
  return errs;
}

export async function build(opts) {
  const data = readJson(join(opts.src, 'viz.json'), 'viz.json');
  const frame = readFrame();
  const viz = loadViz(frame.js);
  const { errors, warnings } = validateCommon(data, viz);
  if (errors.length) throw new BuildError(['viz.json 공통 칸에 고칠 곳이 있어요.', ...errors.map((e) => `  - ${e}`)]);

  const htmlPath = join(opts.templates, `${data.format}.html`);
  const mjsPath = join(opts.templates, `${data.format}.mjs`);
  if (!existsSync(htmlPath) || !existsSync(mjsPath)) {
    throw new BuildError(`형식 틀이 없어요: ${data.format}. ${htmlPath}와 ${mjsPath}가 둘 다 있어야 해요.`);
  }
  const tmod = await import(pathToFileURL(mjsPath).href);
  if (typeof tmod.scenesOf !== 'function' || typeof tmod.validate !== 'function') {
    throw new BuildError(`${mjsPath}: scenesOf(data)와 validate(data)를 내보내야 해요.`);
  }
  const terrs = tmod.validate(data) || [];
  if (!Array.isArray(terrs)) throw new BuildError(`${mjsPath}: validate(data)는 오류 문장 배열을 돌려줘야 해요.`);
  if (terrs.length) throw new BuildError([`stage 칸에 고칠 곳이 있어요(형식 ${data.format}).`, ...terrs.map((e) => `  - ${e}`)]);

  const rawScenes = tmod.scenesOf(data);
  const serrs = validateScenes(rawScenes);
  if (serrs.length) throw new BuildError([`${mjsPath}: scenesOf가 돌려준 장면 목록이 틀려요.`, ...serrs.map((e) => `  - ${e}`)]);
  const scenes = normalizeScenes(rawScenes);

  const engineNames = tmod.engine == null ? [] : [].concat(tmod.engine);
  const engineCode = engineNames.map((name) => {
    const p = join(opts.engines, name);
    if (!existsSync(p)) throw new BuildError(`엔진 파일이 없어요: ${p}`);
    return readFileSync(p, 'utf8').trim();
  }).join('\n');

  const modelPath = join(opts.src, 'model.js');
  let modelCode = 'const MODEL = null;';
  if (existsSync(modelPath)) {
    modelCode = readFileSync(modelPath, 'utf8').trim();
    try {
      new vm.Script(modelCode, { filename: 'model.js' });
    } catch (e) {
      throw new BuildError(`model.js 문법 오류예요: ${e.message}`);
    }
    if (!/\bMODEL\b/.test(modelCode)) throw new BuildError('model.js: 전역 MODEL 객체를 정의해요(예: const MODEL = { … };).');
  }

  const scriptErrs = [
    ...checkInlineScript(frame.js, 'frame/common.js'),
    ...checkInlineScript(engineCode, `엔진(${engineNames.join(', ')})`),
    ...checkInlineScript(modelCode, 'model.js'),
  ];
  if (scriptErrs.length) throw new BuildError(scriptErrs);

  let stageHtml = '';
  if (typeof tmod.stageHtml === 'function') stageHtml = String(tmod.stageHtml(data, viz) ?? '');

  const { top, bottom } = viz.frameHtml(data);
  const values = {
    TITLE: escapeHtml(data.docTitle.trim()),
    COMMON_CSS: frame.css,
    FRAME_TOP: top,
    FRAME_BOTTOM: bottom,
    STAGE: stageHtml,
    DATA: jsonForScript(data),
    SCENES: jsonForScript(scenes),
    MODEL: modelCode,
    COMMON_JS: frame.js,
    ENGINE: engineCode,
  };

  const template = readFileSync(htmlPath, 'utf8');
  const counts = {};
  for (const m of template.matchAll(PLACEHOLDER)) {
    const name = m[1] || m[2];
    counts[name] = (counts[name] || 0) + 1;
  }
  const terr = [];
  for (const name of Object.keys(counts)) {
    if (!REQUIRED.includes(name) && !OPTIONAL.includes(name)) terr.push(`모르는 자리표예요: @@${name}@@`);
    else if (counts[name] > 1) terr.push(`자리표가 ${counts[name]}번 있어요(한 번만): @@${name}@@`);
  }
  for (const name of REQUIRED) if (!counts[name]) terr.push(`자리표가 없어요: @@${name}@@`);
  if (engineNames.length && !counts.ENGINE) terr.push(`엔진(${engineNames.join(', ')})을 넣을 자리표 /*@@ENGINE@@*/가 없어요.`);
  if (stageHtml && !counts.STAGE) terr.push('stageHtml을 넣을 자리표 <!--@@STAGE@@-->가 없어요.');
  if (terr.length) throw new BuildError([`${htmlPath}: 틀이 약속을 안 지켜요.`, ...terr.map((e) => `  - ${e}`)]);

  const html = template.replace(PLACEHOLDER, (_, a, b) => values[a || b]);
  if (!/<title>[^<]+<\/title>/i.test(html)) throw new BuildError(`${htmlPath}: <title><!--@@TITLE@@--></title>이 있어야 해요.`);

  mkdirSync(opts.out, { recursive: true });
  const outHtml = join(opts.out, 'visual.html');
  writeFileSync(outHtml, html);

  const outJson = join(opts.out, 'visual.json');
  let prev = {};
  if (existsSync(outJson)) {
    try {
      prev = JSON.parse(readFileSync(outJson, 'utf8'));
    } catch {
      warnings.push(`옛 visual.json을 읽지 못해 url과 published를 비웠어요: ${outJson}`);
    }
  }
  const visual = {
    schema: VISUAL_SCHEMA,
    slug: data.slug,
    title: data.title,
    format: data.format,
    reason: data.reason.text,
    url: prev.url ?? null,
    published: prev.published ?? null,
    scenes,
  };
  writeFileSync(outJson, `${JSON.stringify(visual, null, 2)}\n`);

  const written = [outHtml, outJson];
  if (opts.publishDir) {
    mkdirSync(opts.publishDir, { recursive: true });
    const p = join(opts.publishDir, 'visual.html');
    writeFileSync(p, stripForPublish(html));
    written.push(p);
  }
  return { written, warnings, scenes, bytes: Buffer.byteLength(html) };
}

async function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const r = await build(opts);
    for (const w of r.warnings) console.log(`WARN  ${w}`);
    for (const p of r.written) console.log(`wrote ${p}`);
    console.log(`장면 ${r.scenes.length}개, ${(r.bytes / 1024).toFixed(1)} KB`);
  } catch (e) {
    if (e instanceof BuildError) {
      console.error(`오류: ${e.lines.join('\n')}`);
      process.exit(1);
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
