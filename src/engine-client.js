// The page's side of the engine workers: a queue of searches, shared by the AI
// and the coach, the most urgent first.
import { request } from './engine-core.js';

// How long to wait for an answer beyond the search's own time. A worker's first
// search waits for the engine to download too.
const GRACE_MS = 15000, FIRST_MS = 60000;
const isAnswer = r => !!r && [r.score, r.depth, r.from, r.to].every(Number.isInteger) && typeof r.done === 'boolean';

export class EnginePool {
  // onError(message, dead): a worker failed; dead when none are left.
  constructor({ size = 2, make, onError = () => {}, later = (f, ms) => setTimeout(f, ms), cancel = id => clearTimeout(id) }) {
    this.later = later;
    this.cancel = cancel;
    this.queue = [];
    this.id = 0;
    this.onError = onError;
    this.make = make;
    this.failures = 0;
    this.workers = Array.from({ length: size }, () => this.start());
  }

  start(slot = { worker: null, job: null }) {
    const worker = slot.worker = this.make();
    slot.job = null;
    slot.used = false;
    const answer = (error, result) => {
      const job = slot.job;
      slot.job = null;
      this.cancel(slot.timer);
      if (error) this.fail(slot, job, error);
      else { this.failures = 0; slot.used = true; job.resolve(result); }
      this.next();
    };
    worker.onmessage = e => { if (slot.worker === worker && slot.job && e.data.id === slot.job.id) answer(e.data.error || (isAnswer(e.data.result) ? '' : 'it gave an answer that makes no sense'), e.data.result); };
    slot.timeout = () => { if (slot.worker === worker && slot.job) answer('it stopped answering'); };
    worker.onerror = e => { if (slot.worker === worker) answer(e.message || 'it could not start'); };
    return slot;
  }

  // The search is tried once more in a fresh worker, then given up on (undefined).
  fail(slot, job, message) {
    slot.worker.terminate();
    if (++this.failures > 3) this.workers = this.workers.filter(w => w !== slot);
    else this.start(slot);
    this.onError(message, !this.workers.length);
    if (job && !job.retried && this.workers.length) { job.retried = true; this.queue.unshift(job); } else if (job) job.resolve(undefined);
    if (!this.workers.length) for (const j of this.queue.splice(0)) j.resolve(undefined);
  }

  next() {
    for (const slot of this.workers) {
      if (slot.job) continue;
      // A search nobody wants any more is dropped before it starts.
      while (this.queue.length && this.queue[0].stopped()) this.queue.shift().resolve(undefined);
      const job = this.queue.shift();
      if (!job) return;
      slot.job = job;
      slot.timer = this.later(slot.timeout, job.request.ms + (slot.used ? GRACE_MS : FIRST_MS));
      slot.worker.postMessage({ id: job.id, ...job.request });
    }
  }

  // A `search` for analysis.js. priority: higher goes first.
  searcher(priority, stopped = () => false) {
    return job => new Promise(resolve => {
      if (!this.workers.length) { resolve(undefined); return; }
      const item = { id: ++this.id, priority, stopped, resolve, request: request(job) };
      const at = this.queue.findIndex(q => q.priority < priority);
      this.queue.splice(at < 0 ? this.queue.length : at, 0, item);
      this.next();
    });
  }
}
