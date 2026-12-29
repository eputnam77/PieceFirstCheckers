// The rules of American checkers (English draughts) on the 32 dark squares.
// Pure: no DOM, testable in node.
//
// Squares are numbered 1-32 as in every checkers book: 1 is at the top left
// of the diagram, 32 at the bottom right. Black starts on 1-12 and moves
// first, down the board; White starts on 21-32 and moves up.
//
// A Board never changes: play() returns a new one. A move is plain data:
// { from, path: [squares landed on], captures: [squares jumped], piece, crowns }

export const BLACK = 1, WHITE = 2, EMPTY = 0;
export const MAN = 1, KING = 2;
export const SQUARES = Array.from({ length: 32 }, (_, i) => i + 1);

export const other = color => 3 - color;
export const colorName = color => color === BLACK ? 'Black' : 'White';
export const rowOf = s => Math.floor((s - 1) / 4);
// The column, 0-7: even rows have their dark squares at 1, 3, 5, 7.
export const colOf = s => ((s - 1) % 4) * 2 + (rowOf(s) % 2 ? 0 : 1);
export const squareAt = (row, col) => row < 0 || row > 7 || col < 0 || col > 7 || (row + col) % 2 === 0 ? 0 : row * 4 + (col >> 1) + 1;

const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
// For each square and direction: the next square, and the one after it (a jump). 0 is off the board.
const STEP = [null, ...SQUARES.map(s => DIRS.map(([r, c]) => squareAt(rowOf(s) + r, colOf(s) + c)))];
const JUMP = [null, ...SQUARES.map(s => DIRS.map(([r, c]) => squareAt(rowOf(s) + 2 * r, colOf(s) + 2 * c)))];
const FORWARD = { [BLACK]: [2, 3], [WHITE]: [0, 1] };
const ALL = [0, 1, 2, 3];
const LAST_ROW = { [BLACK]: 7, [WHITE]: 0 };

// The squares diagonally beside s.
export const neighbors = s => STEP[s].filter(Boolean);

// A piece is color + 2 * king: 1 black man, 2 white man, 3 black king, 4 white king.
export const pieceColor = p => p === 0 ? 0 : p % 2 ? BLACK : WHITE;
export const isKing = p => p > 2;
export const makePiece = (color, king = false) => color + (king ? 2 : 0);

export const DRAW_PLIES = 80; // forty moves each without a capture or a man moving

export class Board {
  // cells: piece per square, index 1-32 (0 unused). quiet: plies since a capture or a man's move.
  constructor(cells, turn = BLACK, quiet = 0) {
    this.cells = cells;
    this.turn = turn;
    this.quiet = quiet;
    this._moves = null;
  }

  static start() {
    const cells = new Uint8Array(33);
    for (const s of SQUARES) cells[s] = s <= 12 ? 1 : s >= 21 ? 2 : 0;
    return new Board(cells);
  }

  at(s) { return this.cells[s]; }
  pieces(color) { return SQUARES.filter(s => pieceColor(this.cells[s]) === color); }
  count(color) {
    let men = 0, kings = 0;
    for (const s of SQUARES) if (pieceColor(this.cells[s]) === color) isKing(this.cells[s]) ? kings++ : men++;
    return { men, kings, total: men + kings };
  }

  // The same position with the other side to move: for "what do they threaten?"
  passed() { return new Board(this.cells, other(this.turn), this.quiet); }

  // Two positions with the same key are the same for repetition.
  get key() { return this.turn + Array.from(this.cells.subarray(1)).join(''); }

  // Every legal move. A jump must be taken, and finished, when there is one.
  moves() {
    if (this._moves) return this._moves;
    const mine = this.pieces(this.turn);
    const jumps = mine.flatMap(s => this.jumpsFrom(s));
    return this._moves = jumps.length ? jumps : mine.flatMap(s => this.stepsFrom(s));
  }

  stepsFrom(from) {
    const piece = this.cells[from], color = pieceColor(piece);
    return (isKing(piece) ? ALL : FORWARD[color]).map(d => STEP[from][d]).filter(to => to && !this.cells[to])
      .map(to => ({ from, path: [to], captures: [], piece, crowns: !isKing(piece) && rowOf(to) === LAST_ROW[color] }));
  }

  // Whole jumps, each to its end: a man that reaches the last row is crowned and stops there.
  jumpsFrom(from) {
    const piece = this.cells[from], color = pieceColor(piece), out = [];
    const dirs = isKing(piece) ? ALL : FORWARD[color];
    const go = (at, path, captures) => {
      let more = false;
      for (const d of dirs) {
        const over = STEP[at][d], to = JUMP[at][d];
        if (!to || pieceColor(this.cells[over]) !== other(color) || captures.includes(over)) continue;
        if (this.cells[to] && to !== from) continue; // its own starting square is empty by now
        more = true;
        const crowns = !isKing(piece) && rowOf(to) === LAST_ROW[color];
        if (crowns) out.push({ from, path: [...path, to], captures: [...captures, over], piece, crowns });
        else go(to, [...path, to], [...captures, over]);
      }
      if (!more && captures.length) out.push({ from, path, captures, piece, crowns: false });
    };
    go(from, [], []);
    return out;
  }

  play(move) {
    const cells = this.cells.slice();
    cells[move.from] = 0;
    for (const c of move.captures) cells[c] = 0;
    cells[landing(move)] = move.crowns ? move.piece + 2 : move.piece;
    return new Board(cells, other(this.turn), move.captures.length || !isKing(move.piece) ? 0 : this.quiet + 1);
  }

  // The color that has won because the side to move can't, or 0.
  get winner() { return this.moves().length ? 0 : other(this.turn); }

  // Forsyth-Edwards notation as checkers programs write it: B:W21,22,K30:B1,2
  get fen() {
    const side = c => this.pieces(c).map(s => (isKing(this.cells[s]) ? 'K' : '') + s).join(',');
    return `${this.turn === BLACK ? 'B' : 'W'}:W${side(WHITE)}:B${side(BLACK)}`;
  }

  static fromFen(fen) {
    const [turn, ...sides] = fen.trim().replace(/\.$/, '').split(':');
    if (!/^[BW]$/.test(turn) || sides.length !== 2) throw new Error('That isn\'t a checkers position.');
    const cells = new Uint8Array(33);
    for (const side of sides) {
      const color = side[0] === 'B' ? BLACK : side[0] === 'W' ? WHITE : 0;
      if (!color) throw new Error('That isn\'t a checkers position.');
      for (const t of side.slice(1).split(',').map(x => x.trim()).filter(Boolean)) {
        const m = /^(K?)(\d{1,2})$/.exec(t), s = m && +m[2];
        if (!m || s < 1 || s > 32 || cells[s]) throw new Error(`"${t}" isn't a square that can be used.`);
        cells[s] = makePiece(color, !!m[1]);
      }
    }
    return new Board(cells, turn === 'B' ? BLACK : WHITE);
  }
}

export const landing = move => move.path[move.path.length - 1];
export const isJump = move => move.captures.length > 0;
export const sameMove = (a, b) => !!a && !!b && moveId(a) === moveId(b);
// Which move it is, exactly: two jumps can start and end on the same squares.
export const moveId = move => [move.from, ...move.path].join(isJump(move) ? 'x' : '-');
// "11-15" or "22x15x8". Every landing is written, so it always says which jump.
export const moveName = moveId;

export const findMove = (board, id) => board.moves().find(m => moveId(m) === id) || null;

// The moves a typed or saved text can mean: "11-15", "22x15", "22x15x8", "11 15".
export function parseMoves(board, text) {
  const nums = (String(text).match(/\d+/g) || []).map(Number);
  if (nums.length < 2) return [];
  const [from, ...path] = nums;
  const exact = board.moves().filter(m => m.from === from && m.path.join() === path.join());
  return exact.length ? exact : path.length === 1 ? board.moves().filter(m => m.from === from && landing(m) === path[0]) : [];
}

// The engine's four bitboards. It numbers squares 0-63 by row and column with
// its player 1 moving up the board, so White is its player 1.
export function toBits(board) {
  const bits = { p1: 0n, p2: 0n, p1k: 0n, p2k: 0n };
  const NAME = { 1: 'p2', 2: 'p1', 3: 'p2k', 4: 'p1k' };
  for (const s of SQUARES) if (board.cells[s]) bits[NAME[board.cells[s]]] |= 1n << BigInt(rowOf(s) * 8 + colOf(s));
  return { ...bits, player: board.turn === WHITE ? 1 : 2 };
}
export const fromBit = i => squareAt(Math.floor(i / 8), i % 8);
