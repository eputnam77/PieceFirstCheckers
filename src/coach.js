// AI levels, choosing the AI's move, and grading moves. Pure.
import { WIN, entryOf } from './analysis.js';

// Every level is Marcher Engine. The lower ones look less far ahead (depth),
// choose more loosely between moves (temp, in the engine's points: a man is
// about 170) and now and then don't look at all (miss). Measured in self-play
// with tools/levels.js.
export const LEVELS = [
  { name: 'Tin', blurb: 'Just learned the rules. Leaves pieces to be jumped.', depth: 1, temp: 130, miss: 0.45 },
  { name: 'Copper', blurb: 'Takes what it can, but walks into jumps.', depth: 1, temp: 80, miss: 0.22 },
  { name: 'Bronze', blurb: 'Looks before it moves, most of the time.', depth: 2, temp: 50, miss: 0.1 },
  { name: 'Silver', blurb: 'Rarely gives a piece away. Sees simple shots.', depth: 3, temp: 28, miss: 0.03 },
  { name: 'Gold', blurb: 'Sets traps, and punishes loose play.', depth: 4, temp: 14, miss: 0 },
  { name: 'Platinum', blurb: 'Strong. Sees most shots coming.', depth: 7, temp: 8, miss: 0 },
  { name: 'Diamond', blurb: 'Very strong. A draw is a good result.', depth: 11, temp: 5, miss: 0 },
  { name: 'Crown', blurb: 'Marcher Engine thinking as deeply as your device allows.', depth: 19, temp: 1, miss: 0, ms: 4000 },
];

export const levelSearch = level => ({ depths: level.depth > 11 ? [9, 15, level.depth] : [level.depth], ms: level.ms || 1500, lines: false });

// The AI's move from its read of the position.
export function chooseMove(an, level, random = Math.random) {
  const moves = an.moves;
  if (moves.length === 1) return moves[0].move;
  if (level.miss && random() < level.miss) return moves[Math.floor(random() * moves.length)].move;
  const weights = moves.map(m => Math.exp((Math.max(m.score, -WIN) - Math.max(moves[0].score, -WIN)) / level.temp));
  let left = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < moves.length; i++) if ((left -= weights[i]) < 0) return moves[i].move;
  return moves[0].move;
}

// One level up after a win (1), one down after a loss (-1), as in GoYomi.
export function nextLevel(level, result) {
  if (result > 0) return level < LEVELS.length - 1 ? { level: level + 1, step: 'up' } : { level, step: 'top' };
  if (result < 0) return level > 0 ? { level: level - 1, step: 'down' } : { level, step: 'bottom' };
  return { level, step: 'same' };
}

export const AUDIENCES = [{ key: 'beginner', label: 'New players' }, { key: 'improving', label: 'Improving players' }, { key: 'strong', label: 'Strong players' }];

export const GRADES = {
  only: { key: 'only', label: 'Only move', color: '#8a8f98' },
  best: { key: 'best', label: 'Best', color: '#2f9e61' },
  good: { key: 'good', label: 'Good', color: '#7ab648' },
  loose: { key: 'loose', label: 'Not the best', color: '#e2b93b' },
  mistake: { key: 'mistake', label: 'Mistake', color: '#e58a3c' },
  blunder: { key: 'blunder', label: 'Big mistake', color: '#e0564f' },
};
// How much of the chance to win a move may give away and still get the grade.
// New players get more room, so the coach talks about what matters most.
const LIMITS = { beginner: [0.05, 0.16, 0.28], improving: [0.04, 0.12, 0.24], strong: [0.025, 0.08, 0.18] };
const SAME = 0.012; // closer than this, two moves are equally good

// The grade of the move `id` in a read of the position before it.
export function gradeMove(an, id, audience = 'beginner') {
  const entry = entryOf(an, id);
  if (!entry) return null;
  const best = an.moves[0], loss = Math.max(0, best.win - entry.win), [good, loose, mistake] = LIMITS[audience];
  const key = an.moves.length === 1 ? 'only' : loss <= SAME ? 'best' : loss <= good ? 'good' : loss <= loose ? 'loose' : loss <= mistake ? 'mistake' : 'blunder';
  return { ...GRADES[key], loss, win: entry.win, flagged: key === 'mistake' || key === 'blunder', entry, best };
}

// The best moves worth showing: at most four, none of which would be graded worse than good.
export function hintsFor(an, audience) {
  if (!an) return [];
  return an.moves.map(m => ({ ...m, grade: gradeMove(an, m.id, audience) })).filter(m => ['only', 'best', 'good'].includes(m.grade.key)).slice(0, 4);
}

// The few mistakes most worth a look after a game, in the order they were played.
// graded: [{ ply, loss, flagged }]
export function keyMoments(graded, max = 3) {
  const picked = [];
  for (const g of graded.filter(g => g.flagged).sort((a, b) => b.loss - a.loss)) {
    if (picked.length < max && picked.every(p => Math.abs(p.ply - g.ply) >= 4)) picked.push(g);
  }
  return picked.sort((a, b) => a.ply - b.ply);
}
