// Turns facts (explain.js) and grades (coach.js) into sentences. Pure.
import { isJump, isKing, landing, moveName } from './board.js';

export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export const join = xs => xs.length < 2 ? String(xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
const NUM = ['no', 'one', 'two', 'three', 'four', 'five'];
export const num = n => NUM[n] || String(n);
export const pieces = n => n === 1 ? 'a piece' : `${num(n)} pieces`;
// "your piece on 15", "your pieces on 15 and 18"
export const onSquares = (list, whose = 'your') => `${whose} ${list.length === 1 ? 'piece' : 'pieces'} on ${join(list)}`;
export const pieceAt = (board, s) => isKing(board.at(s)) ? 'king' : 'man';

// you: whether the learner is the one who moves. Good points, most important first.
export function goodPoints(facts, { you = true } = {}) {
  const your = you ? 'your' : 'their', their = you ? 'their' : 'your', out = [];
  const SAY = {
    ends: () => you ? 'Leaves them with no move. You win.' : 'Leaves you with no move. They win.',
    winning: () => 'Wins by force from here.',
    wins: f => f.shot ? `A shot: ${you ? 'you give' : 'they give'} up ${num(f.gave)} and take ${num(f.took)}.` : f.gave ? `Takes ${num(f.took)}, gives back ${num(f.gave)}.` : f.jump ? `Takes ${pieces(f.count)}, and nothing can jump back.` : `Wins ${pieces(f.count)}.`,
    crowns: () => 'Makes a king.',
    willCrown: () => `Gets ${your} next man to the king row.`,
    saves: f => f.moved ? `Moves the piece out of danger.` : `Protects ${onSquares(f.at, your)}.`,
    trade: f => `Trades ${num(f.count)} for ${num(f.count)}.`,
    center: () => 'Takes a center square.',
    supports: f => `Backs up ${onSquares(f.at, your)}.`,
    joins: () => `Keeps ${your} pieces together.`,
    forces: () => `Forces ${their} next move: jumps must be taken.`,
    kingActive: () => 'Brings the king into play.',
  };
  for (const type of Object.keys(SAY)) { const f = facts.find(f => f.type === type); if (f) out.push(SAY[type](f)); }
  // Losing a piece is never good news, whatever else the move does.
  return facts.some(f => (f.type === 'loses' && f.worse) || f.type === 'losing') ? [] : out;
}

export function badPoints(facts, { you = true, hide = false } = {}) {
  const out = [], find = t => facts.find(f => f.type === t);
  const loses = find('loses'), missed = find('missed'), crown = find('letsCrown'), home = find('leavesHome');
  if (find('losing')) out.push(you ? 'They can now win by force.' : 'You can now win by force.');
  if (loses && loses.worse) out.push(`Loses ${pieces(loses.count)}${loses.at.length ? `: the ${loses.at.length === 1 ? 'one' : 'ones'} on ${join(loses.at)}` : ''}${loses.reply && isJump(loses.reply) ? `, after ${moveName(loses.reply)}` : ''}.`);
  if (missed) out.push(hide ? `${you ? 'You' : 'They'} could have won ${pieces(missed.count)} here.` : `${you ? 'You' : 'They'} could have won ${pieces(missed.count)}${missed.shot ? ' with a shot: give one up first, then jump back' : ''}.`);
  if (crown && !loses) out.push(you ? `Lets them make a king on ${crown.at}.` : `Lets you make a king on ${crown.at}.`);
  if (!out.length && home) out.push(home.left <= 1 ? `Opens ${you ? 'your' : 'their'} king row: only ${num(home.left)} ${home.left === 1 ? 'man guards' : 'men guard'} it now.` : `Moves a guard off ${you ? 'your' : 'their'} king row.`);
  return out;
}

// What the coach says after a move. grade: coach.js. hideBest: the learner wants to look for the better move first.
export function feedback(grade, facts, { you = true, hideBest = false } = {}) {
  const lines = [], who = you ? 'You' : 'They';
  if (grade.key === 'only') return ['The only legal move.', ...goodPoints(facts, { you }).slice(0, 1)];
  if (['best', 'good'].includes(grade.key)) {
    const good = goodPoints(facts, { you });
    lines.push(...good.slice(0, 2));
    if (!good.length) lines.push(grade.win < 0.2 ? `${who}'re behind. This holds on best.` : facts.some(f => f.type === 'loses') ? 'Gives up the least.' : 'Gives nothing away.');
  } else {
    const bad = badPoints(facts, { you, hide: hideBest });
    lines.push(...(bad.length ? bad.slice(0, 2) : [`Loses nothing yet, but makes ${you ? 'their' : 'your'} game easier.`]));
  }
  if (!hideBest && grade.key !== 'best') lines.push(`${grade.key === 'good' ? 'Slightly better' : 'Better'}: ${moveName(grade.best.move)}.`);
  return lines;
}

// Why a move on show as one of the best is good. Always says something true.
export const whyMove = facts => goodPoints(facts)[0] || (facts.some(f => f.type === 'loses') ? 'Every move loses something. This loses the least.' : 'Keeps everything safe.');

// "You played 11-15.", "The AI jumped 22x15x8, taking two."
export function movePhrase(who, move) {
  const n = move.captures.length;
  return `${who} ${n ? `jumped ${moveName(move)}, taking ${num(n)}` : `played ${moveName(move)}`}${move.crowns ? ', and got a king' : ''}.`;
}
export const spoken = text => text.replace(/\b(\d{1,2})((?:[-x]\d{1,2})+)\b/g, (m, a, rest) => a + rest.replace(/-/g, ' to ').replace(/x/g, ' jumps to '));
export { landing };
