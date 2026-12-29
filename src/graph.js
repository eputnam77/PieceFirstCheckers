// The game graph: Black's chance to win after each move, with mistakes marked. Adapted from GoYomi.
const W = 600, H = 150, PAD = 6;
// points: [{ win: Black's chance or null, color: of a mistake or null, node }], current: the node on show.
export function renderGraph(el, points, current, onPick) {
  const n = Math.max(points.length - 1, 12), x = i => PAD + (i / n) * (W - 2 * PAD), y = v => PAD + (1 - v) * (H - 2 * PAD);
  let path = '', dots = '';
  points.forEach((p, i) => {
    if (p.win === null) return;
    path += `${path ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.win).toFixed(1)} `;
    if (p.color) dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(p.win).toFixed(1)}" r="5.5" fill="${p.color}" stroke="#fff" stroke-width="1.5"/>`;
  });
  const c = points.findIndex(p => p.node === current);
  const html = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="graph-svg"><rect width="${W}" height="${H / 2}" class="g-black"/><rect y="${H / 2}" width="${W}" height="${H / 2}" class="g-white"/>`
    + `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="g-mid"/>${c >= 0 ? `<line x1="${x(c)}" x2="${x(c)}" y1="0" y2="${H}" class="g-cur"/>` : ''}<path d="${path}" class="g-wr" vector-effect="non-scaling-stroke"/>${dots}</svg>`;
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  el.onclick = e => {
    const r = el.getBoundingClientRect(), i = Math.round(((e.clientX - r.left) / r.width * W - PAD) / (W - 2 * PAD) * n);
    const p = points[Math.max(0, Math.min(points.length - 1, i))];
    if (p) onPick(p.node);
  };
}
