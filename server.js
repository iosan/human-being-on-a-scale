// Local server for working on the site, no dependencies:  npm start
// Only refresh site/manifest.json:                        npm run manifest
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, 'site');
const FRAMES = 'assets/human';
const PORT = Number(process.env.PORT) || 5173;
const IMAGE = /\.(png|webp|jpe?g|gif|avif|svg)$/i;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml',
};

const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });
function list(rel) {
  const entries = fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true });
  const names = (keep) => entries.filter(keep).map((e) => e.name).sort(byName);
  return {
    dirs: names((e) => e.isDirectory()),
    // "003_x2.webp" is shown twice
    frames: names((e) => e.isFile() && IMAGE.test(e.name))
      .flatMap((n) => Array(Number(n.match(/_x(\d+)\.\w+$/)?.[1] ?? 1)).fill(`${rel}/${n}`)),
  };
}

// "04_act_clap" -> "clap"; null for the way in and the way out
const actName = (dir) => dir.match(/^\d*_?act_(.+)$/i)?.[1] ?? null;

// { sequence: [{ act, frames: [path, ...] }, ...] }
function buildManifest() {
  const manifest = {};
  for (const seq of list(FRAMES).dirs) {
    const { dirs, frames } = list(`${FRAMES}/${seq}`);
    const subs = dirs.length
      ? dirs.map((d) => ({ act: actName(d), frames: list(`${FRAMES}/${seq}/${d}`).frames }))
      : [{ act: null, frames }];
    const usable = subs.filter((s) => s.frames.length);
    if (usable.length) manifest[seq] = usable;
  }
  fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 1));
}

buildManifest();
if (process.argv.includes('--manifest')) {
  console.log('manifest.json updated');
  process.exit();
}

http.createServer((req, res) => {
  const reply = (code, text = '') => { res.writeHead(code); res.end(text); };
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { return reply(400); }

  if (req.method === 'POST' && url === '/config.json') {
    // Requiring JSON keeps other websites from posting here.
    if (req.headers['content-type'] !== 'application/json') return reply(415);
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try {
        fs.writeFileSync(path.join(ROOT, 'config.json'), JSON.stringify(JSON.parse(body), null, 2) + '\n');
        reply(204);
      } catch (err) { reply(400, err.message); }
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405);

  try {
    if (url === '/manifest.json') buildManifest(); // new frames appear on reload
  } catch (err) { return reply(500, err.message); }
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT + path.sep)) return reply(403);
  fs.readFile(file, (err, data) => {
    if (err) return reply(404, 'Not found');
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
