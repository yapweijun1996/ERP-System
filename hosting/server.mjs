// Static ERP demo hosting for Cloud Run. The browser runs the PGlite database.
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const publicDir = await realpath(resolve(process.env.PUBLIC_DIR || join(import.meta.dirname, '../web/dist')));
const port = Number(process.env.PORT || 8080);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.sql': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const baseHeaders = {
  'Content-Security-Policy': "frame-ancestors 'self' https://os.pomelostem.com",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
};

function requestPath(url) {
  try {
    const path = decodeURIComponent(url.split('?')[0]);
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('\0')) return null;
    if (path.split('/').some(segment => segment.startsWith('.'))) return null;
    return path;
  } catch {
    return null;
  }
}

async function findFile(path) {
  try {
    const file = await realpath(join(publicDir, path));
    if (!file.startsWith(publicDir + sep)) return null;
    const info = await stat(file);
    return info.isFile() ? { file, size: info.size } : null;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function isSpaRoute(path) {
  return !extname(path) && !/^\/(assets|db|icons|api)(\/|$)/.test(path);
}

function textResponse(req, res, status, message, headers) {
  res.writeHead(status, {
    ...baseHeaders,
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache',
    ...headers,
  });
  res.end(req.method === 'HEAD' ? undefined : message);
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return textResponse(req, res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  }
  let path = requestPath(req.url || '/');
  if (!path) return textResponse(req, res, 400, 'Invalid path');
  if (path === '/healthz' || path === '/_health') return textResponse(req, res, 200, 'ok');

  try {
    if (path === '/') path = '/index.html';
    let target = await findFile(path);
    if (!target && isSpaRoute(path)) {
      path = '/index.html';
      target = await findFile(path);
    }
    if (!target) return textResponse(req, res, 404, 'Not found');

    res.writeHead(200, {
      ...baseHeaders,
      'Content-Type': contentTypes[extname(path)] || 'application/octet-stream',
      'Content-Length': target.size,
      // Only Vite's content-hashed outputs use this directory. Public assets keep their original names.
      'Cache-Control': path.startsWith('/assets/bundled/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(target.file), res);
  } catch {
    if (res.headersSent) res.destroy();
    else textResponse(req, res, 500, 'Unable to serve file');
  }
});

server.listen(port, '0.0.0.0', () => console.log(`ERP listening on ${port}`));
