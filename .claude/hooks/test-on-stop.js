// Stop hook: runs the tests when Claude finishes and anything they cover has changes that aren't pushed,
// committed or not.
// Exit 2 sends the failures back to Claude, once: if it stops again still failing, it may.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const run = (cmd, args) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });

if (JSON.parse(readFileSync(0, 'utf8')).stop_hook_active) process.exit(0);
const covered = ['--', 'src', 'test', 'tools', 'vendor', 'index.html', 'style.css', 'package.json'];
const uncommitted = run('git', ['status', '--porcelain', ...covered]);
// Against the branch's own upstream, or main for a branch not pushed yet. With neither, only uncommitted changes count.
const base = ['@{upstream}', 'origin/main'].find(ref => run('git', ['rev-parse', '--verify', '--quiet', ref]).status === 0);
const unpushed = base ? run('git', ['diff', '--name-only', `${base}...HEAD`, ...covered]) : { status: 0, stdout: '' };
if ([uncommitted, unpushed].every(r => r.status === 0 && !r.stdout.trim())) process.exit(0);

const tests = run(process.execPath, ['--test', '--test-reporter=dot', 'test/*.test.js']);
if (tests.status !== 0) {
  console.error(`npm test fails:\n${(tests.stdout + tests.stderr).slice(-6000)}`);
  process.exit(2);
}
