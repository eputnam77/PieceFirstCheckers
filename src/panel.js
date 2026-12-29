// The coaching panel beside the board, and the coaching part of the end-of-game
// review, as HTML. Pure functions of the trainer's state. Adapted from GoYomi.
import { clueIntro, openingAdvice } from './challenge.js';
import { canAskWhere } from './turn.js';

const button = (act, label, { id = '', primary = false } = {}) =>
  `<button type="button" data-act="${act}"${id === '' ? '' : ` data-id="${id}"`}${primary ? ' class="primary"' : ''}>${label}</button>`;
const actions = list => { const shown = list.filter(Boolean); return shown.length ? `<div class="tr-actions">${shown.join('')}</div>` : ''; };
const ask = text => `<p class="tr-ask">${text}</p>`;
const help = text => text ? `<p class="muted small">${text}</p>` : '';
const next = ctx => button('next', ctx.nextOn ? 'Hide what\'s next' : 'What\'s next?');

function question(q, turn, trainer) {
  return ask(q.text) + help(q.help) + (turn.draft.length ? `<p class="tr-picked">Picked: ${[...turn.draft].sort((a, b) => a - b).join(', ')}</p>` : '') + actions([
    ...(q.choices || []).map((c, i) => button('choose', c.label, { id: i })),
    turn.draft.length ? button('submit', 'That\'s all', { primary: true }) : q.none && button('none', q.none),
    button('skip', 'Skip'),
    turn.stage === 'asking' && button('where', trainer.waitingForClue ? 'Looking…' : 'Give me a clue'),
    turn.stage === 'after' && button('withdraw', 'Take it back'),
  ]);
}

const clueList = ({ clue }) => clue ? `<div class="tr-clue"><p>${clueIntro(clue)}</p><ul class="explain">${clue.pieces.map(p => `<li><b>${p.name}</b> ${p.fact}.</li>`).join('')}</ul></div>` : '';

// What the coach says of a move: bullets, and the better move under them.
export const feedbackHtml = lines => {
  const isBetter = l => /^(Better|Slightly better): /.test(l), why = lines.filter(l => !isBetter(l));
  return (why.length ? `<ul class="explain">${why.map(l => `<li>${l}</li>`).join('')}</ul>` : '') + lines.filter(isBetter).map(l => `<p><b>${l}</b></p>`).join('');
};

const HELP = 'A clue shows where to look. What\'s next shows your plan. Best moves shows the answer.';
const best = ctx => button('hint', ctx.hintsOn ? 'Hide best moves' : 'Show best moves');
export const hintHtml = h => `<div class="tr-hints"><p class="small">${h.text}</p>${h.notes.length ? `<ul class="explain">${h.notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}</div>`;
export const nextHtml = n => n ? `<div class="tr-next">${n.danger ? `<p>${n.danger}</p>` : ''}<p><b>Your plan:</b> ${n.plan}</p></div>` : '';

// ctx: { ply, me, hints: { text, notes } | null, hintsOn, next: { danger, plan } | null, nextOn }
export function trainerHtml(trainer, ctx) {
  const { turn, question: q } = trainer, at = turn.proposal || '';
  const response = turn.response ? `<p class="tr-response ${turn.response.result}">${turn.response.text}</p>` : '';
  const where = canAskWhere(turn) && !turn.clue && button('where', trainer.waitingForClue ? 'Looking…' : 'Give me a clue', { primary: trainer.nudge });
  const extra = clueList(turn) + nextHtml(ctx.next) + (ctx.hints ? hintHtml(ctx.hints) : '');
  switch (turn.stage) {
    case 'waiting': return ask('They\'re thinking.') + help('Watch their move. What does it want?') + nextHtml(ctx.next) + actions([next(ctx)]);
    case 'reading': return ask('Look over the whole board.') + help('I\'m reading the position. You can also just play.');
    case 'asking': return response + question(q, turn, trainer);
    case 'after': return question(q, turn, trainer);
    case 'choosing': {
      const opening = trainer.quiet ? '' : openingAdvice(ctx), focus = opening && trainer.focus;
      return response + ask(trainer.quiet ? 'Trying a different move? I\'ll check it before it\'s played.' : opening || 'Your move.')
        + (focus ? `<p class="tr-focus"><b>This game, work on: ${focus.name}.</b> ${focus.habit}</p>` : '')
        + (trainer.nudge && !turn.clue ? help('Take your time. If you\'re not sure, ask for a clue.') : '')
        + extra + actions([where, next(ctx), best(ctx)]) + (where && !extra ? help(HELP) : '');
    }
    case 'checking': return ask(`Checking ${at}…`) + actions([button('insist', 'Play it now'), button('withdraw', 'Take it back')]);
    case 'challenged': return `<div class="tr-challenge">${ask(turn.challenge.text)}</div>` + help('Choose another move, or play it anyway.') + extra
      + actions([button('insist', `Play ${at} anyway`), where, next(ctx), best(ctx)]);
    default: return ask(`Playing ${at}.`);
  }
}

const plural = (n, w) => `${n} ${n === 1 ? w : `${w}s`}`;

// The coaching summary of a finished game (training.js reviewOf). '' for none.
export function reviewHtml(review) {
  if (!review) return '';
  const { turns, mistakes, caught, rate, before, steps, focus } = review;
  const first = !mistakes ? `None of your first choices in ${plural(turns, 'move')} was a mistake.`
    : `${plural(mistakes, 'first choice')} of ${turns} ${mistakes === 1 ? 'was a mistake' : 'were mistakes'}. ${caught ? `You fixed ${caught === mistakes ? (caught === 1 ? 'it' : 'all of them') : caught} before playing.` : ''}`;
  const trend = before === null || Math.abs(rate - before) < 0.5 ? ''
    : `<p>That's ${rate < before ? 'fewer' : 'more'} than in your recent games: ${rate.toFixed(1)} for every 10 moves, against ${before.toFixed(1)}.</p>`;
  const answered = steps.length ? `<p class="muted">Questions you got right: ${steps.map(s => `${s.name} ${s.right}/${s.answered}`).join(' · ')}</p>` : '';
  return `<div class="tr-review"><h3>Your thinking this game</h3><p>${first.trim()}</p>${trend}${answered}`
    + `${focus ? `<p class="tr-focus"><b>Next game, work on: ${focus.name}.</b> ${focus.habit}</p>` : ''}</div>`;
}
