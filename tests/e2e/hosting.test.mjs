// Run with node --test tests/e2e/hosting.test.mjs. The server never binds an external interface.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, open, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDemoServer } from '../../hosting/server.mjs';

const asset = '/assets/app.js';
const bytes = Buffer.from('console.log("🌏")');
const tag = data => `"sha256-${createHash('sha256').update(data).digest('base64url')}"`;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'erp-host-'));
  const dir = join(root, 'public');
  const file = join(dir, asset);
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(dir, 'assets/bundled'), { recursive: true });
  await writeFile(join(dir, 'index.html'), 'Demo');
  await writeFile(file, bytes);
  const server = await createDemoServer(dir);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  function send(path, match, method = 'GET') {
    const headers = match ? { 'If-None-Match': match } : {};
    return new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port: server.address().port, path, headers, method },
        res => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('error', reject);
          res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        });
      req.on('error', reject);
      req.end();
    });
  }
  return { root, dir, file, send };
}

test('content validators survive version queries and preserve cache and security headers', async t => {
  const { send } = await fixture(t);
  const { code, body, headers } = await send(asset + '?v=abc');
  assert.equal(code, 200);
  assert.deepEqual(body, bytes);
  assert.equal(headers.etag, tag(bytes));
  assert.equal(headers['content-length'], String(bytes.length));
  assert.equal(headers['cache-control'], 'no-cache');
  for (const match of [headers.etag, 'W/' + headers.etag, '*', `"a,b", W/${headers.etag}, "x"`]) {
    for (const method of ['GET', 'HEAD']) {
      const warm = await send(asset + '?v=def', match, method);
      assert.equal(warm.code, 304);
      assert.equal(warm.body.length, 0);
      assert.equal(warm.headers['content-length'], undefined);
      for (const name of ['etag', 'cache-control', 'content-security-policy', 'referrer-policy',
        'strict-transport-security', 'x-content-type-options']) {
        assert.ok(headers[name]);
        assert.equal(warm.headers[name], headers[name]);
      }
    }
  }
  for (const invalid of ['"old"', 'W/"other"', headers.etag.slice(1, -1), headers.etag + ', broken', '*, "other"']) {
    const response = await send(asset, invalid);
    assert.equal(response.code, 200);
    assert.deepEqual(response.body, bytes);
  }
});

test('same size and restored mtime cannot hide in-place and atomic changes', async t => {
  const { send, file } = await fixture(t);
  const fixed = new Date('2025-01-01T00:00:00Z');
  await writeFile(file, 'old!');
  await utimes(file, fixed, fixed);
  let previous = (await send(asset)).headers.etag;
  for (const [target, data] of [[file, 'edit'], [file + '.tmp', 'move']]) {
    await writeFile(target, data);
    await utimes(target, fixed, fixed);
    if (target !== file) await rename(target, file);
    const changed = await send(asset, previous);
    assert.equal(changed.code, 200);
    assert.equal(changed.body.toString(), data);
    assert.equal(changed.headers.etag, tag(data));
    previous = changed.headers.etag;
  }
  await rm(file);
  assert.equal((await send(asset, previous)).code, 404);
});

test('concurrent cold HEAD requests stream one hash and warm checks reuse it', async t => {
  const { send, dir } = await fixture(t);
  const path = '/assets/bundled/module-HASH.wasm';
  const big = Buffer.alloc(1024 * 1024, 0xa5);
  await writeFile(join(dir, path), big);
  const handle = await open(join(dir, path));
  const streams = t.mock.method(Object.getPrototypeOf(handle), 'createReadStream');
  await handle.close();
  const cold = await Promise.all(Array.from({ length: 8 }, (_, i) => send(path + '?v=' + i, null, 'HEAD')));
  for (const res of cold) {
    assert.equal(res.code, 200);
    assert.equal(res.body.length, 0);
    assert.equal(res.headers['content-length'], String(big.length));
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(res.headers.etag, tag(big));
  }
  assert.equal((await send(path, tag(big))).code, 304);
  assert.equal(streams.mock.callCount(), 1);
  assert.deepEqual((await send(path)).body, big);
});

test('a hashing failure returns no validator and can be retried', async t => {
  const { send, file } = await fixture(t);
  const handle = await open(file);
  t.mock.method(Object.getPrototypeOf(handle), 'createReadStream', () => {
    throw new Error('simulated read failure');
  }, { times: 1 });
  await handle.close();
  const res = await send(asset, tag(bytes));
  assert.equal(res.code, 500);
  assert.equal(res.headers.etag, undefined);
  assert.equal((await send(asset, tag(bytes))).code, 304);
});

test('conditional headers cannot bypass routing, file boundaries or health probes', async t => {
  const { send, root, dir } = await fixture(t);
  await writeFile(join(root, 'outside.js'), bytes);
  await symlink(join(root, 'outside.js'), join(dir, 'assets/link.js'));
  for (const [path, code] of [['/assets/%2e%2e/outside.js', 400], ['/assets/%00', 400],
    ['/assets/link.js', 404], ['/api/missing', 404], ['/db/missing', 404], ['/healthz', 200], ['/_health', 200]]) {
    const res = await send(path, '*');
    assert.equal(res.code, code, path);
    assert.equal(res.headers.etag, undefined);
  }
  assert.equal((await send(asset, '*', 'POST')).code, 405);
  const shell = await send('/');
  assert.equal(shell.headers.etag, tag('Demo'));
  assert.equal((await send('/dashboard', shell.headers.etag)).code, 304);
});

test('an in-place change during hashing cannot publish a stale validator', async t => {
  const { send, file } = await fixture(t);
  const handle = await open(file);
  const prototype = Object.getPrototypeOf(handle);
  const original = prototype.createReadStream;
  t.mock.method(prototype, 'createReadStream', function (...args) {
    writeFileSync(file, 'different bytes');
    return original.apply(this, args);
  }, { times: 1 });
  await handle.close();
  const racing = await send(asset, tag(bytes));
  assert.equal(racing.code, 500);
  assert.equal(racing.headers.etag, undefined);
  const retry = await send(asset, tag(bytes));
  assert.equal(retry.code, 200);
  assert.equal(retry.headers.etag, tag(retry.body));
  assert.equal(retry.body.toString(), 'different bytes');
});

test('eviction recomputes a tag and never changes its value', async t => {
  const { send, dir, file } = await fixture(t);
  const handle = await open(file);
  const streams = t.mock.method(Object.getPrototypeOf(handle), 'createReadStream');
  await handle.close();
  const first = await send(asset, null, 'HEAD');
  for (let index = 0; index < 512; index++) {
    const path = '/assets/' + index + '.js';
    await writeFile(join(dir, path), bytes);
    assert.equal((await send(path, null, 'HEAD')).code, 200);
  }
  const before = streams.mock.callCount();
  const warm = await send(asset, first.headers.etag);
  assert.equal(warm.code, 304);
  assert.equal(streams.mock.callCount(), before + 1);
});
