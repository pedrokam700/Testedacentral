import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve, sep, extname} from 'node:path';

const host = '127.0.0.1';
const port = 8876;
const root = fileURLToPath(new URL('./dist/', import.meta.url)).replace(/[\\/]$/, '');
const settings = await readFile(new URL('./firebase.local.json', import.meta.url), 'utf8').catch(() => 'null');
const types = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webmanifest':'application/manifest+json'};
createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "connect-src 'self' https:; object-src 'none'; base-uri 'self'");
  if (request.headers.host !== host + ':' + port || request.method !== 'GET') {
    response.writeHead(403).end(); return;
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://' + request.headers.host).pathname); }
  catch { response.writeHead(400).end(); return; }
  if (pathname === '/central-api-settings.json') {
    response.setHeader('Content-Type', 'application/json');
    response.end(settings); return;
  }
  const filename = resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
  const type = types[extname(filename)];
  if (!filename.startsWith(root + sep) || !type) {
    response.writeHead(404).end(); return;
  }
  try {
    const bytes = await readFile(filename);
    response.setHeader('Content-Type', type);
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
}).listen(port, host, () => console.log('Central API · http://' + host + ':' + port + '/Central-de-Controle-/'));
