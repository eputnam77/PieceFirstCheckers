// Plays AI levels against each other, to check that each is stronger than the one below.
//   node tools/levels.js [seconds] [pairs...]      e.g. node tools/levels.js 50 0-1 1-2
//   node tools/levels.js play 50 6 7 2             one pair, with openings from seed 2
// Each pair runs in its own process, a few at a time. Openings are three random moves, each played from both sides.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { analyze } from '../src/analysis.js';
import { chooseMove, LEVELS, levelSearch } from '../src/coach.js';
import { Game } from '../src/game.js';
import { nodeEngine } from '../test/engine.js';

const self = fileURLToPath(import.meta.url), [mode, ...rest] = process.argv.slice(2);
if (mode === 'play') {
  const [seconds, lo, hi, start = 1] = rest.map(Number), end = Date.now() + seconds * 1000, engines = [await nodeEngine(), await nodeEngine()];
  let seed = start * 7919 + lo * 100 + hi, win = 0, draw = 0, loss = 0;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  while (Date.now() < end) {
    const opening = [];
    { const g = new Game(); for (let i = 0; i < 3; i++) { const l = g.node.board.moves(), m = l[Math.floor(random() * l.length)]; opening.push(m); g.play(m); } }
    for (const hiSide of [1, 2]) {
      const g = new Game(); opening.forEach(m => g.play(m));
      while (!g.result() && g.node.depth < 200) {
        const { board } = g.node, high = board.turn === hiSide, level = LEVELS[high ? hi : lo];
        g.play(chooseMove(await analyze({ board, history: g.history(), search: engines[+high], ...levelSearch(level) }), level, random));
      }
      const r = g.result(); if (!r || !r.winner) draw++; else if (r.winner === hiSide) win++; else loss++;
    }
  }
  console.log(`${LEVELS[hi].name.padEnd(9)} against ${LEVELS[lo].name.padEnd(9)} won ${win}, drew ${draw}, lost ${loss}  (${Math.round(100 * (win + draw / 2) / (win + draw + loss))}%)`);
} else {
  const seconds = +mode || 50, pairs = rest.length ? rest : LEVELS.slice(1).map((_, i) => `${i}-${i + 1}`);
  const next = async () => { for (let p; (p = pairs.shift());) await new Promise(done => spawn(process.execPath, [self, 'play', seconds, ...p.split('-')], { stdio: 'inherit' }).on('exit', done)); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() - 2)) }, next));
}
