// Reading a position: every legal move gets its own search, all to the same
// depth, so any two moves can be compared fairly. The coach's hints, warnings
// and grades all come from this one list, so they can't disagree.
// Pure but for the `search` it is given; testable in node with the real engine.
//
// search({ board, history, depth, ms }) -> { score, depth, from, to, done } for the side to move:
// score in hundredths of an advantage (a man is about 170), above WIN when proven.
import { DRAW_PLIES, landing, moveId } from './board.js';

export const WIN = 2000, WON = 4000;

// The engine's scores as a chance of winning (its network was trained on this scale).
export const winChance = score => score > WIN ? 1 : score < -WIN ? 0 : 1 / (1 + Math.exp(-score / 120));

// How often a position has been on the board. history: the boards before it, oldest first.
const timesSeen = (board, history) => history.filter(b => b.key === board.key).length;
export const isDrawn = (board, history) => board.quiet >= DRAW_PLIES || timesSeen(board, history) >= 2;

// The engine names a move by its first step: the whole move it means. When a
// jump can go on in several ways, the one that takes most.
const wholeMove = (board, { from, to }) => board.moves().filter(m => m.from === from && m.path[0] === to)
  .sort((a, b) => b.captures.length - a.captures.length)[0] || null;

const FALLBACK = [5, 3];
const LINE_DEPTH = 9, LINE_MIN = 6, LINE_MAX = 14;
// How play is expected to go after `move`: at least LINE_MIN plies, and on
// until nobody has a jump, so counting pieces at its end is fair.
async function lineAfter(board, move, reply, history, search) {
  const line = [move];
  let b = board.play(move), past = [...history, board], next = reply;
  while (line.length < LINE_MAX && b.moves().length && !isDrawn(b, past)) {
    if (line.length >= LINE_MIN && !b.moves()[0].captures.length) break;
    if (!next) {
      const r = b.moves().length === 1 ? null : await search({ board: b, history: past, depth: LINE_DEPTH, ms: 150 });
      if (r === undefined) return line;
      next = r ? wholeMove(b, r) : b.moves()[0];
    }
    if (!next) break;
    line.push(next);
    past = [...past, b];
    b = b.play(next);
    next = null;
  }
  return line;
}

// { board, moves: [{ move, id, score, win, reply, line }] best first, depth, score, win, complete }
// score and win are for the side to move. null when stopped.
// depths: the rounds, each deeper; a round that runs out of time is dropped whole.
// If even the first does, shallower ones are tried. complete: false when none was finished, so
// moves were read to different depths and mustn't be compared to judge one.
export async function analyze({ board, history = [], search, depths = [7, 11, 15], ms = 2500, lines = true, stopped = () => false, onRound = () => {}, now = () => performance.now() }) {
  const legal = board.moves(), start = now();
  if (!legal.length) return { board, moves: [], depth: 0, score: -WON, win: 0, complete: true };
  let result = null;
  let rounds = [...depths], tooSlow = false;
  while (rounds.length) {
    const depth = rounds.shift();
    const left = ms - (now() - start);
    if (result && result.complete && left < ms * 0.1) break;
    const reads = await Promise.all(legal.map(async move => {
      const after = board.play(move), id = moveId(move);
      if (!after.moves().length) return { move, id, score: WON, reply: null, done: true };
      if (isDrawn(after, [...history, board])) return { move, id, score: 0, reply: null, done: true, draw: true };
      const r = await search({ board: after, history: [...history, board], depth, ms: result && result.complete ? left : Math.max(left, 1000) });
      return r && { move, id, score: -r.score, reply: wholeMove(after, r), done: r.done };
    }));
    if (stopped() || reads.some(r => !r)) return null;
    const complete = reads.every(r => r.done);
    if (!complete) {
      if (result && result.complete) break;
      tooSlow = true;
      rounds = FALLBACK.filter(d => d < depth);
      if (result) continue;
    } else if (tooSlow) rounds = [];
    // A tie keeps the order of the round before, so the first choice doesn't flicker.
    const was = result ? result.moves.map(m => m.id) : reads.map(r => r.id);
    const moves = reads.map(r => ({ ...r, win: winChance(r.score), line: null })).sort((a, b) => b.score - a.score || was.indexOf(a.id) - was.indexOf(b.id));
    result = { board, moves, depth, score: moves[0].score, win: moves[0].win, complete };
    onRound(result);
  }
  if (lines) {
    const all = await Promise.all(result.moves.map(m => lineAfter(board, m.move, m.reply, history, search)));
    if (stopped()) return null;
    result = { ...result, moves: result.moves.map((m, i) => ({ ...m, line: all[i] })) };
  }
  return result;
}

export const entryOf = (an, id) => an && an.moves.find(m => m.id === id) || null;
export { landing };
