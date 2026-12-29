// What a move does, as plain data, worked out from the board and from how play
// is expected to go. wording.js turns it into sentences. Every fact is proved
// by the position or by the expected line; when nothing can be proved, there
// is no fact. Pure.
import { BLACK, WHITE, SQUARES, colOf, isJump, isKing, landing, neighbors, other, pieceColor, rowOf } from './board.js';
import { WIN } from './analysis.js';

export const CENTER = new Set([14, 15, 18, 19]);
export const homeRow = color => color === BLACK ? 0 : 7;
const rowsToGo = (s, color) => color === BLACK ? 7 - rowOf(s) : rowOf(s);

// The pieces of `color` the other side could jump if it were to move now.
export function canBeJumped(board, color) {
  const b = board.turn === color ? board.passed() : board;
  return [...new Set(b.moves().flatMap(m => m.captures))].sort((a, b) => a - b);
}

// What happens along a line of play, for the side that starts it.
// Counting stops after two quiet plies in a row: what comes later isn't this move's doing.
export function outcome(board, line) {
  const me = board.turn, out = { took: 0, lost: 0, lostAt: [], tookAt: [], iCrown: false, theyCrown: null, plies: 0 };
  let b = board, quiet = 0, counting = true;
  line.forEach((m, i) => {
    const mine = b.turn === me;
    if (counting) {
      quiet = isJump(m) ? 0 : quiet + 1;
      if (quiet >= 2 && i > 0) counting = false;
      if (isJump(m)) {
        out.plies = i + 1;
        if (mine) { out.took += m.captures.length; out.tookAt.push(...m.captures); } else { out.lost += m.captures.length; out.lostAt.push(...m.captures); }
      }
      if (mine && m.crowns && i <= 2) out.iCrown = true;
    }
    if (!mine && m.crowns && out.theyCrown === null) out.theyCrown = { at: landing(m), ply: i };
    b = b.play(m);
  });
  const net = c => b.pieces(c).length - board.pieces(c).length;
  // A gain or a loss counts only if it still stands at the end of the line: a piece won and then given back isn't won.
  const now = out.took - out.lost, later = net(me) - net(other(me));
  return { ...out, net: now > 0 ? Math.max(0, Math.min(now, later)) : Math.min(0, Math.max(now, later)), end: b };
}

// entry: a move of analysis.js, with its line. best: the first choice, or null to leave out comparisons.
export function moveFacts(board, entry, best = null) {
  const { move } = entry, me = board.turn, them = other(me), at = landing(move), after = board.play(move), facts = [];
  const line = entry.line || [move], o = outcome(board, line), bo = best && best.id !== entry.id && best.line ? outcome(board, best.line) : null;
  const jumped = isJump(move);
  if (board.moves().length === 1) facts.push({ type: 'only' });
  if (!after.moves().length) facts.push({ type: 'ends' });
  else if (entry.score > WIN) facts.push({ type: 'winning' });
  else if (entry.score < -WIN && best && best.score >= -WIN) facts.push({ type: 'losing' });

  if (o.net >= 1) facts.push({ type: 'wins', jump: jumped, count: o.net, gave: o.lost, took: o.took, shot: !jumped && o.lost > 0, at: o.tookAt });
  else if (o.net <= -1) facts.push({ type: 'loses', count: -o.net, at: o.lostAt, reply: line[1] || null, worse: !bo || bo.net > o.net });
  else if (o.took && o.took === o.lost) facts.push({ type: 'trade', count: o.took });
  if (bo && bo.net >= 1 && bo.net > o.net) facts.push({ type: 'missed', count: bo.net, at: bo.tookAt, shot: !isJump(best.move) && bo.lost > 0 });

  if (move.crowns) facts.push({ type: 'crowns', at });
  else if (o.iCrown) facts.push({ type: 'willCrown' });
  if (o.theyCrown && o.theyCrown.ply <= 5 && (!bo || !bo.theyCrown || bo.theyCrown.ply > 7)) facts.push({ type: 'letsCrown', at: o.theyCrown.at });

  // Pieces that could have been jumped, and now can't, or not for free.
  if (!jumped && o.net >= 0) {
    const was = canBeJumped(board, me).filter(s => s !== move.from || !canBeJumped(after, me).includes(at));
    const now = new Set(canBeJumped(after, me)), saved = was.filter(s => !now.has(s));
    if (saved.length) facts.push({ type: 'saves', at: saved, moved: saved.includes(move.from) });
  }
  if (!jumped) {
    const near = neighbors(at).filter(s => s !== move.from && pieceColor(board.at(s)) === me);
    if (CENTER.has(at) && !CENTER.has(move.from)) facts.push({ type: 'center', at });
    if (rowOf(move.from) === homeRow(me) && !isKing(move.piece)) facts.push({ type: 'leavesHome', from: move.from, left: board.pieces(me).filter(s => rowOf(s) === homeRow(me) && !isKing(board.at(s)) && s !== move.from).length });
    // Standing right behind a piece closes the square a jump over it would land on. On the edge nothing can be jumped anyway.
    const edge = s => colOf(s) === 0 || colOf(s) === 7 || rowOf(s) === 0 || rowOf(s) === 7;
    const ahead = near.filter(s => rowsToGo(s, me) < rowsToGo(at, me) && !edge(s));
    if (ahead.length) facts.push({ type: 'supports', at: ahead });
    else if (near.length) facts.push({ type: 'joins', at: near });
    if (after.moves().length && after.moves().every(isJump)) facts.push({ type: 'forces', sacrifice: o.lost > 0 });
    if (isKing(move.piece) && board.pieces(them).length <= 4) facts.push({ type: 'kingActive' });
  }
  return facts;
}

// The men nearest to becoming kings: [{ at, rows }], the nearest first.
export const racers = (board, color) => board.pieces(color).filter(s => !isKing(board.at(s))).map(at => ({ at, rows: rowsToGo(at, color) })).sort((a, b) => a.rows - b.rows || a.at - b.at);

export { SQUARES, BLACK, WHITE };
