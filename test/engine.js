// The real engine, for tests and tools: runs in node just as in the page.
import { loadEngine, request } from '../src/engine-core.js';
const load = async file => loadEngine((await import(`../vendor/${file}.js`)).default);
export async function nodeEngine(file = 'marcher') {
  const run = await load(file);
  return job => Promise.resolve(run(request(job)));
}
