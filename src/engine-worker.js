// One Marcher Engine in a worker: a search at a time, each { id, ...request }.
import { loadEngine } from './engine-core.js';

// A tiny module that is only valid where WebAssembly has SIMD.
const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 9, 1, 7, 0, 65, 0, 253, 15, 26, 11]));
const ready = import(simd ? '../vendor/marcher.js' : '../vendor/marcher-scalar.js').then(m => loadEngine(m.default));

onmessage = async e => {
  const { id, ...job } = e.data;
  try { postMessage({ id, result: (await ready)(job) }); } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
