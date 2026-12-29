// The page: holds the state, draws it, and schedules the engine. The game and
// teaching logic is in the other modules, which have no DOM.
import { hush, announce, initAnnouncer, repeatLast, setSpeech, setSpeechRate, speechAvailable } from './announce.js';
import { analyze } from './analysis.js';
import { BLACK, WHITE, colorName, findMove, isJump, isKing, landing, moveId, moveName, pieceColor } from './board.js';
import { AUDIENCES, LEVELS, chooseMove, gradeMove, hintsFor, keyMoments, levelSearch } from './coach.js';
import { whatsNext } from './challenge.js';
import { galleryHtml } from './gallery.js';
import { wireTheme } from './theme.js';
import { EnginePool } from './engine-client.js';
import { canBeJumped, moveFacts } from './explain.js';
import { Game } from './game.js';
import { renderGraph } from './graph.js';
import { countResult } from './ladder.js';
import { createLog } from './log.js';
import { hintHtml, nextHtml, reviewHtml, trainerHtml } from './panel.js';
import { DEPTHS, createOpponent, createReader } from './reader.js';
import { KEY, cleanSettings, loadSaved, writeSaved } from './saved.js';
import { moveSound, playSound, setSoundEnabled } from './sound.js';
import { safeStorage } from './storage.js';
import { GUIDES, createTrainer } from './trainer.js';
import { reviewOf, trainingStore } from './training.js';
import { BoardView } from './view.js';
import { feedback, movePhrase, spoken, whyMove } from './wording.js';

const $ = id => document.getElementById(id);
const VERSION = (/\/v\/([0-9a-f]+)\//.exec(import.meta.url) || [])[1] || 'source'; // the folder tools/build.js made
const log = createLog();
const storage = safeStorage();
const store = trainingStore(storage);
const setHTML = (el, html) => { if (el.dataset.was !== html) { el.innerHTML = html; el.dataset.was = html; } };

const settings = cleanSettings();
const MAX_FILE = 1e6; // bytes: far more than any game
// counted: this game's result has been counted towards the level (ladder.js).
let game = new Game(), gameId = '', over = null, counted = false, savedNote = '';
let hintsOn = false, nextOn = false, revealed = null, selected = null; // selected: { from, path }
let flashText = '', flashTimer = 0, engineDown = '', outdated = false;

function restore() {
  const saved = loadSaved(storage);
  Object.assign(settings, saved.settings);
  ({ game, counted } = saved);
  gameId = saved.gameId || newId();
  savedNote = saved.note;
  if (saved.note) log.add('storage', saved.note);
}
let saveFailed = false;
function save() {
  const ok = writeSaved(storage, { settings, game, gameId, counted });
  if (!ok && !saveFailed) log.add('storage', 'Saving failed.');
  saveFailed = !ok;
  showSaveNote();
}
function showSaveNote() {
  const text = storage.durable ? savedNote : 'This browser isn\'t letting the page save. Your game and settings will be lost when you close it.';
  $('saveNote').hidden = !text;
  $('saveNote').textContent = text;
}
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ------------------------------------------------------------------ whose turn, and what may be shown

const node = () => game.node;
const isLast = () => !node().children.length;
const you = () => settings.human || node().board.turn; // in study mode, whoever is to move
const myTurn = () => !over && (settings.human === 0 || node().board.turn === settings.human);
const coached = () => settings.human !== 0 && settings.guide !== 'off' && !over && node().board.turn === settings.human;
const yours = n => !!n.parent && (settings.human === 0 || n.parent.board.turn === settings.human);
const who = c => settings.human === 0 ? colorName(c) : c === settings.human ? 'You' : 'The AI';

// ------------------------------------------------------------------ the engine

const pool = new EnginePool({
  size: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)),
  make: () => new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' }),
  onError: (message, dead) => {
    log.add('engine', message);
    if (!dead) return;
    engineDown = message;
    render();
    // After an update the old version's files are gone, so a page left open can't start its engine again.
    if (VERSION !== 'source') fetch('./', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => { if (t && !t.includes(VERSION)) { outdated = true; render(); } }).catch(() => {});
  },
});

// What the coach still has to read, the most urgent first.
function wanted() {
  const n = node(), list = [];
  const need = (x, threat, priority) => { if (x && !(threat ? x.threat || x.noThreat : x.analysis || x.unread)) list.push({ n: x, threat, priority }); };
  if (!game.result(n) && n.board.moves().length) {
    if (settings.human === 0 || n.board.turn === settings.human) {
      need(n, false, 5);
      need(n, true, 4);
    }
  }
  // The move just played, then the rest of the game, for the grades and the graph.
  if (n.parent && yours(n)) need(n.parent, false, 3);
  if (nextOn && n.board.turn !== settings.human) need(n, false, 3);
  const line = game.line();
  for (const x of line.slice().reverse()) if (x.children.length && (over || yours(x.next || x.children[0]))) need(x, false, 1);
  return list;
}
const report = (kind, err) => log.add(kind, err);
const reader = createReader({
  analyze, wanted, report, onRead, down: () => engineDown,
  options: ({ n, threat, priority }, stopped) => ({ board: threat ? n.board.passed() : n.board, history: threat ? [] : game.history(n), search: pool.searcher(priority, stopped), stopped, ...(threat ? DEPTHS.quick : DEPTHS[settings.depth]) }),
});
const { schedule } = reader;
function onRead() { trainer.onRead(); render(); schedule(); }

const opponent = createOpponent({
  analyze, node, report, gameId: () => gameId, level: () => LEVELS[settings.level],
  canPlay: n => !over && !!settings.human && n.board.turn !== settings.human && isLast() && !engineDown,
  options: (n, level, stopped) => ({ board: n.board, history: game.history(n), search: pool.searcher(9, stopped), stopped, ...levelSearch(level) }),
  play: (an, level) => play(chooseMove(an, level), { ai: true }), onStuck: () => render(),
});

// ------------------------------------------------------------------ playing

function play(move, { ai = false } = {}) {
  const color = node().board.turn;
  game.play(move);
  clearShown();
  moveSound(move, ai);
  announce(spoken(movePhrase(who(color), move)));
  afterChange({ ended: true });
}
function clearShown() { hintsOn = nextOn = false; revealed = null; selected = null; flashText = ''; }

// ended: a move or a resignation came just before, so if the game is over it has ended now.
// Otherwise the player may only be looking back through it.
function afterChange({ ended = false } = {}) {
  over = game.result();
  if (over && isLast() && (ended || !counted)) finishGame();
  save();
  trainer.sync();
  render();
  schedule();
  opponent.turn();
}

function resultText() {
  if (!over) return '';
  if (!over.winner) return `A draw: ${over.why}.`;
  return `${settings.human === 0 ? `${colorName(over.winner)} wins` : over.winner === settings.human ? 'You win' : 'The AI wins'}: ${over.why.replace(colorName(settings.human), 'you').replace(/^you has/, 'you have')}.`;
}
let ladderNote = '';
function finishGame() {
  const result = !settings.human || !over.winner ? 0 : over.winner === settings.human ? 1 : -1;
  if (settings.human) playSound(result > 0 ? 'win' : 'lose');
  const next = countResult({ result, on: settings.human !== 0 && settings.ladder, level: settings.level, counted });
  settings.level = next.level;
  counted = next.counted;
  ladderNote = next.note;
  announce(resultText());
}

function newGame({ human = settings.human, level = settings.level, record = new Game() } = {}) {
  Object.assign(settings, { human, level });
  game = record;
  gameId = newId();
  counted = !!record.result();
  opponent.reset();
  ladderNote = savedNote = '';
  trainer.reset();
  clearShown();
  afterChange();
}

// Back to the last position where it was your turn.
function undo() {
  if (trainer.withdraw()) return;
  let n = node().parent;
  while (n && settings.human && n.board.turn !== settings.human) n = n.parent;
  if (!n) { flash('There\'s nothing to take back.'); return; }
  game.resigned = 0;
  playSound('undo');
  goto(n);
  announce('Taken back.');
}
function goto(n) { game.goto(n); clearShown(); afterChange(); }
function step(where) {
  const line = game.line(), i = line.indexOf(node());
  const to = { first: 0, prev: i - 1, next: i + 1, last: line.length - 1 }[where];
  if (line[to] && to !== i) { goto(line[to]); announce(to ? spoken(`Move ${to}: ${movePhrase(who(line[to - 1].board.turn), line[to].move)}`) : 'Start.'); }
}

function flash(text) {
  flashText = text;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flashText = ''; render(); }, 6000);
  render();
}
function illegal(text) { playSound('illegal'); selected = null; flash(text); }

// A click or Enter on a square: an answer to the coach, a piece to move, or where to.
const options = () => selected ? node().board.moves().filter(m => m.from === selected.from && selected.path.every((s, i) => m.path[i] === s)) : [];
function onSquare(s) {
  if (coached() && trainer.click(s)) return;
  if (!myTurn()) { if (over) flash('The game is over. Take back a move, or start a new game.'); return; }
  if (coached() && !trainer.canPropose) return;
  const { board } = node(), open = options();
  if (selected && s !== selected.from) {
    const ends = open.filter(m => landing(m) === s), next = open.filter(m => m.path[selected.path.length] === s);
    if (ends.length === 1) { propose(ends[0]); return; }
    if (next.length) { selected.path.push(s); if (options().length === 1) propose(options()[0]); else render(); return; }
  }
  if (pieceColor(board.at(s)) === board.turn) {
    if (selected && s === selected.from && !open.some(m => landing(m) === s)) { selected = null; render(); return; }
    const moves = board.moves().filter(m => m.from === s);
    if (!moves.length) { illegal(isJump(board.moves()[0]) ? 'You have a jump, and jumps must be taken.' : `The piece on ${s} has nowhere to go.`); return; }
    selected = { from: s, path: [] };
    announce(`Picked up ${s}. It can go to ${[...new Set(moves.map(landing))].join(' or ')}.`, { cursor: true });
    render();
    return;
  }
  if (selected) illegal(isJump(board.moves()[0]) ? 'That isn\'t a jump. Jumps must be taken.' : `The piece on ${selected.from} can't go to ${s}.`);
  else if (pieceColor(board.at(s))) flash(settings.human ? 'That one is theirs. Pick one of yours.' : `It's ${colorName(board.turn)}'s turn.`);
}
function propose(move) {
  selected = null;
  if (coached()) trainer.propose(move); else play(move);
}

// ------------------------------------------------------------------ the coach

const trainer = createTrainer({
  node, human: () => settings.human, guide: () => settings.guide, audience: () => settings.audience, gameId: () => gameId, active: coached, store,
  play: m => play(m), announce: t => announce(spoken(t)), hush, flash, render: () => render(),
});

function grade(n) {
  if (!n.parent || !n.parent.analysis) return null;
  const g = gradeMove(n.parent.analysis, moveId(n.move), settings.audience);
  return g && { ...g, facts: moveFacts(n.parent.board, g.entry, g.best) };
}
// The move to comment on: the player's last one.
function commented() { let n = node(); while (n.parent && !yours(n)) n = n.parent; return n.parent ? n : null; }
const nextFor = () => {
  const n = node();
  if (!nextOn) return null;
  const mine = n.board.turn === you();
  if (!mine) {
    const line = n.analysis && n.analysis.moves[0].line;
    return { danger: line ? `I expect ${line.slice(0, 3).map(moveName).join(', then ')}.` : n.unread ? 'I couldn\'t read this position well enough to say what they\'ll play.' : 'Reading their options…', plan: whatsNext({ board: n.board, me: you(), analysis: null, threat: n.analysis }).plan };
  }
  return whatsNext({ board: n.board, me: you(), analysis: n.analysis, threat: n.threat });
};
const shownHints = () => hintsOn && myTurn() && node().analysis ? hintsFor(node().analysis, settings.audience) : [];
function hintContext() {
  if (!hintsOn) return null;
  if (!node().analysis) return { text: node().unread ? 'I couldn\'t read this position well enough to say.' : 'Reading the position…', notes: [] };
  const list = shownHints(), best = node().analysis.moves[0];
  return { text: node().board.moves().length === 1 ? 'The only move:' : list.length === 1 ? 'One move stands out:' : 'The best moves, best first:',
    notes: list.map((h, i) => `<b>${h.id}</b>${i ? '' : ' (best)'}: ${whyMove(moveFacts(node().board, h, best))}`) };
}

// ------------------------------------------------------------------ drawing

function toggleHint() { hintsOn = !hintsOn; if (hintsOn && coached() && trainer.asking) trainer.act({ type: 'HELPED' }); render(); schedule(); if (hintsOn && node().analysis) announce(spoken(hintContext().notes.join(' ').replace(/<[^>]+>/g, ''))); }
function toggleNext() { nextOn = !nextOn; if (nextOn && coached() && trainer.asking) trainer.act({ type: 'HELPED' }); render(); schedule(); const n = nextFor(); if (n) announce(spoken(`${n.danger} ${n.plan}`)); }

function render() {
  const n = node(), { board } = n, asking = coached() && trainer.asking, overlay = coached() ? trainer.overlay() : {}, hints = shownHints();
  view.flip(settings.human === BLACK);
  const g = commented(), gr = g && grade(g), secret = gr && gr.flagged && settings.findYourself && revealed !== g.id;
  const choosing = myTurn() && !asking && !overlay.proposal && (!coached() || trainer.canPropose);
  const open = options();
  view.render({
    board, key: n.id, last: n.move, taken: n.move && n.move.captures.map(at => ({ at, piece: n.parent.board.at(at) })),
    movable: settings.movable && choosing && !selected ? [...new Set(board.moves().map(m => m.from))] : [],
    selected: selected && (selected.path.at(-1) || selected.from), targets: open.flatMap(m => [m.path[selected.path.length], landing(m)]).filter((s, i, a) => a.indexOf(s) === i),
    picked: overlay.picked, look: overlay.look, clue: overlay.clue, proposal: overlay.proposal,
    hints: hints.map((h, i) => ({ move: h.move, label: i ? 'Good' : 'Best' })),
    danger: settings.danger && !asking && !over ? canBeJumped(board, you()) : [],
    expect: nextOn && !over ? (board.turn === you() ? (n.threat && !isJump(board.moves()[0]) ? [n.threat.moves[0].move] : []) : n.analysis ? [n.analysis.moves[0].move] : []) : [],
  });

  // Players
  for (const [el, c] of [[$('pBlack'), BLACK], [$('pWhite'), WHITE]]) {
    const { men, kings } = board.count(c);
    el.classList.toggle('turn', !over && board.turn === c);
    el.classList.toggle('thinking', opponent.thinking(n) && board.turn === c);
    el.querySelector('.pname').textContent = settings.human === 0 ? colorName(c) : c === settings.human ? 'You' : 'AI';
    el.querySelector('.caps').textContent = `${men + kings}${kings ? ` (${kings}♛)` : ''}`;
  }

  // The opponent's strength is picked on its own badge.
  const pick = $('optLevel'), foe = settings.human === BLACK ? $('pWhite') : $('pBlack');
  pick.hidden = settings.human === 0;
  if (pick.parentElement !== foe) foe.querySelector('.pname').after(pick);

  // Message
  const must = myTurn() && !asking && board.moves().length && isJump(board.moves()[0]);
  const stuck = !over && !engineDown && opponent.stuck(n);
  const text = outdated ? 'A new version of this page is out. Reload the page to go on: your game is saved.' : engineDown ? `The engine couldn't start (${engineDown}). Try reloading the page, or a current Chrome, Edge, Firefox or Safari.`
    : flashText || (stuck ? `${LEVELS[settings.level].name} couldn't find its move.` : over ? resultText() : !isLast() ? 'Looking back. Play a move here to try something else.' : selected && open.length ? 'Now tap where it goes.' : must ? 'You have a jump, and must take it.' : myTurn() ? '' : `${LEVELS[settings.level].name} is thinking…`);
  $('message').textContent = text;
  $('message').classList.toggle('bad', !!engineDown || !!flashText || stuck);
  $('btnRetryAI').hidden = !stuck;

  // Coach before the move
  $('trainer').hidden = settings.human === 0 || settings.guide === 'off' || !!over;
  const ctx = { ply: n.depth, me: settings.human, hints: hintContext(), hintsOn, next: nextFor(), nextOn };
  if (!$('trainer').hidden) setHTML($('trainerBody'), trainerHtml(trainer, ctx));
  $('btnMute').textContent = settings.speak ? '🔊' : '🔇';
  $('btnMute').setAttribute('aria-pressed', settings.speak);

  // Coach after the move
  const hides = coached() && trainer.hidesScore;
  document.body.classList.toggle('hide-score', hides);
  let wb = null;
  if (over) wb = over.winner === BLACK ? 1 : over.winner === WHITE ? 0 : 0.5;
  else if (n.analysis) wb = board.turn === BLACK ? n.analysis.win : 1 - n.analysis.win;
  else if (n.parent && n.parent.analysis && grade(n)) wb = n.parent.board.turn === BLACK ? grade(n).win : 1 - grade(n).win;
  if (wb !== null) {
    $('winB').style.width = `${(wb * 100).toFixed(1)}%`;
    $('winLabelB').textContent = `Black ${Math.round(wb * 100)}%`;
    $('winLabelW').textContent = `${Math.round((1 - wb) * 100)}% White`;
    const lead = Math.abs(wb - 0.5), side = settings.human === 0 ? (wb > 0.5 ? 'Black is' : 'White is') : (wb > 0.5) === (settings.human === BLACK) ? 'You are' : 'The AI is';
    $('scoreEst').textContent = over ? resultText() : lead < 0.08 ? 'About even.' : `${side} ${lead < 0.2 ? 'a little better' : lead < 0.38 ? 'clearly ahead' : 'winning'}.`;
  } else $('scoreEst').innerHTML = '&nbsp;';
  $('coachStatus').textContent = reader.busy && !engineDown ? 'reading…' : '';

  let fb = '';
  if (g) {
    const by = settings.human === 0 ? colorName(g.parent.board.turn) : 'You';
    if (gr) {
      const lines = [...trainer.notesFor(g), ...feedback(gr, gr.facts, { hideBest: secret })];
      const again = gr.flagged && !over;
      fb = `<div class="fb-entry latest"><div class="fb-head"><span class="pill" style="--pill:${gr.color}">${gr.label}</span><b>${by} played ${moveName(g.move)}</b></div>${lines.map(l => `<p>${l}</p>`).join('')}`
        + (again || secret ? `<div class="fb-actions">${again ? '<button type="button" data-fb="retry">Try again</button>' : ''}${secret ? '<button type="button" data-fb="reveal">Show the better move</button>' : ''}</div>` : '') + '</div>';
    } else {
      const lines = g.parent.unread ? [...trainer.notesFor(g), 'I can\'t grade this move: I couldn\'t read the position before it well enough.'].slice(0, 1) : [];
      fb = `<div class="fb-entry"><div class="fb-head"><span class="pill pending">${lines.length ? 'Not read' : 'Reading'}</span><b>${by} played ${moveName(g.move)}</b></div>${lines.map(l => `<p>${l}</p>`).join('')}</div>`;
      if (lines.length && isLast() && saidFor !== `${g.id}`) { saidFor = `${g.id}`; announce(spoken(lines[0])); }
    }
  } else fb = '<p class="muted">After each of your moves I\'ll say how good it was, and why.</p>';
  setHTML($('feedback'), fb);
  $('coachBadge').hidden = !gr;
  if (gr) { $('coachBadge').textContent = gr.label; $('coachBadge').style.setProperty('--pill', gr.color); }
  sayFeedback(g, gr, secret);

  // With no panel above, hints and the plan go here.
  const loose = $('trainer').hidden && !over ? nextHtml(ctx.next) + (ctx.hints ? hintHtml(ctx.hints) : '') : '';
  $('hintWhy').hidden = !loose;
  setHTML($('hintWhy'), loose);

  // Record
  const line = game.line(), at = line.indexOf(n);
  $('moveLabel').textContent = at ? `Move ${at} of ${line.length - 1} · ${moveName(n.move)}` : line.length > 1 ? `Start · ${line.length - 1} moves` : 'Start';
  for (const b of document.querySelectorAll('[data-nav]')) b.disabled = ['first', 'prev'].includes(b.dataset.nav) ? !at : at === line.length - 1;
  const sib = n.parent ? n.parent.children : [];
  setHTML($('variations'), sib.length > 1 ? `<span class="muted">Tried here:</span>${sib.map(c => `<button type="button" class="chip${c === n ? ' on' : ''}" data-node="${c.id}">${moveName(c.move)}</button>`).join('')}` : '');
  const color = x => { const q = settings.grades && yours(x) && grade(x); return q && q.flagged ? q.color : null; };
  const hideNow = hides ? n : null;
  renderGraph($('graph'), line.map(x => {
    const r = x === hideNow ? null : x.analysis ? (x.board.turn === BLACK ? x.analysis.win : 1 - x.analysis.win) : x.parent && x.parent.analysis && grade(x) ? (x.parent.board.turn === BLACK ? grade(x).win : 1 - grade(x).win) : null;
    return { node: x, win: r, color: color(x) };
  }), n, goto);
  const btn = x => `<button type="button" data-node="${x.id}"${x === n ? ' class="cur" aria-current="true"' : ''}${color(x) ? ` style="box-shadow:inset 0 -3px ${color(x)}"` : ''}>${moveName(x.move)}</button>`;
  setHTML($('moves'), line.slice(1).map((x, i, all) => i % 2 ? '' : `<span class="pair"><span class="n">${i / 2 + 1}.</span>${btn(x)}${all[i + 1] ? btn(all[i + 1]) : ''}</span>`).join(''));
  renderEnd(line);

  $('btnHint').classList.toggle('on', hintsOn);
  $('btnNext').classList.toggle('on', nextOn);
  // The panel has these two while it's on.
  $('btnHint').hidden = $('btnNext').hidden = !$('trainer').hidden;
  $('btnHint').disabled = $('btnAI').disabled = !myTurn();
  $('btnNext').disabled = !!over;
  $('btnResign').disabled = !!over || settings.human === 0;
  $('btnUndo').disabled = !n.parent && !overlay.proposal;
}

let saidFor = '';
function sayFeedback(g, gr, secret) {
  if (!g || !gr || !isLast() || saidFor === `${g.id}`) return;
  saidFor = `${g.id}`;
  announce(spoken(`${gr.label}. ${[...trainer.notesFor(g), ...feedback(gr, gr.facts, { hideBest: secret })].join(' ')}`));
}

// The end of the game: who won, the thinking review, and the moments worth another look.
function renderEnd(line) {
  $('scorePanel').hidden = !over;
  if (!over) { setHTML($('review'), ''); return; }
  const mine = line.filter(yours), graded = mine.map(x => ({ node: x, ply: x.depth, ...(grade(x) || (x.parent.unread ? { unread: true } : { pending: true })) })), pending = graded.filter(x => x.pending).length, unread = graded.filter(x => x.unread).length;
  const moments = keyMoments(graded.filter(x => !x.pending && !x.unread));
  const list = moments.length ? `<div class="key-moments"><h3>Key moments</h3><ul>${moments.map(m => `<li><button type="button" class="chip" data-node="${m.node.parent.id}">Move ${m.ply}</button> <b>${moveName(m.node.move)}</b>: ${feedback(m, m.facts)[0]}</li>`).join('')}</ul></div>`
    : pending || unread === graded.length ? '' : `<p>No serious mistakes ${unread ? 'in the moves I could read' : 'this game'}.</p>`;
  setHTML($('scorePanel'), `<h2>Game over</h2><p class="big">${resultText()}</p>${ladderNote ? `<p class="advice">${ladderNote}</p>` : ''}${reviewHtml(reviewOf(store.rows, gameId))}${pending ? `<p class="muted">Still reading ${pending} of your moves…</p>` : ''}${unread ? `<p class="muted">I couldn't read ${unread} of your moves.</p>` : ''}${list}<div class="tr-actions"><button type="button" class="primary" data-end="new">New game</button></div>`);
}

// ------------------------------------------------------------------ controls

function say(s) {
  const p = node().board.at(s), what = p ? `${colorName(pieceColor(p)).toLowerCase()} ${isKing(p) ? 'king' : 'man'}` : 'empty';
  const can = myTurn() && !(coached() && trainer.asking) && node().board.moves().some(m => m.from === s) ? ', can move' : '';
  announce(`${s}, ${what}${can}`, { cursor: true });
}
const view = new BoardView($('board'), { onSquare, onCursor: say });

const TOGGLES = [['movable', 'Pieces that can move', 'Lightens the squares of the pieces you may move.'], ['danger', 'Pieces in danger', 'Rings your pieces that could be jumped if it were their turn.'], ['grades', 'Mistakes on the graph', 'Marks your mistakes on the graph and the move list.']];

function fillControls() {
  const opts = (list, value) => list.map(o => `<option value="${o.value}"${o.value === value ? ' selected' : ''}>${o.label}</option>`).join('');
  $('optLevel').innerHTML = opts(LEVELS.map((l, i) => ({ value: i, label: `${i + 1}. ${l.name}` })), settings.level);
  $('optGuide').innerHTML = opts(GUIDES.map(g => ({ value: g.key, label: g.label })), settings.guide);
  $('optAudience').innerHTML = opts(AUDIENCES.map(g => ({ value: g.key, label: g.label })), settings.audience);
  $('optDepth').value = settings.depth;
  $('optRate').value = settings.rate;
  for (const [id, k] of CHECKS) $(id).checked = settings[k];
  $('toggles').innerHTML = TOGGLES.map(([k, label, about]) => `<label class="toggle"><input type="checkbox" data-toggle="${k}"${settings[k] ? ' checked' : ''}><span class="sw"></span><span class="tl">${label}</span><small>${about}</small></label>`).join('');
  $('speakNote').hidden = speechAvailable();
  $('optSpeak').disabled = !speechAvailable();
}
const CHECKS = [['optFindYourself', 'findYourself'], ['optLadder', 'ladder'], ['optShortcuts', 'shortcuts'], ['optSound', 'sound'], ['optSpeak', 'speak']];
function applySettings() {
  setSoundEnabled(settings.sound);
  setSpeech(settings.speak);
  setSpeechRate(+settings.rate || 1);
}
function change(k, v) {
  settings[k] = v;
  applySettings();
  if (k === 'depth') for (const n of game.line()) { n.analysis = n.threat = null; n.unread = n.noThreat = false; }
  if (k === 'guide') trainer.reset();
  fillControls();
  afterChange();
}

function openNewGame() {
  const dlg = $('newGameDlg'), form = dlg.querySelector('form');
  $('levelList').innerHTML = LEVELS.map((l, i) => `<label class="level"><input type="radio" name="level" value="${i}"${i === settings.level ? ' checked' : ''}><span><b>${i + 1}. ${l.name}</b><small>${l.blurb}</small></span></label>`).join('');
  form.color.value = String(settings.human);
  dlg.returnValue = '';
  dlg.showModal();
}

function wire() {
  $('gallery').innerHTML = galleryHtml();
  wireTheme($('btnTheme'), () => settings.theme, theme => { settings.theme = theme; save(); });
  const on = (id, f) => $(id).addEventListener('click', f);
  on('btnUndo', undo); on('btnHint', toggleHint); on('btnNext', toggleNext); on('btnNew', openNewGame);
  on('btnAI', () => {
    const n = node();
    if (!myTurn()) return;
    if (n.unread) { flash('I couldn\'t read this position well enough to choose a move.'); return; }
    if (!n.analysis) { flash('Still reading the position. Try again in a moment.'); return; }
    play(n.analysis.moves[0].move);
  });
  on('btnResign', () => { if (!over && settings.human && confirm('Resign this game?')) { game.goto(game.line().at(-1)); game.resigned = settings.human; clearShown(); afterChange({ ended: true }); } });
  on('btnRetryAI', () => { opponent.retry(); render(); });
  on('btnRepeat', repeatLast);
  on('btnMute', () => { change('speak', !settings.speak); if (settings.speak) announce(spoken(trainer.prompt || 'The coach\'s voice is on.')); });
  on('coachBadge', () => $('feedback').scrollIntoView({ block: 'center', behavior: 'smooth' }));
  on('dlgCancel', () => $('newGameDlg').close());
  $('newGameDlg').addEventListener('close', () => {
    if ($('newGameDlg').returnValue !== 'ok') return;
    const form = $('newGameDlg').querySelector('form');
    newGame({ human: +form.color.value, level: +form.level.value });
    fillControls();
  });
  $('trainerBody').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const q = trainer.question;
    ({ choose: () => q && trainer.act({ type: 'CHOSE', value: q.choices[+b.dataset.id].value }), submit: () => trainer.act({ type: 'SUBMITTED' }), none: () => trainer.act({ type: 'NONE' }),
      skip: () => trainer.act({ type: 'SKIPPED' }), where: () => trainer.askWhere(), insist: () => trainer.act({ type: 'INSISTED' }), withdraw: () => trainer.withdraw(), hint: toggleHint, next: toggleNext })[b.dataset.act]();
  });
  $('feedback').addEventListener('click', e => {
    const b = e.target.closest('[data-fb]'), g = commented();
    if (!b || !g) return;
    if (b.dataset.fb === 'retry') goto(g.parent); else { revealed = g.id; render(); }
  });
  $('scorePanel').addEventListener('click', e => { if (e.target.closest('[data-end]')) openNewGame(); });
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-nav]'), chip = e.target.closest('[data-node]');
    if (nav) step(nav.dataset.nav);
    if (chip) { const find = n => n.id === +chip.dataset.node ? n : n.children.map(find).find(Boolean); const n = find(game.root); if (n) goto(n); }
  });
  $('toggles').addEventListener('change', e => change(e.target.dataset.toggle, e.target.checked));
  for (const [id, k] of CHECKS) $(id).addEventListener('change', e => change(k, e.target.checked));
  for (const [id, k] of [['optGuide', 'guide'], ['optAudience', 'audience'], ['optDepth', 'depth'], ['optRate', 'rate']]) $(id).addEventListener('change', e => change(k, e.target.value));
  // Picked with a pointer, it gives the arrow keys back to the game.
  let pointed = false;
  $('optLevel').addEventListener('pointerdown', () => { pointed = true; });
  $('optLevel').addEventListener('keydown', () => { pointed = false; });
  $('optLevel').addEventListener('change', e => { change('level', +e.target.value); if (pointed) e.target.blur(); });
  for (const d of document.querySelectorAll('[data-fold]')) {
    if (d.dataset.fold in settings.folds) d.open = !!settings.folds[d.dataset.fold];
    d.addEventListener('toggle', () => { settings.folds[d.dataset.fold] = d.open; save(); });
  }
  on('btnExport', () => {
    const name = c => settings.human === 0 ? 'Study' : c === settings.human ? 'You' : `Marcher Engine (${LEVELS[settings.level].name})`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([game.toPdn({ Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), Black: name(BLACK), White: name(WHITE) })], { type: 'text/plain' }));
    a.download = 'checkers.pdn';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  on('btnImport', () => $('fileInput').click());
  $('fileInput').addEventListener('change', async e => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE) { flash('That file is too big to be a checkers game.'); return; }
    try {
      const record = Game.fromPdn(await file.text());
      newGame({ record });
      if (record.unclear) flash('A jump in that game could be read in two ways, so check that the moves are right.');
    } catch (err) { flash(`I couldn't read that game. ${err.message}`); }
  });
  on('btnReport', async () => {
    const text = log.report({ version: VERSION, browser: navigator.userAgent, position: node().board.fen, move: node().depth, level: settings.level + 1, guidance: settings.guide, depth: settings.depth });
    try { await navigator.clipboard.writeText(text); flash('The problem report is copied. Paste it where you want to send it.'); } catch { prompt('Copy this problem report:', text); }
  });
  on('btnForget', () => { if (confirm('Clear what the coach remembers about your games?')) { store.clear(); flash('The coach\'s memory is cleared.'); } });

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('newGameDlg').open || e.target.closest('input, select, textarea')) return;
    const nav = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[e.key];
    if (nav && !e.target.closest('summary')) { step(nav); e.preventDefault(); return; }
    if (e.key === 'Escape') { if (selected) { selected = null; render(); } else trainer.withdraw(); return; }
    if (!settings.shortcuts) return;
    const f = { u: undo, h: () => myTurn() && toggleHint(), n: () => !over && toggleNext(), c: () => coached() && trainer.askWhere(), s: () => $('btnMute').click(), r: repeatLast }[e.key.toLowerCase()];
    if (f) { f(); e.preventDefault(); }
  });
}

// An error nothing else caught: noted, and the player is told, as part of the page may not work.
function broke(err) {
  log.add('bug', err);
  try { flash('Something went wrong. If the game stops, reload the page.'); } catch { $('message').textContent = 'Something went wrong. Reload the page to go on.'; }
}
window.addEventListener('error', e => broke(e.error || e.message));
window.addEventListener('unhandledrejection', e => broke(e.reason));
// Another tab saved: the last one used is the one that's kept.
window.addEventListener('storage', e => {
  if (e.key !== KEY && e.key !== null) { store.sync(); return; }
  savedNote = 'This page is open in another tab too. Only the game you play in last is kept.';
  showSaveNote();
});

restore();
initAnnouncer($('announcer'));
applySettings();
fillControls();
wire();
afterChange();

// For trying things from the console, and for the browser tests.
window.checkers = { get game() { return game; }, get trainer() { return trainer; }, get settings() { return settings; }, get busy() { return reader.busy || opponent.busy; }, get over() { return over; },
  log, square: onSquare, newGame, change, load: text => newGame({ record: Game.fromPdn(text) }), findMove };
