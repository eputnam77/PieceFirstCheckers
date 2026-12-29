// What went wrong lately, kept in the page only, so a player can send it if
// they choose. Nothing is sent from here. Pure.
const KEPT = 50;
const textOf = err => String(err && (err.stack || err.message) || err || 'unknown').slice(0, 600);

export function createLog({ now = () => new Date() } = {}) {
  let entries = [];
  return {
    get entries() { return entries; },
    // kind: 'bug', 'engine' or 'storage'. The same thing again only adds to its count.
    add(kind, err) {
      const text = textOf(err), last = entries.at(-1);
      if (last && last.kind === kind && last.text === text) last.times++;
      else entries = [...entries, { at: now().toISOString(), kind, text, times: 1 }].slice(-KEPT);
    },
    // about: { name: value } to put at the top.
    report(about = {}) {
      return ['PieceFirst Checkers problem report', ...Object.entries(about).map(([k, v]) => `${k}: ${v}`), '',
        ...(entries.length ? entries.map(e => `${e.at} ${e.kind}${e.times > 1 ? ` (${e.times} times)` : ''}: ${e.text}`) : ['No problems recorded since the page was opened.'])].join('\n');
    },
  };
}
