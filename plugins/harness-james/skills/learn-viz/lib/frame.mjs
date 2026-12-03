import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FRAME_DIR = join(ROOT, 'frame');

export function readFrame() {
  return {
    css: readFileSync(join(FRAME_DIR, 'common.css'), 'utf8').trim(),
    js: readFileSync(join(FRAME_DIR, 'common.js'), 'utf8').trim(),
  };
}

export function loadViz(js = readFrame().js) {
  const ctx = vm.createContext({});
  vm.runInContext(`${js}\n;globalThis.__viz = Viz;`, ctx, { filename: 'frame/common.js' });
  return ctx.__viz;
}
