// The settings and the game kept between visits. Whatever is in the storage,
// damaged, old or from somewhere else, this gives back something the page can
// start with. Pure but for the storage it is given (storage.js safeStorage).
import { BLACK, WHITE } from './board.js';
import { AUDIENCES, LEVELS } from './coach.js';
import { Game } from './game.js';
import { DEPTHS } from './reader.js';
import { THEMES } from './theme.js';
import { GUIDES } from './trainer.js';

export const KEY = 'pieceFirstCheckers.v1', DAMAGED = `${KEY}.damaged`;
const VERSION = 1; // of the saved data. Raise it when its shape changes, and keep reading the older ones.

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const flag = value => [value, v => typeof v === 'boolean'];
const oneOf = (value, list) => [value, v => list.includes(v)];
const keys = list => list.map(x => x.key);
// Each setting: its default, and what else it may be.
const SETTINGS = {
  level: [1, v => Number.isInteger(v) && v >= 0 && v < LEVELS.length],
  human: oneOf(BLACK, [0, BLACK, WHITE]),
  guide: oneOf('every', keys(GUIDES)),
  audience: oneOf('beginner', keys(AUDIENCES)),
  theme: oneOf('auto', THEMES),
  depth: oneOf('normal', Object.keys(DEPTHS)),
  rate: oneOf('1', ['0.8', '1', '1.2', '1.4']),
  findYourself: flag(false), ladder: flag(true), shortcuts: flag(true), sound: flag(true), speak: flag(false),
  movable: flag(true), danger: flag(false), grades: flag(true),
  folds: [{}, v => isObject(v) && Object.values(v).every(x => typeof x === 'boolean')],
};

export const cleanSettings = raw => Object.fromEntries(Object.entries(SETTINGS)
  .map(([k, [value, ok]]) => [k, isObject(raw) && Object.hasOwn(raw, k) && ok(raw[k]) ? raw[k] : structuredClone(value)]));

// { settings, game, gameId, counted, note }. note: what to tell the player when
// the game couldn't be read, or not all of it. The original is then kept under DAMAGED.
export function loadSaved(storage) {
  let text = null, d = null, game = null, note = '';
  try { text = storage.getItem(KEY); d = JSON.parse(text); } catch { /* told below */ }
  if (isObject(d) && d.game) {
    try { game = Game.load(d.game); } catch { /* told below */ }
    if (game && game.lost) note = `Part of your saved game was damaged. Its first ${game.line().length - 1} moves are here.`;
  }
  if (text && !game && (!isObject(d) || d.game)) note = 'Your saved game was damaged and couldn\'t be opened, so this is a new one.';
  if (note) try { storage.setItem(DAMAGED, text); } catch { /* no room for it */ }
  const kept = !!game;
  return { settings: cleanSettings(isObject(d) ? d.settings : null), game: game || new Game(), gameId: kept && typeof d.gameId === 'string' ? d.gameId : '', counted: kept && d.finished === true, note };
}

// `finished` is the name earlier versions gave `counted`.
export function writeSaved(storage, { settings, game, gameId, counted }) {
  try { storage.setItem(KEY, JSON.stringify({ v: VERSION, settings, game: game.save(), gameId, finished: counted })); return true; } catch { return false; }
}
