// Draws the board as SVG from a plain description of what to show, and turns
// clicks and arrow keys into squares.
import { BLACK, SQUARES, colOf, isKing, landing, pieceColor, rowOf, squareAt } from './board.js';

const C = 100, M = 14, S = C * 8 + M * 2;
const RED = '#e03131', ORANGE = '#f08c00', GREEN = '#2f9e61', BLUE = '#1c7ed6', YELLOW = '#ffd43b';
const CROWN = 'M-22 15 L-26 -13 L-12 -1 L0 -19 L12 -1 L26 -13 L22 15 Z';

export class BoardView {
  constructor(el, { onSquare, onCursor }) {
    this.el = el;
    this.flipped = false;
    this.cursor = 15;
    this.moveKey = null;
    el.innerHTML = `
<svg class="board-svg" viewBox="0 0 ${S} ${S}" role="application" tabindex="0" aria-label="Checkers board. Arrow keys move between the dark squares, Enter picks a piece and then where it goes. Escape puts it back.">
  <defs>
    <radialGradient id="gB" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#5d5a57"/><stop offset=".45" stop-color="#2e2b29"/><stop offset="1" stop-color="#121110"/></radialGradient>
    <radialGradient id="gW" cx="36%" cy="30%" r="82%"><stop offset="0" stop-color="#fffdf7"/><stop offset=".55" stop-color="#f1e8d6"/><stop offset="1" stop-color="#cfc0a4"/></radialGradient>
    <filter id="fShadow" x="-20%" y="-20%" width="140%" height="145%"><feDropShadow dx="2" dy="5" stdDeviation="3" flood-color="#1b0f02" flood-opacity=".45"/></filter>
    <marker id="mG" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${GREEN}"/></marker>
    <marker id="mB" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${BLUE}"/></marker>
    <marker id="mR" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${RED}"/></marker>
  </defs>
  <rect width="${S}" height="${S}" rx="16" fill="#5b3a1e"/>
  <g class="l-squares"></g><g class="l-under"></g><g class="l-pieces" filter="url(#fShadow)"></g><g class="l-over" pointer-events="none"></g><g class="l-cursor" pointer-events="none"></g>
</svg>`;
    this.svg = el.querySelector('svg');
    this.layer = Object.fromEntries(['squares', 'under', 'pieces', 'over', 'cursor'].map(n => [n, el.querySelector(`.l-${n}`)]));
    this.drawSquares();
    this.svg.addEventListener('click', e => {
      const r = this.svg.getBoundingClientRect();
      let col = Math.floor(((e.clientX - r.left) / r.width * S - M) / C), row = Math.floor(((e.clientY - r.top) / r.height * S - M) / C);
      if (this.flipped) { col = 7 - col; row = 7 - row; }
      const s = squareAt(row, col);
      if (s) { this.cursor = s; onSquare(s); }
    });
    // Clicks don't take the keyboard focus: the arrows keep stepping through the game.
    this.svg.addEventListener('mousedown', e => e.preventDefault());
    this.svg.addEventListener('focus', () => { this.focused = true; this.drawCursor(); onCursor(this.cursor); });
    this.svg.addEventListener('blur', () => { this.focused = false; this.drawCursor(); });
    this.svg.addEventListener('keydown', e => {
      const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
      if (d) { this.step(d); onCursor(this.cursor); } else if (e.key === 'Enter' || e.key === ' ') onSquare(this.cursor);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }

  // Along a row the cursor skips the light squares; up and down it shifts to the nearest dark one.
  step([dr, dc]) {
    const f = this.flipped ? -1 : 1, row = rowOf(this.cursor) + dr * f, col = colOf(this.cursor) + dc * 2 * f;
    this.cursor = (dr ? squareAt(row, col) || squareAt(row, col - 1) || squareAt(row, col + 1) : squareAt(row, col)) || this.cursor;
    this.drawCursor();
  }

  xy(s) { const f = this.flipped, r = f ? 7 - rowOf(s) : rowOf(s), c = f ? 7 - colOf(s) : colOf(s); return [M + c * C + C / 2, M + r * C + C / 2]; }
  flip(on) { if (on !== this.flipped) { this.flipped = on; this.drawSquares(); this.drawCursor(); } }

  drawSquares() {
    let out = `<rect x="${M}" y="${M}" width="${C * 8}" height="${C * 8}" fill="#eed9b2"/>`;
    for (const s of SQUARES) {
      const [x, y] = this.xy(s);
      out += `<rect x="${x - 50}" y="${y - 50}" width="100" height="100" fill="#7d9b6a"/><text x="${x - 45}" y="${y - 30}" class="sq-num">${s}</text>`;
    }
    this.layer.squares.innerHTML = out;
  }

  drawCursor() {
    const [x, y] = this.xy(this.cursor);
    this.layer.cursor.innerHTML = this.focused ? `<rect x="${x - 47}" y="${y - 47}" width="94" height="94" rx="10" fill="none" stroke="${BLUE}" stroke-width="8"/>` : '';
  }

  ring(s, color, { dash = '', width = 8, pulse = false } = {}) {
    const [x, y] = this.xy(s);
    return `<circle cx="${x}" cy="${y}" r="45" fill="none" stroke="${color}" stroke-width="${width}"${dash && ` stroke-dasharray="${dash}"`}${pulse ? ' class="pulse"' : ''}/>`;
  }
  tint(s, color, opacity) { const [x, y] = this.xy(s); return `<rect x="${x - 50}" y="${y - 50}" width="100" height="100" fill="${color}" fill-opacity="${opacity}"/>`; }
  // An arrow along a move, through every square it lands on.
  arrow(move, color, marker, { opacity = 0.9, width = 11 } = {}) {
    const pts = [move.from, ...move.path].map(s => this.xy(s));
    return `<polyline points="${pts.map(p => p.join()).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linejoin="round" stroke-linecap="round" marker-end="url(#${marker})"/>`;
  }

  // s: { board, key, last: move, movable, selected, targets, picked, look, clue, proposal, hints: [{ move, label }],
  //      better, danger, expect: [moves], dimmed }
  render(s) {
    const { board } = s, fresh = s.key !== this.moveKey;
    this.moveKey = s.key;
    let under = '', pieces = '', over = '';
    if (s.last) for (const q of [s.last.from, ...s.last.path]) under += this.tint(q, YELLOW, 0.28);
    for (const q of s.movable || []) under += this.tint(q, '#fff', 0.2);
    for (const q of s.clue || []) under += this.tint(q, BLUE, 0.4);
    if (s.selected) under += this.tint(s.selected, YELLOW, 0.6);
    for (const q of SQUARES) {
      const p = board.at(q);
      if (!p) continue;
      const [x, y] = this.xy(q), dark = pieceColor(p) === BLACK, line = dark ? '#6b6661' : '#b5a482';
      const cls = fresh && s.last && q === landing(s.last) ? 'piece fresh' : 'piece';
      pieces += `<g class="${cls}" transform="translate(${x} ${y})"${s.proposal && s.proposal.from === q ? ' opacity=".35"' : ''}><circle r="40" fill="url(#${dark ? 'gB' : 'gW'})" stroke="${dark ? '#000' : '#a8946e'}" stroke-width="2"/><circle r="30" fill="none" stroke="${line}" stroke-width="2.5"/>${isKing(p) ? `<path d="${CROWN}" fill="${dark ? '#f2c14e' : '#a8701a'}" stroke="${dark ? '#7a5a12' : '#5d3c08'}" stroke-width="2" stroke-linejoin="round"/>` : ''}</g>`;
    }
    if (fresh && s.taken) for (const { at, piece } of s.taken) { const [x, y] = this.xy(at); pieces += `<circle class="piece vanish" cx="${x}" cy="${y}" r="40" fill="url(#${pieceColor(piece) === BLACK ? 'gB' : 'gW'})"/>`; }
    for (const q of s.targets || []) { const [x, y] = this.xy(q); over += `<circle cx="${x}" cy="${y}" r="17" fill="${YELLOW}" stroke="#6b5200" stroke-width="3"/>`; }
    for (const q of s.danger || []) over += this.ring(q, RED, { dash: '18 10', pulse: true });
    for (const q of s.picked || []) over += this.ring(q, BLUE, { width: 10 });
    for (const q of s.look || []) over += this.ring(q, ORANGE, { width: 10 });
    for (const m of s.expect || []) over += this.arrow(m, RED, 'mR', { opacity: 0.75, width: 9 });
    if (s.better) over += this.arrow(s.better, GREEN, 'mG');
    if (s.proposal) over += this.arrow(s.proposal.move, BLUE, 'mB');
    (s.hints || []).forEach((h, i) => {
      const [x, y] = this.xy(landing(h.move)), color = i ? BLUE : GREEN;
      over += this.arrow(h.move, color, i ? 'mB' : 'mG', { opacity: i ? 0.65 : 0.95, width: i ? 8 : 12 });
      over += `<g class="hint"><rect x="${x - 34}" y="${y + 14}" width="68" height="30" rx="9" fill="${color}"/><text x="${x}" y="${y + 30}" class="hint-main">${h.label}</text></g>`;
    });
    this.layer.under.innerHTML = under;
    this.layer.pieces.innerHTML = pieces;
    this.layer.over.innerHTML = over;
  }
}
