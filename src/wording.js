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
    ends: () => you ? 'It leaves them with no move, and that wins the game.' : 'It leaves you with no move, and that wins the game.',
    winning: () => 'It wins by force from here.',
    wins: f => f.shot ? `It's a shot: ${you ? 'you give' : 'they give'} up ${num(f.gave)} and take ${num(f.took)}.` : f.gave ? `It takes ${num(f.took)} and gives back ${num(f.gave)}.` : f.jump ? `It takes ${pieces(f.count)}, and nothing can jump back.` : `It wins ${pieces(f.count)}.`,
    crowns: () => 'It makes a king.',
    willCrown: () => `It gets ${your} next man to the king row.`,
    saves: f => f.moved ? `It takes the piece out of danger.` : `It protects ${onSquares(f.at, your)}.`,
    trade: f => `It trades ${num(f.count)} for ${num(f.count)}.`,
    center: () => 'It takes a center square, where a piece has the most choices.',
    supports: f => `It backs up ${onSquares(f.at, your)}, so ${f.at.length === 1 ? 'it' : 'they'} can't be jumped from the front.`,
    joins: () => `It keeps ${your} pieces together.`,
    forces: () => `It forces ${their} next move: jumps must be taken.`,
    kingActive: () => 'It brings the king into play.',
  };
  for (const type of Object.keys(SAY)) { const f = facts.find(f => f.type === type); if (f) out.push(SAY[type](f)); }
  // Losing a piece is never good news, whatever else the move does.
  return facts.some(f => (f.type === 'loses' && f.worse) || f.type === 'losing') ? [] : out;
}

export function badPoints(facts, { you = true, hide = false } = {}) {
  const out = [], find = t => facts.find(f => f.type === t);
  const loses = find('loses'), missed = find('missed'), crown = find('letsCrown'), home = find('leavesHome');
  if (find('losing')) out.push(you ? 'They can now win by force.' : 'You can now win by force.');
  if (loses && loses.worse) out.push(`It loses ${pieces(loses.count)}${loses.at.length ? `: the ${loses.at.length === 1 ? 'one' : 'ones'} on ${join(loses.at)}` : ''}${loses.reply && isJump(loses.reply) ? `, after ${moveName(loses.reply)}` : ''}.`);
  if (missed) out.push(hide ? `${you ? 'You' : 'They'} could have won ${pieces(missed.count)} here.` : `${you ? 'You' : 'They'} could have won ${pieces(missed.count)}${missed.shot ? ' with a shot: give one up first, then jump back' : ''}.`);
  if (crown && !loses) out.push(you ? `It lets them make a king on ${crown.at}.` : `It lets you make a king on ${crown.at}.`);
  if (!out.length && home) out.push(home.left <= 1 ? `It opens ${you ? 'your' : 'their'} king row: only ${num(home.left)} ${home.left === 1 ? 'man guards' : 'men guard'} it now.` : `It moves a guard off ${you ? 'your' : 'their'} king row.`);
  return out;
}

// What the coach says after a move. grade: coach.js. hideBest: the learner wants to look for the better move first.
export function feedback(grade, facts, { you = true, hideBest = false } = {}) {
  const lines = [], who = you ? 'You' : 'They';
  if (grade.key === 'only') return ['It was the only legal move.', ...goodPoints(facts, { you }).slice(0, 1)];
  if (['best', 'good'].includes(grade.key)) {
    const good = goodPoints(facts, { you });
    lines.push(...good.slice(0, 2));
    if (!good.length) lines.push(grade.win < 0.2 ? `${who} are behind, and this holds on best.` : facts.some(f => f.type === 'loses') ? 'It gives up the least.' : 'A sound move: it gives nothing away.');
  } else {
    const bad = badPoints(facts, { you, hide: hideBest });
    lines.push(...(bad.length ? bad.slice(0, 2) : [`Nothing is lost at once, but it gives ${you ? 'them' : 'you'} an easier game than it had to.`]));
  }
  if (!hideBest && grade.key !== 'best') lines.push(`${grade.key === 'good' ? 'Slightly better' : 'Better'}: ${moveName(grade.best.move)}.`);
  return lines;
}

// Why a move on show as one of the best is good. Always says something true.
export const whyMove = facts => goodPoints(facts)[0] || (facts.some(f => f.type === 'loses') ? 'Every move loses something here. This loses the least.' : 'It keeps everything safe.');

// "You played 11-15.", "The AI jumped 22x15x8, taking two."
export function movePhrase(who, move) {
  const n = move.captures.length;
  return `${who} ${n ? `jumped ${moveName(move)}, taking ${num(n)}` : `played ${moveName(move)}`}${move.crowns ? ', and got a king' : ''}.`;
}
export const spoken = text => text.replace(/\b(\d{1,2})((?:[-x]\d{1,2})+)\b/g, (m, a, rest) => a + rest.replace(/-/g, ' to ').replace(/x/g, ' jumps to '));
export { landing };
