// Calls Marcher Engine (vendor/, WebAssembly): the same in a worker and in node.
import { toBits, fromBit } from './board.js';

export async function loadEngine(create, options) {
  const M = await create(options);
  // bits: board.js toBits. history: the same, for each position already played, oldest first.
  return function search({ bits, history, depth, ms }) {
    M._pf_history_clear();
    for (const h of history) M._pf_history_add(h.p1, h.p2, h.p1k, h.p2k, h.player);
    const t = performance.now();
    M._wasm_search(bits.p1, bits.p2, bits.p1k, bits.p2k, bits.player, ms / 1000, depth, -1);
    const r = M._wasm_result_ptr() >> 2, spent = performance.now() - t;
    // It also stops early when the result is proven or there's only one move: that is done too.
    return { from: fromBit(M.HEAP32[r]), to: fromBit(M.HEAP32[r + 1]), score: M.HEAP32[r + 2], depth: M.HEAP32[r + 3], done: M.HEAP32[r + 3] >= depth || spent < ms * 0.95 };
  };
}

// The history that can still come round again: back to the last capture or man's move.
export function request({ board, history = [], depth, ms }) {
  return { bits: toBits(board), history: history.slice(Math.max(0, history.length - board.quiet)).map(toBits), depth, ms };
}
