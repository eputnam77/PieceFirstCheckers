import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { build } from '../tools/build.js';
import { serve } from '../tools/serve.js';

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
// The scripts only a browser can run are played for real in test/browser/page.js.
test('every script is valid', async () => {
  const files = ['src', 'tools', 'test', 'test/browser'].flatMap(d => readdirSync(d).filter(f => f.endsWith('.js')).map(f => `${d}/${f}`));
  await Promise.all(files.map(f => promisify(execFile)(process.execPath, ['--check', f])));
});
test('the engine files are the ones that were built', () => {
  const lines = readFileSync('tools/engine.sha256', 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+\*?/));
  assert.deepEqual(lines.map(([, f]) => f).sort(), readdirSync('vendor').filter(f => /\.(js|wasm)$/.test(f)).sort());
  for (const [sum, f] of lines) {
    const bytes = readFileSync(`vendor/${f}`), same = f.endsWith('.js') ? Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n')) : bytes;
    assert.equal(createHash('sha256').update(same).digest('hex'), sum, f);
  }
});
test('the local server survives an address it can\'t read', async () => {
  const server = await serve(path.resolve('.')), at = `http://127.0.0.1:${server.address().port}`;
  try { assert.equal((await fetch(`${at}/%`)).status, 400); assert.equal((await fetch(`${at}/`)).status, 200); assert.equal((await fetch(`${at}/none`)).status, 404); } finally { server.closeAllConnections(); server.close(); }
});
