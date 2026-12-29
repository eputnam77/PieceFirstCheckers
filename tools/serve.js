// A small static server for playing from source or from dist/: node tools/serve.js [folder] [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
export const serve = (root, port = 0) => new Promise(done => {
  const server = createServer(async (req, res) => {
    let file;
    try { file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html')); } catch { res.writeHead(400).end(); return; }
    if (!file.startsWith(path.resolve(root) + path.sep)) { res.writeHead(403).end(); return; }
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => done(server));
});
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await serve(path.resolve(process.argv[2] || '.'), +process.argv[3] || 8080);
  console.log(`http://localhost:${server.address().port}/`);
}
