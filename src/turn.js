// One coached turn, as a reducer: the coach asks, the player proposes a move,
// a serious mistake is challenged, and then the move is played.
//
//   waiting -> reading -> asking -> choosing -> after -> checking -> playing
//                                      ^     (if planned)   |
//                                      +---- challenged <---+
//
// Adapted from GoYomi (Frank Force, GPL-3.0). It never touches the game or an engine: trainer.js does that. Events that
// don't fit the stage do nothing, and late answers name the position they're
// for (node), so one for an old position is ignored. Pure.
import { gradeAnswer, afterQuestion } from './questions.js';
import { MAX_CHALLENGES } from './challenge.js';

export const initialTurn = Object.freeze({
  stage: 'waiting',
  node: null,          // id of the position being played from
  questions: [],       // still to ask before the move, the current one first
  after: null,         // the step to ask about once a move is on the table
  afterAsked: null,    // that question, while it's on screen
  draft: [],           // squares picked so far
  response: null,      // { result, text } about the last answer
  answers: [],         // { step, result }
  expected: null,      // { question, answer } from the 'after' question: judged once played
  clue: null,          // "Give me a clue", kept as the record of asking
  proposal: null,      // the id of the move on the table
  attempts: [],        // checked proposals, the first choice first
  challenge: null,
  recent: [],          // steps asked in each of the last two turns
});

const CAN_PROPOSE = new Set(['reading', 'choosing', 'challenged']);

export const currentQuestion = t => t.stage === 'asking' ? t.questions[0] || null : t.stage === 'after' ? t.afterAsked : null;
export const canPropose = t => CAN_PROPOSE.has(t.stage) || (t.stage === 'asking' && t.questions[0].input === 'choice');
export const canAskWhere = t => t.stage === 'asking' || t.stage === 'choosing' || t.stage === 'challenged';
export const isAsking = t => t.stage === 'reading' || t.stage === 'asking';

function advance(t, { result, text = '' }) {
  const [q, ...questions] = t.questions;
  return { ...t, stage: questions.length ? 'asking' : 'choosing', questions, draft: [], response: text ? { result, text } : null,
    answers: [...t.answers, { step: q.step, result }] };
}

function submit(t, answer) {
  if (t.stage === 'after') return { ...t, stage: 'checking', after: null, afterAsked: null, expected: { question: t.afterAsked, answer } };
  return advance(t, gradeAnswer(t.questions[0], answer));
}

// The remaining questions, passed over.
const skipAll = t => ({ ...t, stage: 'choosing', questions: [], draft: [], answers: [...t.answers, ...t.questions.map(q => ({ step: q.step, result: 'skipped' }))] });

const handlers = {
  RESET: () => initialTurn,
  WAIT: t => ({ ...initialTurn, recent: t.recent }),
  // quiet: a position gone back to: moves are still checked, but nothing is asked.
  STARTED: (t, { node, quiet = false }) => ({ ...initialTurn, recent: t.recent, stage: quiet ? 'choosing' : 'reading', node }),
  READ: (t, { node, questions, after }) => t.stage === 'reading' && node === t.node ? { ...t, stage: questions.length ? 'asking' : 'choosing', questions, after } : t,

  // A square: one of several (tapped again, it's taken back), or the answer.
  PICKED: (t, { item }) => {
    const q = currentQuestion(t);
    if (!q || q.input === 'choice') return t;
    if (q.input === 'square') return submit(t, { items: [item] });
    return { ...t, draft: t.draft.includes(item) ? t.draft.filter(x => x !== item) : [...t.draft, item] };
  },
  SUBMITTED: t => currentQuestion(t) && t.draft.length ? submit(t, { items: t.draft }) : t,
  NONE: t => currentQuestion(t) && currentQuestion(t).none ? submit(t, { none: true }) : t,
  CHOSE: (t, { value }) => {
    const q = currentQuestion(t);
    return q && q.input === 'choice' && q.choices.some(c => c.value === value) ? submit(t, { value }) : t;
  },
  SKIPPED: t => {
    if (t.stage === 'after') return { ...t, stage: 'checking', after: null, answers: [...t.answers, { step: t.afterAsked.step, result: 'skipped' }], afterAsked: null };
    return t.stage === 'asking' ? advance(t, { result: 'skipped' }) : t;
  },
  // Help skips the questions left, so it can't answer them.
  HELPED: (t, { clue = t.clue }) => canAskWhere(t) ? { ...(t.stage === 'asking' ? skipAll(t) : t), response: null, clue } : t,

  // position: { board, move }, what the question about a proposed move needs.
  PROPOSED: (t, { id, position }) => {
    if (!canPropose(t)) return t;
    const s = t.stage === 'asking' || t.stage === 'reading' ? skipAll(t) : t;
    const ask = s.after && !s.attempts.length ? afterQuestion(s.after, { id, ...position }) : null;
    return { ...s, stage: ask ? 'after' : 'checking', afterAsked: ask, proposal: id, response: null, challenge: null, expected: null };
  },
  WITHDRAWN: t => t.stage === 'after' || t.stage === 'checking' ? { ...t, stage: 'choosing', proposal: null, afterAsked: null, expected: null } : t,
  // check: challenge.js priceMove, null when the move couldn't be read. challenge: null lets it through.
  CHECKED: (t, { node, check, challenge = null }) => {
    if (t.stage !== 'checking' || node !== t.node || (check && check.id !== t.proposal)) return t;
    const attempts = check ? [...t.attempts, check] : t.attempts;
    return challenge && attempts.length <= MAX_CHALLENGES ? { ...t, stage: 'challenged', attempts, challenge } : { ...t, stage: 'playing', attempts, challenge: null };
  },
  // "Play it anyway", or without waiting for the check.
  INSISTED: t => t.stage === 'challenged' || t.stage === 'checking' ? { ...t, stage: 'playing', challenge: null } : t,
  PLAYED: t => t.stage === 'playing' ? { ...initialTurn, recent: [t.answers.map(a => a.step).concat(t.expected ? t.expected.question.step : []), ...t.recent].slice(0, 2) } : t,
};

export const turnReducer = (t, event) => handlers[event.type] ? handlers[event.type](t, event) : t;
