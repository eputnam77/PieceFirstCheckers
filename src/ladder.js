// The level goes up after a win and down after a loss: once a game, for its
// first result. Looking back through a finished game, or taking a move back and
// ending it another way, doesn't count again. Pure.
import { LEVELS, nextLevel } from './coach.js';

// result: 1 you won, -1 you lost, 0 a draw or a study game. on: the player lets the level change.
// Returns { level, note, counted }: note is what to say about it, counted is kept with the game.
export function countResult({ result, on, level, counted }) {
  if (counted) return { level, note: on ? 'Your level follows the first result of each game, so this one doesn\'t change it.' : '', counted };
  if (!on || !result) return { level, note: '', counted: true };
  const next = nextLevel(level, result), { name } = LEVELS[next.level];
  const note = { up: `Next game is a level up: ${name}.`, down: `Next game is a level down: ${name}.`, top: 'That was the top level.', bottom: 'Next game stays at the first level.' }[next.step];
  return { level: next.level, note, counted: true };
}
