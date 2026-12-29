// The questions the coach asks before a move (turn.js runs them): what to ask
// in a position, and how to judge the answer. Pure.
//
// An answer is "wrong" only when the rules or a read prove it. Where the coach
// only has an opinion the result is "advice". Nothing said here names the best move.
//
// Answers: { none: true }, { items } (squares) or { value } (a choice).
import { isJump, landing, other, pieceColor } from './board.js';
import { WIN, entryOf } from './analysis.js';
import { canBeJumped, outcome, racers } from './explain.js';
import { cap, join, num, onSquares } from './wording.js';

// The habits the questions teach. habit: words to remember during a game.
export const STEPS = {
  safety: { name: 'Safety', habit: 'Before anything else, ask which of your pieces they could jump.' },
  jumps: { name: 'Your jumps', habit: 'Check every piece for a jump first: if you have one, you must take it.' },
  shot: { name: 'Shots', habit: 'Look for a piece you can give up to jump back for more.' },
  plan: { name: 'Their plan', habit: 'Ask what they would play if it were their turn again.' },
  kings: { name: 'The king row', habit: 'Keep an eye on who gets a king first, and on the men guarding your king row.' },
  count: { name: 'Who\'s ahead', habit: 'Every few moves, judge who is ahead: ahead, trade pieces; behind, avoid even trades.' },
  verify: { name: 'Their answer', habit: 'Before you play a move, picture their answer, and check every jump it allows.' },
  purpose: { name: 'Your reason', habit: 'Give every move a job before you play it.' },
};
const ORDER = ['jumps', 'safety', 'shot', 'plan', 'kings', 'count'];

const mustJump = board => board.moves().some(isJump);
// Whether the best line wins a piece by offering one first.
const shotIn = ({ board, analysis }) => {
  const best = analysis && analysis.moves[0];
  if (!best || !best.line || mustJump(board)) return false;
  return outcome(board, best.line).net >= 1;
};

const builders = {
  jumps: ({ board, me }) => ({
    input: 'squares', color: me, none: 'None of them', targets: [...new Set(board.moves().filter(isJump).map(m => m.from))],
    text: 'Can any of your pieces jump right now?', help: 'Tap each piece that can. A jump goes over a piece beside it to the empty square right behind.',
  }),
  safety: ({ board, me }) => board.passed().moves().length ? {
    input: 'squares', color: me, none: 'None, they\'re safe', targets: canBeJumped(board, me),
    text: 'If it were their turn right now, which of your pieces could they jump?', help: 'Look for a piece of yours with an enemy on one side and an empty square right behind it. Tap each one.',
  } : null,
  shot: ctx => ctx.analysis && ctx.analysis.moves[0].line && !mustJump(ctx.board) ? {
    input: 'choice', answer: shotIn(ctx), text: 'Can you win a piece by force this turn?',
    help: 'They must jump when they can. Is there a piece you could offer, so that you jump back for more?',
    choices: [{ value: 'yes', label: 'Yes, I see a way' }, { value: 'no', label: 'No, not now' }],
  } : null,
  plan: ({ board, me, threat }) => {
    const top = threat && threat.moves[0];
    if (!top || mustJump(board)) return null;
    const near = threat.moves.filter(m => top.win - m.win < 0.02);
    return { input: 'square', color: other(me), none: 'Nothing worrying', targets: [...new Set(near.map(m => m.move.from))], top: top.move,
      jump: isJump(top.move), crowns: top.move.crowns,
      text: 'If you skipped this turn, which piece would they move?', help: 'Think about what they want: a jump, a king, or a better square. Tap one of their pieces. Nothing is played.' };
  },
  kings: ({ board, me }) => {
    const list = racers(board, other(me));
    if (!list.length || list[0].rows > 4) return null;
    return { input: 'square', color: other(me), none: null, targets: list.filter(r => r.rows === list[0].rows).map(r => r.at), rows: Object.fromEntries(list.map(r => [r.at, r.rows])),
      text: 'Which of their men is closest to becoming a king?', help: 'Count the rows it still has to cross. Tap it.' };
  },
  count: ({ board, me, analysis, ply }) => analysis && ply >= 8 ? {
    input: 'choice', hidesScore: true, win: analysis.win, mine: board.count(me), theirs: board.count(other(me)),
    text: 'Who do you think is ahead?', help: 'Count the pieces first, then the kings. If they\'re equal, whose pieces have more safe moves?',
    choices: [{ value: 'me', label: 'I am' }, { value: 'even', label: 'It\'s even' }, { value: 'them', label: 'They are' }],
  } : null,
};

// ctx: { board, me, analysis, threat, ply, audience }. threat: the read with the other side to move.
export function buildQuestion(step, ctx) {
  const q = builders[step](ctx);
  return q && { step, ...q };
}

// Asked once a move is on the table; answered for only after it's played.
export function afterQuestion(step, { id, board, move }) {
  const after = board.play(move);
  if (step === 'verify') {
    if (after.moves().length < 2) return null;
    return { step, input: 'square', color: after.turn, none: 'I can\'t tell', move: id, text: `If you play ${id}, which piece will they move?`,
      help: 'Check their jumps first: they must take one if there is one. I\'ll tell you after your move.' };
  }
  return { step: 'purpose', input: 'choice', move: id, text: `What is ${id} for?`, help: 'Pick the main reason. "Not sure" is fine.',
    choices: [{ value: 'win', label: 'Win or trade pieces' }, { value: 'safe', label: 'Keep pieces safe' }, { value: 'king', label: 'Get a king' }, { value: 'place', label: 'A better square' }, { value: 'unsure', label: 'Not sure' }] };
}

// ------------------------------------------------------------------ judging

const right = text => ({ result: 'right', text });
const partial = text => ({ result: 'partial', text });
const wrong = text => ({ result: 'wrong', text });
const advice = text => ({ result: 'advice', text });

// Picking squares, where the rules alone say which are right.
function gradeSquares(q, { items = [] }) {
  const missed = q.targets.filter(s => !items.includes(s)), extra = items.filter(s => !q.targets.includes(s)), hits = items.length - extra.length;
  const can = q.step === 'jumps' ? list => `${onSquares(list, 'your')} can jump` : list => `They could jump ${onSquares(list, 'your')}`;
  if (!missed.length && !extra.length) return right(q.targets.length ? 'Right.' : q.step === 'jumps' ? 'Right, no jumps this turn.' : 'Right, nothing can be jumped.');
  if (missed.length) return hits ? partial(`Yes, and there's more: ${can(missed).replace('They', 'they')}.`) : wrong(`${cap(can(missed))}.`);
  const no = q.step === 'jumps' ? `${cap(onSquares(extra, 'your'))} can't jump this turn.` : `${cap(onSquares(extra, 'your'))} can't be jumped right now.`;
  return hits ? partial(`Partly. ${no}`) : wrong(no);
}

const graders = {
  jumps: gradeSquares, safety: gradeSquares,
  shot: (q, { value }) => {
    if (value === 'yes') return q.answer ? right('Right, there is one. Go and find it.') : advice('I don\'t see one. Check that you really come out ahead.');
    return q.answer ? wrong('There is a way. Look at every piece you could offer, and what you could jump afterwards.') : right('Right, not this turn.');
  },
  plan: (q, { none, items = [] }) => {
    const why = q.jump ? ' It could jump.' : q.crowns ? ' It would get a king.' : '', at = q.top.from;
    if (none) return advice(q.jump || q.crowns ? `Watch their piece on ${at}.${why}` : `Nothing urgent, I agree. I'd expect the piece on ${at}.`);
    return advice(q.targets.includes(items[0]) ? `Yes, that's the one I'd expect.${items[0] === at ? why : ''}` : `I'd expect the piece on ${at}.${why}`);
  },
  kings: (q, { items = [] }) => {
    const s = items[0], best = q.rows[q.targets[0]], rows = n => `${num(n)} ${n === 1 ? 'move' : 'moves'}`;
    if (q.targets.includes(s)) return right(`Right, it needs ${rows(best)}.`);
    return wrong(q.rows[s] === undefined ? `That one is a king already. The man on ${q.targets[0]} needs ${rows(best)}.` : `That one needs ${rows(q.rows[s])}. The man on ${q.targets[0]} needs only ${rows(best)}.`);
  },
  count: (q, { value }) => {
    const truth = q.win > 0.64 ? 'me' : q.win < 0.36 ? 'them' : 'even', diff = q.mine.total - q.theirs.total;
    const count = diff ? `You have ${num(Math.abs(diff))} ${Math.abs(diff) === 1 ? 'piece' : 'pieces'} ${diff > 0 ? 'more' : 'fewer'}.` : 'The pieces are equal.';
    const say = { me: 'You\'re ahead: trade pieces when it\'s even, and keep it simple.', even: 'It\'s about even: improve your pieces and give nothing away.', them: 'They\'re ahead: avoid even trades and look for a shot.' }[truth];
    if (value === truth) return right(`Right. ${count} ${say}`);
    const clear = q.win > 0.75 || q.win < 0.25 || (truth === 'even' && Math.abs(q.win - 0.5) < 0.06);
    return clear ? wrong(`${count} ${say}`) : partial(`Close. ${count} ${say}`);
  },
};
export const gradeAnswer = (q, answer) => graders[q.step](q, answer);

// Whether they saw the reply coming. after: the board after the move. entry: the move's own read.
export function gradeVerify(q, { none, items = [] }, after, entry) {
  const reply = entry && entry.reply;
  if (!reply) return advice('');
  if (none) return advice(isJump(reply) ? `They must jump: ${reply.from} takes ${join(reply.captures)}.` : '');
  const s = items[0], can = [...new Set(after.moves().map(m => m.from))];
  if (s === reply.from) return right(`You saw the piece on ${s} coming.`);
  if (!can.includes(s)) return wrong(after.moves().some(isJump) ? `They must jump, so only ${onSquares(can, 'their')} can move.` : `Their piece on ${s} has no move there.`);
  return advice(`You expected the piece on ${s}; I'd expect the one on ${reply.from}.`);
}

const DOES = {
  win: f => ['wins', 'trade', 'winning', 'ends'].includes(f.type), safe: f => ['saves', 'supports', 'joins'].includes(f.type),
  king: f => ['crowns', 'willCrown'].includes(f.type), place: f => ['center', 'supports', 'kingActive'].includes(f.type),
};
export const gradePurpose = (value, facts) => advice(DOES[value] && facts.some(DOES[value]) ? 'It does what you wanted it to.' : '');

// ------------------------------------------------------------------ choosing

// Whether this is a moment that deserves extra thought.
export function isCritical(ctx) {
  const { board, me, analysis: an } = ctx;
  if (canBeJumped(board, me).length || shotIn(ctx)) return true;
  if (!an || an.moves.length < 2) return false;
  const middle = an.moves[Math.floor(an.moves.length / 2)];
  return an.moves[0].win - middle.win > 0.2 || Math.abs(an.score) > WIN;
}

// Quiet turns sometimes get more questions too, so the number never says "there is something here".
const ODDS = { quiet: [0.7, 0.25, 0.05], critical: [0.35, 0.5, 0.15] };
const REPEATED = 0.15; // for a step asked in the last two turns

function weigh(ctx, critical) {
  const { board, me, audience, ply } = ctx, race = racers(board, other(me))[0], opening = ply < 6;
  return {
    jumps: mustJump(board) ? 3 : audience === 'beginner' && !opening ? 0.8 : 0.1,
    safety: canBeJumped(board, me).length ? 4 : opening ? 0.8 : 1.4,
    shot: shotIn(ctx) ? 3 : opening ? 0.1 : 0.9,
    plan: critical ? 1.5 : 1.2,
    kings: race && race.rows <= 3 ? 1.2 : 0.3,
    count: ply >= 12 ? 0.8 : 0,
    verify: critical ? 2.5 : 1.8,
    purpose: critical ? 0.3 : 0.8,
  };
}

function draw(weights, random) {
  const list = Object.entries(weights).filter(([, w]) => w > 0);
  let left = random() * list.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of list) if ((left -= w) < 0) return k;
  return list.length ? list.at(-1)[0] : null;
}

// This turn's questions: { questions, after }, after being the step to ask about
// once a move is on the table, or null. often: 'every' turn, or only at 'key'
// moments. recent: steps asked in the last two turns; misses: a weight per step (training.js).
export function pickQuestions(ctx, { often = 'every', recent = [], misses = {}, random = Math.random } = {}) {
  const nothing = { questions: [], after: null };
  if (ctx.ply < 2 || !['every', 'key'].includes(often) || ctx.board.moves().length < 2) return nothing;
  const critical = isCritical(ctx);
  if (often === 'key' && !critical && random() >= 0.2) return nothing;
  const weights = weigh(ctx, critical);
  for (const k of Object.keys(weights)) weights[k] *= (misses[k] ?? 1) * (recent.includes(k) ? REPEATED : 1);
  const odds = critical ? ODDS.critical : ODDS.quiet, count = +draw({ 1: odds[0], 2: odds[1], 3: odds[2] }, random);
  const chosen = new Map();
  let after = null, asked = 0;
  while (asked < count) {
    const step = draw(weights, random);
    if (!step) break;
    weights[step] = 0;
    if (step === 'verify' || step === 'purpose') { after = step; weights.verify = weights.purpose = 0; asked++; continue; }
    const q = buildQuestion(step, ctx);
    if (q) { chosen.set(step, q); asked++; }
  }
  return { questions: ORDER.filter(k => chosen.has(k)).map(k => chosen.get(k)), after };
}

export { entryOf, landing, pieceColor };
