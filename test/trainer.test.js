import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/analysis.js';
import { BLACK, Board, findMove, moveId } from '../src/board.js';
import { buildChallenge, clueFor, clueIntro, diagnose, priceMove, shouldChallenge, whatsNext } from '../src/challenge.js';
import { Game } from '../src/game.js';
import { trainerHtml } from '../src/panel.js';
import { buildQuestion, gradeAnswer, gradeVerify, pickQuestions, afterQuestion } from '../src/questions.js';
import { safeStorage } from '../src/storage.js';
import { createTrainer } from '../src/trainer.js';
import { reviewOf, trainingStore } from '../src/training.js';
import { nodeEngine } from './engine.js';

const search = await nodeEngine();
const read = board => analyze({ board, search, depths: [7, 11], ms: 20000 });
const SHOT = 'B:W12,13,15,17,19,20,23:B6,7,8,9,10,21,24';
const ctxFor = async (fen, me = BLACK) => { const board = Board.fromFen(fen), p = board.passed(); return { board, me, analysis: await read(board), threat: p.moves().length ? await read(p) : null, ply: 20, audience: 'beginner' }; };

// A trainer on a real game, with time under the test's control.
async function table(fen, { guide = 'every', random = () => 0.5 } = {}) {
  const game = new Game(Board.fromFen(fen)), timers = [], said = [], played = [], flashes = [];
  game.root.depth = 10;
  let store = trainingStore(safeStorage(() => null));
  const t = createTrainer({ node: () => game.node, human: () => BLACK, guide: () => guide, audience: () => 'beginner', gameId: () => 'g1', store,
    active: () => game.node.board.turn === BLACK, play: m => { played.push(moveId(m)); game.play(m); t.sync(); }, announce: x => said.push(x), hush() {}, flash: x => flashes.push(x), render() {} },
  { random, now: () => 1, later: (f, ms) => { const x = { f, ms }; timers.push(x); return x; }, cancel: x => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); } });
  const run = ms => { for (const x of timers.filter(x => x.ms <= ms)) { timers.splice(timers.indexOf(x), 1); x.f(); } };
  const feed = async () => { const n = game.node; n.analysis = await read(n.board); n.threat = await read(n.board.passed()); t.onRead(); };
  return { game, t, run, feed, said, played, store, flashes };
}

test('a serious mistake is challenged, twice at most, without naming the best move', async () => {
  const { t, feed, run, played, game, store } = await table(SHOT, { guide: 'stop' });
  t.sync(); await feed();
  const an = game.node.analysis, best = an.moves[0].id, bad = an.moves.at(-1);
  assert.ok(shouldChallenge(priceMove(an, bad.id, 'beginner')));
  t.propose(bad.move); assert.equal(t.turn.stage, 'challenged'); assert.ok(!t.turn.challenge.text.includes(best));
  t.propose(bad.move); assert.equal(t.turn.stage, 'challenged'); assert.ok(!t.turn.challenge.text.includes(best));
  t.propose(bad.move); assert.equal(t.turn.stage, 'playing');
  run(0); assert.deepEqual(played, [bad.id]);
  assert.equal(store.rows.length, 1); assert.ok(store.rows[0].missed);
  assert.equal(reviewOf(store.rows, 'g1').mistakes, 1);
});
test('the player can always play it anyway, and a second look is noticed', async () => {
  const a = await table(SHOT, { guide: 'stop' }); a.t.sync(); await a.feed();
  a.t.propose(a.game.node.analysis.moves.at(-1).move); a.t.act({ type: 'INSISTED' }); a.run(0); assert.equal(a.played.length, 1);
  const b = await table(SHOT, { guide: 'stop' }); b.t.sync(); await b.feed();
  b.t.propose(b.game.node.analysis.moves.at(-1).move); b.t.propose(b.game.node.analysis.moves[0].move); b.run(0);
  assert.match(b.t.notesFor(b.game.node)[0], /Good second look/);
});
test('a proposal made before the read is in waits for it', async () => {
  const { t, feed, run, played, game } = await table(SHOT); t.sync();
  t.propose(findMove(game.node.board, '7-11')); assert.ok(['checking', 'after'].includes(t.turn.stage)); assert.equal(played.length, 0);
  await feed(); run(0); assert.deepEqual(played, ['7-11']);
});
test('questions are asked, answered on the board, and can be skipped', async () => {
  const { t, feed } = await table(SHOT, { random: () => 0.01 }); t.sync(); await feed();
  for (let i = 0; i < 4 && t.turn.stage === 'asking'; i++) { assert.ok(trainerHtml(t, { ply: 10, me: BLACK }).includes('Skip')); t.act({ type: 'SKIPPED' }); }
  assert.equal(t.turn.stage, 'choosing');
});
test('a clue asked for early arrives with the read, and has the best move\'s piece in it', async () => {
  const { t, feed, game } = await table(SHOT, { guide: 'stop' }); t.sync(); t.askWhere();
  assert.ok(t.waitingForClue); assert.equal(t.turn.clue, null);
  await feed();
  const { clue } = t.turn; assert.equal(clue.pieces.length, 3);
  assert.ok(clue.pieces.some(p => p.at === game.node.analysis.moves[0].move.from));
  assert.ok(!clueIntro(clue).includes(game.node.analysis.moves[0].id));
});
test('safety and jumps are judged by the rules alone', async () => {
  const ctx = await ctxFor('B:W19,28,32:B15,1,2'), q = buildQuestion('safety', ctx);
  assert.deepEqual(q.targets, [15]);
  assert.equal(gradeAnswer(q, { items: [15] }).result, 'right'); assert.equal(gradeAnswer(q, { none: true }).result, 'wrong');
  assert.equal(gradeAnswer(q, { items: [1] }).result, 'wrong'); assert.equal(gradeAnswer(q, { items: [15, 1] }).result, 'partial');
  const j = buildQuestion('jumps', { board: Board.fromFen('B:W15,24:B11,1'), me: BLACK });
  assert.deepEqual(j.targets, [11]);
});
test('a shot question knows the shot, and never says where it is', async () => {
  const ctx = await ctxFor(SHOT), q = buildQuestion('shot', ctx), no = gradeAnswer(q, { value: 'no' });
  assert.equal(q.answer, true); assert.equal(no.result, 'wrong'); assert.ok(!/\d/.test(no.text));
});
test('a wrong prediction needs proof: only a piece that can\'t move is wrong', async () => {
  const ctx = await ctxFor('B:W21,22,23,24,25,26:B1,2,3,9,10,11'), m = ctx.analysis.moves[0], after = ctx.board.play(m.move), q = afterQuestion('verify', { id: m.id, board: ctx.board, move: m.move });
  if (!q) return;
  assert.equal(gradeVerify(q, { items: [m.reply.from] }, after, m).result, 'right');
  const can = new Set(after.moves().map(x => x.from)), stuck = after.pieces(after.turn).find(s => !can.has(s)), other = [...can].find(s => s !== m.reply.from);
  if (stuck) assert.equal(gradeVerify(q, { items: [stuck] }, after, m).result, 'wrong');
  if (other) assert.equal(gradeVerify(q, { items: [other] }, after, m).result, 'advice');
});
test('nothing said before the move gives away the best move, over many positions', async () => {
  let b = Board.start(), seed = 9, checked = 0; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let ply = 0; ply < 44 && b.moves().length; ply++) {
    const an = await read(b), p = b.passed(), ctx = { board: b, me: b.turn, analysis: an, threat: p.moves().length ? await analyze({ board: p, search, depths: [7], lines: false, ms: 9000 }) : null, ply, audience: 'beginner' };
    if (an.moves.length > 1) {
      const best = an.moves[0].id, next = whatsNext(ctx), texts = [next.danger, next.plan, JSON.stringify(clueFor(ctx))];
      for (const q of pickQuestions(ctx, { random }).questions) {
        texts.push(q.text, q.help || '');
        for (const a of [{ none: true, value: 'no' }, { items: [1], value: 'yes' }, { items: q.targets || [], value: 'me' }]) texts.push(gradeAnswer(q, a).text);
      }
      for (const m of an.moves) { const c = priceMove(an, m.id, 'beginner'); if (c.grade.flagged) { checked++; texts.push(buildChallenge(c, 1).text, buildChallenge(c, 2).text); assert.ok(diagnose(c).step); } }
      for (const t of texts) assert.ok(typeof t === 'string' && !/undefined|NaN|null/.test(t), t);
      for (const t of texts) assert.ok(!new RegExp(`\\b${best}\\b`).test(t), `${best}: ${t}`);
    }
    b = b.play(an.moves[Math.floor(random() * Math.min(3, an.moves.length))].move);
  }
  assert.ok(checked > 10);
});
test('damaged memory is dropped, not fatal', () => {
  const s = safeStorage(() => null); s.setItem('pieceFirstCheckers.training.v1', '[{"id":3},null,{"id":"a","game":"g","at":1,"answers":[]}]');
  assert.equal(trainingStore(s).rows.length, 1);
});
test('a move that couldn\'t be checked is played, and the comment says so', async () => {
  const slow = await table(SHOT, { guide: 'stop' }); slow.t.sync(); slow.t.propose(findMove(slow.game.node.board, '7-11'));
  slow.run(15000); slow.run(0); assert.deepEqual(slow.played, ['7-11']); assert.match(slow.t.notesFor(slow.game.node)[0], /ran out of time/);
  const unread = await table(SHOT, { guide: 'stop' }); unread.t.sync(); unread.game.node.unread = true; unread.t.onRead();
  unread.t.askWhere(); assert.ok(!unread.t.waitingForClue); assert.equal(unread.flashes.length, 1);
  unread.t.propose(findMove(unread.game.node.board, '7-11')); unread.run(0); assert.match(unread.t.notesFor(unread.game.node)[0], /couldn't read/);
  const chosen = await table(SHOT, { guide: 'stop' }); chosen.t.sync(); chosen.t.propose(findMove(chosen.game.node.board, '7-11'));
  chosen.t.act({ type: 'INSISTED' }); chosen.run(0); assert.equal(chosen.t.notesFor(chosen.game.node).length, 0);
});
