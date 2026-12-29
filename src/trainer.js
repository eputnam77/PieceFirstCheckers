// Runs the coached turn (turn.js) on the live game: picks the questions once the
// position is read, checks a proposed move before it's played, plays it, and
// remembers how it went. The app passes in what it needs, so this has no DOM
// and can be tested in node. Adapted from GoYomi (Frank Force, GPL-3.0).
import { entryOf } from './analysis.js';
import { findMove, landing, moveId, other, pieceColor } from './board.js';
import { hintsFor } from './coach.js';
import { MAX_CHALLENGES, buildChallenge, clueFor, clueIntro, openingAdvice, priceMove, recoveredNote, shouldChallenge } from './challenge.js';
import { gradePurpose, gradeVerify, pickQuestions } from './questions.js';
import { focusFor, missWeights, recordTurn } from './training.js';
import { canPropose, currentQuestion, initialTurn, isAsking, turnReducer } from './turn.js';

export const GUIDES = [
  { key: 'every', label: 'Ask before every move' },
  { key: 'key', label: 'Ask at key moments' },
  { key: 'stop', label: 'Only stop my mistakes' },
  { key: 'off', label: 'Comment after moves' },
];

const READ_MS = 5000;   // the longest a question waits for the read
const CHECK_MS = 15000; // the longest a move waits to be checked: then it's played unchecked
const NUDGE_MS = 45000; // thinking this long, the player is offered help

// app: { node(), human(), guide(), audience(), gameId(), active(), store, play(move),
//   announce(text), hush(), flash(text), render() }
// active(): it's the player's turn in a coached game.
export function createTrainer(app, { random = Math.random, now = () => Date.now(), later = (f, ms) => setTimeout(f, ms), cancel = id => clearTimeout(id) } = {}) {
  let turn = initialTurn, quiet = false, nudge = false, nudged = null, wantsClue = false;
  let unchecked = ''; // why the move on the table wasn't checked, for its comment
  let timer = 0, nudgeTimer = 0, said = { response: null, prompt: null };
  const notes = new Map(); // `${node id}:${move id}` -> what to add to the comment on that move

  const context = () => {
    const node = app.node();
    return { board: node.board, me: app.human(), analysis: node.analysis, threat: node.threat, ply: node.depth, audience: app.audience() };
  };

  const promptText = () => {
    const q = currentQuestion(turn);
    if (q) return q.text;
    if (turn.stage === 'challenged') return turn.challenge.text;
    if (turn.stage !== 'choosing' || quiet) return '';
    return openingAdvice(context()) || 'Your move.';
  };

  // Says what's new on the panel, once.
  function speak() {
    const response = turn.response, prompt = promptText(), key = prompt && `${turn.node}|${turn.attempts.length}|${prompt}`;
    if (response && response !== said.response) app.announce(response.text);
    if (key && key !== said.prompt) app.announce(prompt);
    said = { response, prompt: key || said.prompt };
  }

  function dispatch(event) {
    const before = turn;
    turn = turnReducer(turn, event);
    if (turn === before) return false;
    if (turn.stage !== before.stage) stageChanged();
    speak();
    return true;
  }

  function stageChanged() {
    cancel(timer);
    cancel(nudgeTimer);
    nudge = false;
    const { stage, node } = turn;
    if (stage === 'reading') timer = later(() => { ask(true); app.render(); }, READ_MS);
    if (stage === 'checking') timer = later(() => letThrough(node, 'I ran out of time to check this move before you played it.'), CHECK_MS);
    if (stage === 'choosing' && !quiet) nudgeTimer = later(() => {
      if (turn.clue) return;
      nudge = true;
      if (nudged !== app.gameId()) app.announce('Take your time. If you\'re not sure, ask me for a clue.');
      nudged = app.gameId(); // said once a game, shown every time
      app.render();
    }, NUDGE_MS);
    // Not at once: this can run inside an engine's callback.
    if (stage === 'playing') later(() => finish(node), 0);
  }

  // Plays the move on the table without a check, and remembers to say so.
  function letThrough(node, why) {
    unchecked = why;
    if (dispatch({ type: 'CHECKED', node, check: null })) app.render();
  }

  // Picks the questions once the position has been read, or time is up.
  function ask(late = false) {
    const node = app.node();
    if (turn.stage !== 'reading' || node.id !== turn.node || (!late && !node.unread && !(node.analysis && (node.threat || node.noThreat)))) return;
    dispatch({ type: 'READ', node: node.id, ...pickQuestions(context(), { often: app.guide(), recent: turn.recent.flat(), misses: missWeights(app.store.rows), random }) });
  }

  // Prices the proposed move once the position's read is in.
  function check() {
    const node = app.node();
    if (turn.stage !== 'checking' || node.id !== turn.node) return;
    if (node.unread) { letThrough(node.id, 'I couldn\'t read this position well enough to check your move.'); return; }
    if (!node.analysis) return;
    const priced = priceMove(node.analysis, turn.proposal, app.audience()), attempt = turn.attempts.length + 1;
    const challenge = attempt <= MAX_CHALLENGES && shouldChallenge(priced) ? buildChallenge(priced, attempt) : null;
    dispatch({ type: 'CHECKED', node: node.id, check: priced, challenge });
  }

  function giveClue() {
    const node = app.node();
    if (wantsClue && node.unread) { wantsClue = false; app.flash('I couldn\'t read this position well enough to give a clue.'); return; }
    if (!wantsClue || !node.analysis || node.id !== turn.node) return;
    wantsClue = false;
    const clue = clueFor(context());
    if (dispatch({ type: 'HELPED', clue })) app.announce(`${clueIntro(clue)} ${clue.pieces.map(p => `${p.name} ${p.fact}.`).join(' ')}`);
  }

  // Plays the move, with a note on how the turn went.
  function finish(id) {
    const node = app.node();
    if (turn.stage !== 'playing' || node.id !== id) return;
    const move = findMove(node.board, turn.proposal), [first] = turn.attempts, last = turn.attempts.at(-1);
    if (!move) return;
    const played = last && last.id === turn.proposal ? last : null;
    let verdict = null;
    if (turn.expected && turn.expected.question.move === turn.proposal) {
      const { question, answer } = turn.expected;
      if (question.step === 'verify') verdict = gradeVerify(question, answer, node.board.play(move), entryOf(node.analysis, turn.proposal));
      else if (played) verdict = gradePurpose(answer.value, played.facts);
    }
    const lines = [played ? '' : unchecked, played && first ? recoveredNote(first, played) : '', verdict ? verdict.text : ''].filter(Boolean);
    if (lines.length) notes.set(`${node.id}:${turn.proposal}`, lines);
    if (!quiet) {
      const missed = shouldChallenge(first) ? buildChallenge(first, 1).step : null;
      app.store.add(recordTurn(turn, { game: app.gameId(), depth: node.depth, at: now(), missed, prediction: verdict && verdict.result }));
    }
    dispatch({ type: 'PLAYED' });
    app.play(move);
  }

  // The player did something: they're done listening.
  function act(event) {
    app.hush();
    const changed = dispatch(event);
    check();
    app.render();
    return changed;
  }

  return {
    get turn() { return turn; },
    get question() { return currentQuestion(turn); },
    get quiet() { return quiet; },
    get nudge() { return nudge; },
    get waitingForClue() { return wantsClue; },
    get focus() { return app.guide() === 'off' ? null : focusFor(app.store.rows, app.gameId()); },
    get asking() { return isAsking(turn); },
    get canPropose() { return canPropose(turn); },
    get prompt() { return promptText(); },
    // While "who's ahead?" is asked, the score mustn't be on screen.
    get hidesScore() { const q = currentQuestion(turn); return !!(q && q.hidesScore); },
    act,

    // Follows the game: called before every redraw.
    sync() {
      const node = app.node();
      if (!app.active()) { if (turn.stage !== 'waiting') dispatch({ type: 'WAIT' }); wantsClue = false; return; }
      if (turn.node === node.id) return;
      quiet = node.children.length > 0;
      wantsClue = false;
      unchecked = '';
      dispatch({ type: 'STARTED', node: node.id, quiet: quiet || node.depth < 2 || app.guide() === 'stop' });
      ask();
    },
    reset() { turn = initialTurn; notes.clear(); said = { response: null, prompt: null }; cancel(timer); cancel(nudgeTimer); nudge = wantsClue = false; },
    onRead() { ask(); check(); giveClue(); },

    propose(move) {
      if (!canPropose(turn)) return false;
      return act({ type: 'PROPOSED', id: moveId(move), position: { board: app.node().board, move } });
    },
    // A square clicked as an answer. false: it isn't one, so it may be the start of a move.
    click(s) {
      const q = currentQuestion(turn), board = app.node().board;
      if (!q || (q.input !== 'squares' && q.input !== 'square')) {
        if (q && turn.stage === 'after') { app.flash('Pick a reason, or press Skip to play your move.'); return true; }
        return false;
      }
      const shown = turn.stage === 'after' && turn.proposal ? board.play(findMove(board, turn.proposal)) : board;
      if (pieceColor(shown.at(s)) === q.color) act({ type: 'PICKED', item: s });
      else app.flash(`Tap one of ${q.color === other(app.human()) ? 'their' : 'your'} pieces, or press Skip to move on.`);
      return true;
    },
    askWhere() { wantsClue = true; giveClue(); if (wantsClue) dispatch({ type: 'HELPED' }); app.render(); },
    withdraw() {
      if (turn.stage !== 'after' && turn.stage !== 'checking') return false;
      act({ type: 'WITHDRAWN' });
      return true;
    },
    notesFor: node => node.parent && node.move && notes.get(`${node.parent.id}:${moveId(node.move)}`) || [],
    hints: () => hintsFor(app.node().analysis, app.audience()),

    // What to show on the board for this stage.
    overlay() {
      const q = currentQuestion(turn), node = app.node(), out = {};
      if (turn.stage === 'waiting' || node.id !== turn.node) return out;
      if (q && q.input === 'squares') out.picked = turn.draft;
      if (turn.clue && (turn.stage === 'choosing' || turn.stage === 'challenged')) out.clue = turn.clue.pieces.map(p => p.at);
      if (turn.stage === 'challenged') out.look = turn.challenge.show;
      const move = turn.proposal && findMove(node.board, turn.proposal);
      if (move) out.proposal = { from: move.from, to: landing(move), move };
      return out;
    },
  };
}
