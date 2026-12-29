// The picture guide in Learn: the pieces, the words the coach uses, and its marks
// on the board. Plain HTML from pure functions. The pieces are the board's own:
// their colors (gB, gW) and arrowheads (mG, mB) are defined in view.js.
export const CROWN = 'M-22 15 L-26 -13 L-12 -1 L0 -19 L12 -1 L26 -13 L22 15 Z';
export const pieceArt = (dark, king) => `<circle r="40" fill="url(#${dark ? 'gB' : 'gW'})" stroke="${dark ? '#000' : '#a8946e'}" stroke-width="2"/><circle r="30" fill="none" stroke="${dark ? '#6b6661' : '#b5a482'}" stroke-width="2.5"/>${king ? `<path d="${CROWN}" fill="${dark ? '#f2c14e' : '#a8701a'}" stroke="${dark ? '#7a5a12' : '#5d3c08'}" stroke-width="2" stroke-linejoin="round"/>` : ''}`;

// Part of a board, `size` squares each way. The bottom left square is dark unless `light`.
// Places are [column, row] from the top left.
const at = ([c, r]) => `translate(${c * 100 + 50} ${r * 100 + 50})`;
function scene({ size = 3, light = false, pieces = [], tint = [], over = '' }) {
  const side = size * 100;
  let out = `<rect width="${side}" height="${side}" fill="#eed9b2"/>`;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if ((r + c) % 2 === (light ? 1 : 0)) out += `<rect x="${c * 100}" y="${r * 100}" width="100" height="100" fill="#7d9b6a"/>`;
  for (const [c, r] of tint) out += `<rect x="${c * 100}" y="${r * 100}" width="100" height="100" fill="#ffd43b" fill-opacity=".55"/>`;
  for (const [place, dark, king] of pieces) out += `<g transform="${at(place)}">${pieceArt(dark, king)}</g>`;
  return `<svg viewBox="0 0 ${side} ${side}" aria-hidden="true">${out}${over}</svg>`;
}
const pair = king => `<svg viewBox="0 0 200 100" class="two" aria-hidden="true"><g transform="translate(52 50)">${pieceArt(true, king)}</g><g transform="translate(148 50)">${pieceArt(false, king)}</g></svg>`;
const arrow = (points, green, width) => `<polyline points="${points}" stroke="${green ? '#2f9e61' : '#1c7ed6'}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none" marker-end="url(#${green ? 'mG' : 'mB'})"/>`;
const mark = over => `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#7d9b6a"/>${over}</svg>`;
const man = `<g transform="translate(50 50)">${pieceArt(true, false)}</g>`, ring = color => `${man}<circle cx="50" cy="50" r="45" fill="none" stroke="${color}" stroke-width="10"/>`;

export const WORDS = [
  ['Man', pair(false), 'An ordinary piece. It moves one square diagonally forward.'],
  ['King', pair(true), 'A piece with a crown. It moves one square diagonally, forward or back.'],
  ['Jump', scene({ pieces: [[[0, 2], true, false], [[1, 1], false, false]], over: arrow('50,250 250,50', false, 18) }), 'Go over an enemy piece to the empty square behind it, and take it. If you can jump, you must.'],
  ['King row', scene({ tint: [[0, 0], [2, 0]], pieces: [[[1, 1], true, false]] }), 'The far row. A man that gets there becomes a king.'],
  ['Double corner', scene({ light: true, tint: [[2, 1], [1, 2]], pieces: [[[2, 1], true, true]] }), 'The two corners with two dark squares. A lone king is safest there.'],
  ['Shot', scene({ size: 5, pieces: [[[0, 4], true, false], [[1, 3], false, false], [[3, 1], false, false]], over: arrow('50,450 250,250 450,50', false, 26) }), 'Give up a piece so that you can jump more of theirs, like these two.'],
];
export const MARKS = [
  ['Lighter square', mark(`<rect width="100" height="100" fill="#fff" fill-opacity=".3"/>${man}`), 'This piece can move.'],
  ['Yellow dot', mark('<circle cx="50" cy="50" r="17" fill="#ffd43b" stroke="#6b5200" stroke-width="3"/>'), 'The piece you picked can go here.'],
  ['Blue square', mark(`<rect width="100" height="100" fill="#1c7ed6" fill-opacity=".4"/>${man}`), 'A clue: a piece worth a look.'],
  ['Orange ring', mark(ring('#f08c00')), 'Look here before you move.'],
  ['Red dashes', mark(`${man}<circle cx="50" cy="50" r="45" fill="none" stroke="#e03131" stroke-width="8" stroke-dasharray="18 10"/>`), 'This piece could be jumped.'],
  ['Green arrow', mark(arrow('22,78 74,26', true, 12)), 'The best move. Blue arrows are good too.'],
];
const list = items => `<dl class="gallery">${items.map(([name, art, about]) => `<div>${art}<dt>${name}</dt><dd>${about}</dd></div>`).join('')}</dl>`;
export const galleryHtml = () => `${list(WORDS)}<h3>Marks on the board</h3>${list(MARKS)}
  <p><b>Move names</b> are square numbers: 11-15 goes from square 11 to square 15, and 18x25 is a jump.</p>`;
