// Static ERP demo hosting for Cloud Run. The browser runs the PGlite database.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const MAX_VALIDATORS = 512;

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

async function findFile(publicDir, path) {
  try {
    const file = await realpath(join(publicDir, path));
    if (!file.startsWith(publicDir + sep)) return null;
    const info = await stat(file);
    return info.isFile() ? file : null;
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

// Metadata only invalidates cached work. Only the representation bytes determine the tag.
function fileStamp({ dev, ino, size, mtimeNs, ctimeNs }) {
  return [dev, ino, size, mtimeNs, ctimeNs].join(':');
}

async function hashFile(handle, stamp) {
  const hash = createHash('sha256');
  for await (const chunk of handle.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
  if (fileStamp(await handle.stat({ bigint: true })) !== stamp) throw new Error('File changed during hashing');
  return `"sha256-${hash.digest('base64url')}"`;
}

async function validator(cache, file, handle, info) {
  const stamp = fileStamp(info);
  const previous = cache.get(file);
  if (previous?.stamp === stamp) return previous.tag;
  // Concurrent first visits share one streaming hash. Query parameters never grow the cache.
  const tag = hashFile(handle, stamp);
  cache.set(file, { stamp, tag });
  if (cache.size > MAX_VALIDATORS) cache.delete(cache.keys().next().value);
  try {
    return await tag;
  } catch (error) {
    if (cache.get(file)?.tag === tag) cache.delete(file);
    throw error;
  }
}

function matchesIfNoneMatch(value, tag) {
  if (!value) return false;
  if (value.trim() === '*') return true;
  // Weak comparison for GET and HEAD. A quoted opaque tag can itself contain commas.
  const item = /[ \t]*(?:W\/)?("[\x21\x23-\x7e\x80-\xff]*")[ \t]*(?:,|$)/y;
  let matched = false;
  while (item.lastIndex < value.length) {
    const part = item.exec(value);
    if (!part) return false;
    if (part[1] === tag) matched = true;
  }
  return matched;
}

async function serve(req, res, publicDir, cache) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return textResponse(req, res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  }
  let path = requestPath(req.url || '/');
  if (!path) return textResponse(req, res, 400, 'Invalid path');
  if (path === '/healthz' || path === '/_health') return textResponse(req, res, 200, 'ok');

  try {
    if (path === '/') path = '/index.html';
    let target = await findFile(publicDir, path);
    if (!target && isSpaRoute(path)) {
      path = '/index.html';
      target = await findFile(publicDir, path);
    }
    if (!target) return textResponse(req, res, 404, 'Not found');

    // Keep hashing and delivery on the same open file, even across an atomic replacement.
    const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat({ bigint: true });
      if (!info.isFile()) throw new Error('Expected regular file');
      const etag = await validator(cache, target, handle, info);
      const headers = {
        ...baseHeaders,
        ETag: etag,
        'Content-Type': contentTypes[extname(path)] || 'application/octet-stream',
        // Only Vite's content-hashed outputs use this directory. Public assets keep their original names.
        'Cache-Control': path.startsWith('/assets/bundled/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      };
      if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
        res.writeHead(304, headers);
        return res.end();
      }
      res.writeHead(200, { ...headers, 'Content-Length': info.size.toString() });
      if (req.method === 'HEAD') return res.end();
      await pipeline(handle.createReadStream({ start: 0, autoClose: false }), res);
    } finally {
      await handle.close();
    }
  } catch {
    if (res.headersSent) res.destroy();
    else textResponse(req, res, 500, 'Unable to serve file');
  }
}

export async function createDemoServer(directory) {
  const publicDir = await realpath(directory);
  const cache = new Map();
  return createServer((req, res) => serve(req, res, publicDir, cache));
}

if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === import.meta.filename)) {
  const port = Number(process.env.PORT || 8080);
  const server = await createDemoServer(process.env.PUBLIC_DIR || join(import.meta.dirname, '../web/dist'));
  server.listen(port, '0.0.0.0', () => console.log(`ERP listening on ${port}`));
}
