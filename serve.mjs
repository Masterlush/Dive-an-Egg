// Minimal static server for the Egg Dive preview (binds 0.0.0.0).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';

const root = process.cwd();
const PORT = process.env.PORT || 4173;
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.rbxlx': 'application/xml',
  '.md': 'text/markdown; charset=utf-8',
};

createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '/egg-dive.html') urlPath = '/egg-dive.html';
    const file = join(root, urlPath.replace(/^\/+/, ''));
    if (!file.startsWith(root)) throw new Error('nope');
    const info = await stat(file);
    if (info.isDirectory()) throw new Error('dir');
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Egg Dive preview on http://0.0.0.0:${PORT}/`);
});
