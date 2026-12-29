// Decides what the engine reads next, for the coach and for the AI's move, and
// what happens when a read fails. No DOM: the page passes in what it needs.
export const DEPTHS = { quick: { depths: [7, 11], ms: 1200 }, normal: { depths: [7, 11, 15], ms: 2500 }, deep: { depths: [9, 13, 17, 21], ms: 8000 } };

// { an } or { why }: 'stopped' (nobody needs it any more), 'engine' (it gave no
// answer, twice) or 'bug' (our own code failed: trying again would only fail again).
export async function tryRead(analyze, options, report = () => {}) {
  for (let again = false; ; again = true) {
    let an;
    try { an = await analyze(options); } catch (err) { report('bug', err); return { why: 'bug' }; }
    if (options.stopped()) return { why: 'stopped' };
    if (an) return { an };
    if (again) { report('engine', 'A position couldn\'t be read.'); return { why: 'engine' }; }
  }
}

// The coach's reads, one at a time. Reads nobody needs any more are stopped.
// A position that can't be read fully is marked (node.unread, node.noThreat),
// so it isn't tried forever, and the coach never judges a move from half a read.
// wanted(): [{ n, threat, priority }], the most urgent first. options(next, stopped): what analyze needs.
export function createReader({ analyze, wanted, options, down, onRead, report }) {
  let job = null;
  async function schedule() {
    const list = wanted(), [next] = list;
    if (job && (!next || next.priority > job.priority) && !list.some(w => w.n === job.n && w.threat === job.threat)) job.stop = true;
    if (job && !job.stop && next && next.priority > job.priority) job.stop = true;
    if ((job && !job.stop) || !next || down()) return;
    const mine = job = { ...next, stop: false }, { n, threat } = next;
    const give = an => {
      if (an && an.complete) n[threat ? 'threat' : 'analysis'] = an;
      else n[threat ? 'noThreat' : 'unread'] = true;
    };
    if (threat && !n.board.passed().moves().length) give(null);
    else {
      const { an, why } = await tryRead(analyze, options(next, () => mine.stop || !!down()), report);
      if (why !== 'stopped') give(an);
    }
    if (job === mine) job = null;
    onRead();
  }
  return { schedule, get busy() { return !!job; } };
}

const PAUSE_MS = 550; // the AI's move comes after a moment, so it can be followed

// The AI's turn. canPlay(n): it's to move at n. options(n, level, stopped): what analyze needs.
export function createOpponent({ analyze, node, gameId, level, canPlay, options, play, onStuck, report, now = () => Date.now(), wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  let at = null, stuck = null;
  async function turn() {
    const n = node();
    if (at === n || stuck === n || !canPlay(n)) return;
    at = n;
    const id = gameId(), lv = level(), start = now(), stopped = () => gameId() !== id || node() !== n;
    const { an } = await tryRead(analyze, options(n, lv, stopped), report);
    if (!stopped()) await wait(Math.max(0, PAUSE_MS - (now() - start)));
    if (at === n) at = null;
    if (stopped()) { if (node() === n || !at) turn(); return; }
    if (an) play(an, lv);
    else { stuck = n; onStuck(); }
  }
  return {
    turn,
    retry() { stuck = null; turn(); },
    reset() { at = stuck = null; },
    thinking: n => at === n,
    stuck: n => stuck === n,
    get busy() { return !!at; },
  };
}
