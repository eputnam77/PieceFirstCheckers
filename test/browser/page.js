// Opens the built page in a real browser and plays it: what the node tests can't see.
//   npm run test:page                     builds dist/ first
//   node test/browser/page.js [folder]    needs Chrome or Edge; CHROME=<path> names one
// No packages: it talks to the browser over its own debugging protocol. Each check
// has a server, so a storage, of its own, and they run side by side.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { serve } from '../../tools/serve.js';

const folder = path.resolve(process.argv[2] || 'dist'), KEY = 'pieceFirstCheckers.v1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 20000) => {
  for (const end = Date.now() + ms; ;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`Timed out: ${what}`); await sleep(100); }
};
const browserFile = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f => f && existsSync(f));
if (!browserFile) { console.error('No Chrome or Edge found. Set CHROME to its path.'); process.exit(1); }

const temp = mkdtempSync(path.join(tmpdir(), 'pfc-page-')), portFile = path.join(temp, 'DevToolsActivePort');
// CI machines often forbid the browser's own sandbox. Only our own page is opened.
const browser = spawn(browserFile, ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${temp}`, ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });

// Runs before the page's own scripts: notes blocked files, what is exported, and can make the engine fail.
const BEFORE = `window.blocked = []; document.addEventListener('securitypolicyviolation', e => blocked.push(e.violatedDirective + ' ' + e.blockedURI));
  const make = URL.createObjectURL; URL.createObjectURL = b => { window.exported = b.text(); return make.call(URL, b); };
  const Real = Worker; window.Worker = class extends Real { postMessage(m) { if (window.engineFails) setTimeout(() => this.onmessage({ data: { id: m.id, error: 'test failure' } })); else super.postMessage(m); } };`;

async function openPage(before = '') {
  const port = readFileSync(portFile, 'utf8').split('\n')[0], server = await serve(folder), url = `http://127.0.0.1:${server.address().port}/`;
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  const waiting = new Map(), errors = []; let id = 0;
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => Promise.race([new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }),
    sleep(15000).then(() => { throw new Error(`The page didn't answer: ${method} ${params.expression || ''}`); })]);
  for (const d of ['Runtime', 'Page', 'DOM']) await send(`${d}.enable`);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE + before });
  const page = {
    errors, send,
    async run(expression) {
      const { result: r, error } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (error || r.exceptionDetails) throw new Error(`${expression}: ${error?.message || r.exceptionDetails.exception?.description}`);
      return r.result.value;
    },
    async load() {
      await page.run('window.leaving = true').catch(() => {});
      await send('Page.navigate', { url });
      errors.length = 0;
      await until('the page to start', async () => {
        if (await page.run('!window.leaving && !!window.checkers').catch(() => false)) return true;
        if (errors.length) throw new Error(`The page didn't start: ${errors.join('; ')}`);
        return false;
      });
    },
    text: id => page.run(`document.getElementById('${id}').textContent`),
    click: css => page.run(`document.querySelector('${css}').click()`),
    // A move by its squares, the way a player taps it.
    move: (...squares) => page.run(squares.map(s => `checkers.square(${s});`).join('')),
    depth: () => page.run('checkers.game.node.depth'),
    pieces: () => page.run('document.querySelector(".l-pieces").childElementCount'),
    async clean() {
      assert.deepEqual(errors, []); assert.deepEqual(await page.run('blocked'), []); assert.deepEqual(await page.run('checkers.log.entries'), []);
    },
  };
  await page.load();
  return page;
}

const checks = {
  async 'a game is played, graded, saved and restored'() {
    const p = await openPage(); assert.equal(await p.pieces(), 24);
    await p.click('#btnNew'); await p.run('document.querySelector("[name=color][value=\\"1\\"]").checked = true'); await p.click('#newGameDlg button.primary');
    await until('the dialog to close', () => p.run('!document.getElementById("newGameDlg").open'));
    await p.move(11, 15); await until('the AI to reply', async () => await p.depth() >= 2);
    await until('a grade', () => p.run('!!document.querySelector("#feedback .pill:not(.pending)")'));
    const key = await p.run('checkers.game.node.board.key'); await p.load();
    assert.equal(await p.run('checkers.game.node.board.key'), key); await p.clean();
  },
  async 'looking back through a finished game leaves the level alone'() {
    const p = await openPage();
    await p.run(`checkers.change('guide', 'off'); checkers.newGame({ human: 1, level: 2 }); checkers.load('[FEN "B:W18:BK14,K1"]')`);
    await p.move(14, 23); assert.equal(await p.run('checkers.settings.level'), 3);
    for (let i = 0; i < 3; i++) { await p.click('[data-nav=prev]'); await p.click('[data-nav=next]'); }
    await p.load(); await p.click('[data-nav=prev]'); await p.click('[data-nav=next]');
    assert.equal(await p.run('checkers.settings.level'), 3);
    // Taken back and won again: still the first result.
    await p.click('#btnUndo'); await p.move(14, 23); assert.ok(await p.run('!!checkers.over')); assert.equal(await p.run('checkers.settings.level'), 3);
    await p.clean();
  },
  async 'damaged data doesn\'t stop the page from starting'() {
    const p = await openPage();
    // The page saves over it unless the damage is done as it opens.
    for (const [bad, note] of [['{"settings":{"folds":null,"level":"x"}}', false], ['{"game":{"fen":"bad"}}', true], ['nonsense', true]]) {
      const { result: { identifier } } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('${KEY}', ${JSON.stringify(bad)})` });
      await p.load(); assert.equal(await p.pieces(), 24); assert.equal(await p.run('!document.getElementById("saveNote").hidden'), note);
      if (note) assert.equal(await p.run(`localStorage.getItem('${KEY}.damaged')`), bad);
      await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
    assert.deepEqual(p.errors, []);
  },
  async 'a game is exported and loaded again'() {
    const p = await openPage(); await p.run(`checkers.newGame({ human: 0 })`);
    for (const m of [[11, 15], [23, 19], [8, 11]]) await p.move(...m);
    const key = await p.run('checkers.game.node.board.key'); await p.click('#btnExport');
    const file = path.join(temp, 'game.pdn'); writeFileSync(file, await p.run('exported'));
    await p.run('checkers.newGame({ human: 0 })'); assert.equal(await p.depth(), 0);
    const { result: { root } } = await p.send('DOM.getDocument'), { result: { nodeId } } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#fileInput' });
    await p.send('DOM.setFileInputFiles', { nodeId, files: [file] });
    await until('the game to load', async () => await p.depth() === 3); assert.equal(await p.run('checkers.game.node.board.key'), key); await p.clean();
  },
  async 'without an engine the page says so, and still answers'() {
    const p = await openPage('window.engineFails = true;');
    await until('the message', async () => /engine couldn't start/.test(await p.text('message')));
    assert.ok((await p.run('checkers.log.report()')).includes('test failure'));
    await p.run(`checkers.newGame({ human: 0 })`); await p.move(11, 15); assert.equal(await p.depth(), 1); assert.deepEqual(p.errors, []);
  },
};

let failed = 0;
try {
  await until('the browser to start', () => existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n'));
  await Promise.all(Object.entries(checks).map(async ([name, check]) => {
    try { await check(); console.log(`✔ ${name}`); } catch (err) { failed++; console.error(`✖ ${name}\n  ${err.stack}`); }
  }));
} catch (err) { failed++; console.error(err); } finally {
  const gone = new Promise(r => browser.once('exit', r)); browser.kill(); await Promise.race([gone, sleep(3000)]);
  try { rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still in use: the system clears it */ }
}
process.exit(failed ? 1 : 0);
