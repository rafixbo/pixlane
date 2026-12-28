import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createServer } from '../server.js';

const execFileAsync = promisify(execFile);
const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(root, '..');

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('health endpoint reports ok and version', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.name, 'pixlane');
  assert.match(body.version, /^\d+\.\d+\.\d+$/);
});

test('index page serves with security headers and no-cache', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(res.headers.get('cache-control'), /no-cache/);
  const html = await res.text();
  assert.match(html, /Pixlane/);
  assert.doesNotMatch(html, /(?:href|src)="\/(?:css|js|icons)\//, 'asset paths must be relative for GitHub Pages');
});

test('static assets serve with correct MIME types', async () => {
  const css = await fetch(`${base}/css/styles.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const js = await fetch(`${base}/js/app.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  const manifest = await fetch(`${base}/manifest.webmanifest`);
  assert.equal(manifest.status, 200);
  const parsed = await manifest.json();
  assert.ok(parsed.icons.length >= 2);
});

test('missing files 404 and traversal is refused', async () => {
  const missing = await fetch(`${base}/nope.png`);
  assert.equal(missing.status, 404);
  const traversal = await fetch(`${base}/..%2fserver.js`);
  assert.notEqual(traversal.status, 200);
  const body = await traversal.text();
  assert.doesNotMatch(body, /createServer/);
});

test('SPA fallback serves index for extensionless routes', async () => {
  const res = await fetch(`${base}/studio/palette`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Pixlane/);
});

test('ETag revalidation returns 304', async () => {
  const first = await fetch(`${base}/favicon.svg`);
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const second = await fetch(`${base}/favicon.svg`, { headers: { 'If-None-Match': etag } });
  assert.equal(second.status, 304);
});

test('CLI --version and presets work', async () => {
  const { stdout: version } = await execFileAsync('node', [path.join(repo, 'bin/pixlane.js'), '--version']);
  assert.match(version, /pixlane \d+\.\d+\.\d+/);
  const { stdout: presets } = await execFileAsync('node', [path.join(repo, 'bin/pixlane.js'), 'presets']);
  assert.match(presets, /1200/);
  assert.match(presets, /512/);
});

test('CLI inspect reads a real PNG header', async () => {
  const logo = path.join(repo, 'docs/assets/logo.png');
  const { stdout } = await execFileAsync('node', [path.join(repo, 'bin/pixlane.js'), 'inspect', logo]);
  assert.match(stdout, /png/i);
  assert.match(stdout, /512/);
});

test('CLI plan computes preset output', async () => {
  const banner = path.join(repo, 'docs/assets/banner.png');
  const { stdout } = await execFileAsync('node', [path.join(repo, 'bin/pixlane.js'), 'plan', banner, '--preset', 'open-graph']);
  assert.match(stdout, /1200/);
});
