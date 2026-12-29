// The game record: a tree of positions, so a move can be taken back and
// another tried without losing the first. Pure.
import { BLACK, WHITE, Board, colorName, findMove, moveId, moveName, other, parseMoves } from './board.js';
import { isDrawn } from './analysis.js';

let ids = 0;
class GameNode {
  constructor(board, move = null, parent = null) {
    this.id = ++ids;
    this.board = board;
    this.move = move;
    this.parent = parent;
    this.children = [];
    this.depth = parent ? parent.depth + 1 : 0;
    this.analysis = null; // the coach's read of this position
    this.threat = null;   // the same with the other side to move
  }
}

export class Game {
  constructor(board = Board.start()) {
    this.root = this.node = new GameNode(board);
    this.resigned = 0; // the color that gave up
  }

  // The boards before a node's, oldest first.
  history(node = this.node) { const out = []; for (let n = node.parent; n; n = n.parent) out.unshift(n.board); return out; }
  // From the start through `node` and on along the moves last played.
  line(node = this.node) {
    const out = [];
    for (let n = node; n; n = n.parent) out.unshift(n);
    for (let n = node; n.children.length; ) { n = n.next || n.children[0]; out.push(n); }
    return out;
  }

  play(move) {
    const node = this.node;
    let child = node.children.find(c => moveId(c.move) === moveId(move));
    if (!child) { child = new GameNode(node.board.play(move), move, node); node.children.push(child); }
    node.next = child;
    this.resigned = 0;
    return this.node = child;
  }

  goto(node) { for (let n = node; n.parent; n = n.parent) n.parent.next = n; this.node = node; }

  // null while the game goes on, else { winner, why }: winner 0 is a draw.
  result(node = this.node) {
    if (this.resigned && node === this.line().at(-1)) return { winner: other(this.resigned), why: `${colorName(this.resigned)} resigned` };
    const { board } = node, history = this.history(node);
    if (board.winner) return { winner: board.winner, why: `${colorName(board.turn)} ${board.pieces(board.turn).length ? 'can\'t move' : 'has no pieces left'}` };
    if (isDrawn(board, history)) return { winner: 0, why: board.quiet >= 80 ? 'forty moves each without progress' : 'the same position came up three times' };
    return null;
  }

  // Portable Draughts Notation, which checkers programs read. Its result is for Black first in English checkers.
  toPdn(tags = {}) {
    const line = this.line().slice(1), end = this.result(line.at(-1) || this.root);
    const result = !end ? '*' : end.winner === BLACK ? '1-0' : end.winner === WHITE ? '0-1' : '1/2-1/2';
    const all = { Event: 'PieceFirst Checkers', ...tags, Result: result, GameType: '21', ...(this.root.board.key === Board.start().key ? {} : { SetUp: '1', FEN: this.root.board.fen }) };
    const first = this.root.board.turn === WHITE ? 1 : 0;
    const text = line.map((n, i) => ((i + first) % 2 === 0 ? `${(i + first) / 2 + 1}. ` : i === 0 ? '1... ' : '') + moveName(n.move)).join(' ');
    return `${Object.entries(all).map(([k, v]) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`).join('\n')}\n\n${text}${text ? ' ' : ''}${result}\n`;
  }

  static fromPdn(text) {
    const fen = /\[FEN\s+"([^"]+)"\]/i.exec(text), game = new Game(fen ? Board.fromFen(fen[1]) : Board.start());
    // Everything but the moves: tags, comments, variations, results, move numbers.
    let body = text.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    for (let was = ''; was !== body;) { was = body; body = body.replace(/\([^()]*\)/g, ' '); }
    body = body.replace(/(^|\s)(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/g, ' ').replace(/\d+\.+/g, ' ').replace(/\$\d+/g, ' ');
    for (const t of body.split(/\s+/).filter(Boolean)) {
      const [move] = parseMoves(game.node.board, t);
      if (!move) throw new Error(`Move ${game.node.depth + 1}, "${t.slice(0, 20)}", can't be played there.`);
      game.play(move);
    }
    return game;
  }

  // Plain data for storage.
  save() { return { fen: this.root.board.fen, moves: this.line().slice(1).map(n => moveId(n.move)), at: this.node.depth, resigned: this.resigned }; }
  static load(d) {
    const game = new Game(Board.fromFen(d.fen));
    for (const id of d.moves) { const m = findMove(game.node.board, id); if (!m) break; game.play(m); }
    game.resigned = d.resigned === BLACK || d.resigned === WHITE ? d.resigned : 0;
    const at = game.line()[d.at];
    if (at) game.node = at;
    return game;
  }
}
