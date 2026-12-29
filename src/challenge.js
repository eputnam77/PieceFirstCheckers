// What the coach says about a move before it's played: whether to stop the
// player, what to ask, where to look (Give me a clue), and what's next.
// It never names the best move. Pure.
import { BLACK, isJump, isKing, other, rowOf } from './board.js';
import { WIN, entryOf } from './analysis.js';
import { gradeMove, hintsFor } from './coach.js';
import { CENTER, canBeJumped, homeRow, moveFacts, racers } from './explain.js';
import { badPoints, cap, num, onSquares, pieces } from './wording.js';

// After this many challenges in one turn the player's move stands.
export const MAX_CHALLENGES = 2;

// A move that hasn't been played, priced from the read of the position.
export function priceMove(an, id, audience) {
  const grade = gradeMove(an, id, audience);
  return grade && { id, move: grade.entry.move, grade, facts: moveFacts(an.board, grade.entry, grade.best) };
}
// Still winning easily either way: not worth stopping the game for.
export const shouldChallenge = check => !!check && check.grade.flagged && check.grade.win < 0.95;

// The habit (questions.js STEPS) that would have caught it, a guiding question, then a pointer.
export function diagnose({ id, facts }) {
  const find = t => facts.find(f => f.type === t), loses = find('loses'), missed = find('missed'), crown = find('letsCrown');
  if (loses && loses.worse) return { step: 'verify', ask: `If you play ${id}, what can they jump?`, point: `After ${id}, look at the ${loses.at.length === 1 ? 'square' : 'squares'} I've marked. What happens to your ${loses.at.length === 1 ? 'piece' : 'pieces'} there?`, show: loses.at };
  if (missed) return missed.shot
    ? { step: 'shot', ask: `Before you play ${id}: is there a piece you could offer, to jump back for more?`, point: `You can win ${pieces(missed.count)}. Look at the ${missed.at.length === 1 ? 'piece' : 'pieces'} I've marked: how could you get to jump ${missed.at.length === 1 ? 'it' : 'them'}?`, show: missed.at }
    : { step: 'jumps', ask: `Before you play ${id}: which jump takes the most, or leaves you safest?`, point: `Compare your jumps again. One of them wins ${pieces(missed.count)}.`, show: [] };
  if (crown) return { step: 'kings', ask: `If you play ${id}, how soon can they get a king?`, point: `After ${id}, a man of theirs can reach ${crown.at}. Can you keep it out?`, show: [crown.at] };
  return { step: 'plan', ask: `Before you play ${id}: what would they like to do next, and does this stop it?`, point: `${id} gives them an easier game. Look for a move that keeps your pieces together and leaves you more safe moves.`, show: [] };
}

// attempt: 1 asks a question, 2 points at the problem.
export function buildChallenge(check, attempt) {
  const d = diagnose(check);
  return attempt === 1 ? { step: d.step, text: d.ask, show: [] } : { step: d.step, text: d.point, show: d.show };
}

// After a second look that helped: what the first choice would have run into.
export function recoveredNote(first, played) {
  if (!shouldChallenge(first) || !played || shouldChallenge(played) || first.id === played.id) return '';
  const why = badPoints(first.facts, { hide: true })[0];
  return `Good second look. ${first.id} was a mistake${why ? `: ${why[0].toLowerCase()}${why.slice(1)}` : '.'}`;
}

export function openingAdvice({ ply, me }) {
  if (ply > 1) return '';
  return me === BLACK
    ? 'Your first move. 11-15 is the classic start: it heads for the center and keeps your king row guarded. Any move that isn\'t on the edge is fine.'
    : 'Your first move. Head for the center, squares 18 and 19, and leave the men on 30 and 32 at home: they guard your king row.';
}

// ------------------------------------------------------------------ a clue: where to look

const CLUES = 3; // always this many when possible, so the number says nothing

// Pieces worth a look, in board order, each with a fact. One has the best move;
// nothing says which. The rest have the coach's other good moves, then those that stand out.
export function clueFor({ board, me, analysis, audience }) {
  const movable = [...new Set(board.moves().map(m => m.from))], danger = new Set(canBeJumped(board, me));
  const fact = s => {
    const moves = board.moves().filter(m => m.from === s), most = Math.max(...moves.map(m => m.captures.length));
    if (most > 1) return [6, `can jump ${num(most)} at once`];
    if (most) return [5, 'can jump'];
    if (danger.has(s)) return [5, 'could be jumped'];
    if (moves.some(m => m.crowns)) return [5, 'can become a king'];
    if (isKing(board.at(s))) return [3, 'is a king, so it can also move back'];
    if (moves.some(m => CENTER.has(m.path[0]))) return [3, 'can go to the center'];
    if (rowOf(s) === homeRow(me)) return [1, 'guards your king row'];
    return [2, `can go to ${moves.map(m => m.path[0]).join(' or ')}`];
  };
  const good = hintsFor(analysis, audience).map(h => h.move.from);
  const rest = movable.map(s => [s, fact(s)]).sort((a, b) => b[1][0] - a[1][0] || a[0] - b[0]).map(([s]) => s);
  const chosen = [...new Set([...good, ...rest])].slice(0, CLUES).sort((a, b) => a - b);
  return { only: movable.length === 1, pieces: chosen.map(s => ({ at: s, name: `Your ${isKing(board.at(s)) ? 'king' : 'man'} on ${s}`, fact: fact(s)[1] })) };
}
export const clueIntro = clue => clue.only ? 'Only one of your pieces can move.' : clue.pieces.length < CLUES ? 'The best move is with one of these pieces.' : 'The best move is with one of these three pieces.';

// ------------------------------------------------------------------ what's next

// What to aim for in a position: { danger, plan }, in sentences that hold for any
// good move, so asking on your own turn doesn't give the move away.
export function whatsNext({ board, me, analysis, threat }) {
  const them = other(me), mine = board.count(me), theirs = board.count(them), diff = mine.total - theirs.total;
  const danger = canBeJumped(board, me), top = threat && threat.moves[0], now = analysis && analysis.moves[0];
  const watch = board.turn === me && board.moves().some(isJump) ? 'You have a jump, and jumps must be taken. If there\'s more than one, compare where each leaves you.'
    : danger.length ? `Watch out: they are ready to jump ${onSquares(danger)}. Protect it, move it, or make a bigger threat.`.replace('Protect it, move it', danger.length > 1 ? 'Protect them, move them' : 'Protect it, move it')
      : top && top.move.crowns ? `Watch out: their man on ${top.move.from} is about to become a king.`
        : top ? `Nothing of yours can be jumped right now. I expect their piece on ${top.move.from} to move next.` : '';
  const racer = racers(board, me)[0], foe = racers(board, them)[0], total = mine.total + theirs.total;
  const win = now ? now.score : 0;
  let plan;
  if (win > WIN) plan = 'You have a forced win. Go step by step: check every jump before you move.';
  else if (diff >= 1) plan = `You're ${num(diff)} ahead. Trade one for one when you safely can: the fewer pieces are left, the more your extra one counts.`;
  else if (diff <= -1) plan = theirs.total <= 4 && mine.kings ? 'You\'re behind. Head your king for a double corner (1 and 5, or 28 and 32): it\'s the hardest place to be trapped.' : 'You\'re behind. Avoid even trades, keep your king row guarded, and look for a shot.';
  else if (racer && foe && racer.rows < foe.rows && racer.rows <= 3) plan = `Your man on ${racer.at} is ${num(racer.rows)} ${racer.rows === 1 ? 'move' : 'moves'} from becoming a king. See if you can clear its way.`;
  else if (foe && foe.rows <= 2) plan = `Their man on ${foe.at} is close to your king row. Keep a guard in front of it.`;
  else if (mine.kings && !theirs.kings) plan = 'You have a king and they don\'t. Use it: attack their men from behind.';
  else if (total >= 18) plan = `Bring men to the center (14, 15, 18 and 19), move them in pairs, and keep ${me === BLACK ? '1 and 3' : '30 and 32'} at home for now.`;
  else plan = 'Keep your pieces together, count your safe moves, and make them run out first.';
  return { danger: watch, plan };
}
export { cap, entryOf };
