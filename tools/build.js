// Makes dist/: the site as published. There is nothing to compile: the scripts,
// styles and engine are copied into a folder named after their content, so a new
// version never mixes with files a browser has kept from an old one.
//   node tools/build.js [folder]
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARKER = '.piecefirst-checkers-build';

export function build(out = path.join(ROOT, 'dist')) {
  // Only ever empties a folder this script made.
  if (existsSync(out) && readdirSync(out).length && !existsSync(path.join(out, MARKER))) throw new Error(`${out} has files this build didn't make. Choose an empty folder.`);
  rmSync(out, { recursive: true, force: true });
  const files = ['style.css', ...['src', 'vendor'].flatMap(d => readdirSync(path.join(ROOT, d)).map(f => `${d}/${f}`))].sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(path.join(ROOT, f)));
  const dir = `v/${hash.digest('hex').slice(0, 12)}`;
  for (const f of files) { mkdirSync(path.dirname(path.join(out, dir, f)), { recursive: true }); cpSync(path.join(ROOT, f), path.join(out, dir, f)); }
  for (const f of ['icon.svg', 'social.png', 'LICENSE', 'THIRD_PARTY_NOTICES.txt']) cpSync(path.join(ROOT, f), path.join(out, f));
  let page = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const [from, to] of [['href="style.css"', `href="${dir}/style.css"`], ['src="src/app.js"', `src="${dir}/src/app.js"`]]) {
    if (!page.includes(from)) throw new Error(`index.html no longer has ${from}`);
    page = page.replace(from, to);
  }
  writeFileSync(path.join(out, 'index.html'), page);
  writeFileSync(path.join(out, '.nojekyll'), '');
  writeFileSync(path.join(out, MARKER), '');
  return dir;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(`Built ${build(process.argv[2] && path.resolve(process.argv[2]))}`);
