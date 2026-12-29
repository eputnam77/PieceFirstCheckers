import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../tools/build.js';

const html = readFileSync('index.html', 'utf8'), app = readFileSync('src/app.js', 'utf8');
test('every element the page asks for exists, once', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of [...app.matchAll(/\$\('([^']+)'\)/g), ...app.matchAll(/\bon\('([^']+)'/g), ...app.matchAll(/\['(opt\w+)'/g)]) assert.ok(ids.includes(id), id);
});
test('the build has every file the page loads, at addresses that work in a subfolder', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'pfc-')); 
  try {
    build(path.join(out, 'dist'));
    const page = readFileSync(path.join(out, 'dist/index.html'), 'utf8');
    for (const [, url] of page.matchAll(/(?:href|src)="([^"#]+)"/g)) if (!/^https?:/.test(url)) { assert.ok(!url.startsWith('/'), url); assert.ok(existsSync(path.join(out, 'dist', url)), url); }
    const v = readdirSync(path.join(out, 'dist/v'))[0];
    for (const f of ['src/engine-worker.js', 'vendor/marcher.wasm', 'vendor/marcher-scalar.wasm', 'vendor/marcher-LICENSE.txt']) assert.ok(existsSync(path.join(out, 'dist/v', v, f)), f);
    for (const f of ['LICENSE', 'THIRD_PARTY_NOTICES.txt', 'social.png']) assert.ok(existsSync(path.join(out, 'dist', f)), f);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
