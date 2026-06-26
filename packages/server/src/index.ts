import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { PROTOCOL_VERSION } from '@diplomacy/shared';
import { initRooms } from './rooms';
import { handleConnection } from './ws';

const PORT = Number(process.env.PORT ?? 8787);
const CLIENT_DIST =
  process.env.CLIENT_DIST ?? fileURLToPath(new URL('../../client/dist', import.meta.url));
const serveStatic = existsSync(CLIENT_DIST);

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

initRooms();

const server = http.createServer(async (req, res) => {
  if (req.url === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION }));
    return;
  }
  if (!serveStatic) {
    res.writeHead(404);
    res.end();
    return;
  }
  // static file serving with SPA fallback
  const urlPath = (req.url ?? '/').split('?')[0]!;
  let filePath = join(CLIENT_DIST, normalize(urlPath));
  if (!filePath.startsWith(CLIENT_DIST)) filePath = CLIENT_DIST; // path traversal guard
  if (urlPath === '/' || !existsSync(filePath)) filePath = join(CLIENT_DIST, 'index.html');
  try {
    const body = await readFile(filePath);
    res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => handleConnection(ws));

server.listen(PORT, () => {
  console.log(`[server] http://localhost:${PORT} (ws: /ws)${serveStatic ? ' + static client' : ''}`);
});
