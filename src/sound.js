// Sound effects, synthesized with ZzFX (src/zzfx.js). No audio files. From GoYomi.
import { ZZFX, ZZFXSound } from './zzfx.js';

const SOUNDS = {
  move: new ZZFXSound([, .2, , , , .03, 4, 1.4, , , , , , , , , , , , 3e3]),
  capture: new ZZFXSound([.7, .3, 2800, , .01, .01, 4, 1.5, , , , , , , , , , .6, , , 5e3]),
  crown: new ZZFXSound([.7, , 660, .01, .05, .2, , 1.6, , , 220, .06]),
  illegal: new ZZFXSound([.8, .3, 340, .01, , .02, , .8, -10, , , , , 1, , , , .5, .02]),
  undo: new ZZFXSound([.5, , 660, , , , 1, , 20]),
  win: new ZZFXSound([, , , .01, , .9, , 2, , -40, 40, , .1]),
  lose: new ZZFXSound([, , 520, .01, , .9, , 2, , 40, -40, , .1]),
};
let enabled = true;
export const setSoundEnabled = on => { enabled = !!on; };

// Browsers only let audio start after the player has done something.
export function playSound(name, pitch = 1) {
  if (!enabled || (navigator.userActivation && !navigator.userActivation.hasBeenActive) || !ZZFX.audioContext) return;
  if (ZZFX.audioContext.state === 'suspended') ZZFX.audioContext.resume();
  try { SOUNDS[name].play(1, pitch); } catch { /* audio unavailable */ }
}
// A piece lands; what it took rattles off after it.
export function moveSound(move, opponent) {
  const pitch = opponent ? 1.2 : 1;
  playSound('move', pitch);
  move.captures.forEach((_, i) => setTimeout(() => playSound('capture', pitch), 110 + i * 90));
  if (move.crowns) setTimeout(() => playSound('crown', pitch), 220);
}
