// The page's side of the engine workers: a queue of searches, shared by the AI
// and the coach, the most urgent first.
import { request } from './engine-core.js';

export class EnginePool {
  constructor({ size = 2, make, onError = () => {} }) {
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
    const answer = (error, result) => {
      const job = slot.job;
      slot.job = null;
      if (error) this.fail(slot, job, error);
      else { this.failures = 0; job.resolve(result); }
      this.next();
    };
    worker.onmessage = e => { if (slot.worker === worker && slot.job && e.data.id === slot.job.id) answer(e.data.error, e.data.result); };
    worker.onerror = e => { if (slot.worker === worker) answer(e.message || 'it could not start'); };
    return slot;
  }

  // The search is tried once more in a fresh worker, then given up on (undefined).
  fail(slot, job, message) {
    slot.worker.terminate();
    if (++this.failures > 3) { this.workers = this.workers.filter(w => w !== slot); this.onError(message, !this.workers.length); }
    else this.start(slot);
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
