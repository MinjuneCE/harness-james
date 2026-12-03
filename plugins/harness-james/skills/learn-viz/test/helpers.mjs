import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FIX = join(ROOT, 'test', 'fixtures');

export function tmp(prefix = 'lv-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function node(script, args, env = {}) {
  const r = spawnSync(process.execPath, [join(ROOT, 'bin', script), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

export function copyFixtures() {
  const dir = tmp();
  cpSync(join(FIX, 'src-good'), join(dir, 'src'), { recursive: true });
  cpSync(join(FIX, 'templates'), join(dir, 'templates'), { recursive: true });
  cpSync(join(FIX, 'engines'), join(dir, 'engines'), { recursive: true });
  return {
    dir,
    src: join(dir, 'src'),
    out: join(dir, 'out'),
    pub: join(dir, 'pub'),
    templates: join(dir, 'templates'),
    engines: join(dir, 'engines'),
    editData(fn) {
      const p = join(dir, 'src', 'viz.json');
      const d = JSON.parse(readFileSync(p, 'utf8'));
      fn(d);
      writeFileSync(p, JSON.stringify(d, null, 2));
    },
    editFile(rel, fn) {
      const p = join(dir, rel);
      writeFileSync(p, fn(readFileSync(p, 'utf8')));
    },
    build(extra = []) {
      return node('viz-build.mjs', [join(dir, 'src'), '--out', join(dir, 'out'), '--templates', join(dir, 'templates'), '--engines', join(dir, 'engines'), ...extra]);
    },
  };
}

export function builtPage() {
  const f = copyFixtures();
  const r = f.build(['--publish-dir', f.pub]);
  if (r.code !== 0) throw new Error(`fixture build failed: ${r.err}`);
  return {
    ...f,
    html: readFileSync(join(f.out, 'visual.html'), 'utf8'),
    pubHtml: readFileSync(join(f.pub, 'visual.html'), 'utf8'),
    visual: JSON.parse(readFileSync(join(f.out, 'visual.json'), 'utf8')),
  };
}
