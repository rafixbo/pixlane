// Regression tests for the v1.0.1 mobile fixes. A budget Android phone
// reported the studio as "not work": the upload box sat below an empty
// preview, blocked storage killed the module at boot, and several APIs
// missing on older Chrome/WebView had no fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { renderFilename } from '../public/js/core/naming.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const app = read('public/js/app.js');
const css = read('public/css/styles.css');
const html = read('public/index.html');
const sw = read('public/sw.js');

test('mobile: no optional chaining / nullish syntax in shipped JS (Chrome <80 parse)', () => {
  const files = ['public/js/app.js', ...readdirSync(new URL('../public/js/core/', import.meta.url))
    .filter((f) => f.endsWith('.js')).map((f) => `public/js/core/${f}`)];
  for (const file of files) {
    const src = read(file);
    assert.ok(!src.includes('?.'), `${file} must not use ?.`);
    assert.ok(!src.includes('??'), `${file} must not use ??`);
  }
});

test('mobile: storage access only through guarded helpers', () => {
  const direct = app.match(/localStorage\.(getItem|setItem)/g) || [];
  // Only the two helper bodies may touch localStorage directly.
  assert.equal(direct.length, 2);
  assert.ok(app.includes('function storageGet'));
  assert.ok(app.includes('function storageSet'));
});

test('mobile: Blob readers fall back to FileReader', () => {
  assert.ok(app.includes('readAsArrayBuffer'));
  assert.ok(app.includes('readAsText'));
  const calls = app.match(/\.arrayBuffer\(\)/g) || [];
  assert.equal(calls.length, 1, 'only the guarded helper may call arrayBuffer()');
});

test('mobile: roundRect has a manual-path fallback', () => {
  assert.ok(app.includes('function roundRectPath'));
  const calls = app.match(/ctx\.roundRect\(/g) || [];
  assert.equal(calls.length, 1, 'only the guarded helper may call ctx.roundRect()');
});

test('mobile: upload comes before preview in the phone layout', () => {
  assert.ok(!/\.stage\{[^}]*order:-1/.test(css), 'stage must not jump above the queue on mobile');
  assert.ok(html.indexOf('id="dropzone"') < html.indexOf('class="panel stage"'));
});

test('mobile: file inputs are not display:none and accept plain image/*', () => {
  assert.ok(!/id="fileInput"[^>]*\shidden(\s|>)/.test(html));
  assert.ok(html.includes('accept="image/*"'));
  assert.ok(css.includes('.visually-hidden'));
});

test('mobile: vh fallbacks precede dvh, rgba fallbacks precede color-mix', () => {
  assert.ok(css.indexOf('min-height:100vh') < css.indexOf('min-height:100dvh'));
  assert.ok(css.includes('max-height:52vh;max-height:52dvh'));
  for (const line of css.split('\n')) {
    if (line.includes('background:color-mix')) {
      assert.ok(/background:(var\(|rgba\()/.test(line.split('background:color-mix')[0]),
        `color-mix background needs a fallback first: ${line.trim()}`);
    }
  }
});

test('mobile: service worker is network-first with a bumped cache', () => {
  assert.ok(sw.includes("const CACHE = 'pixlane-v2'"));
  assert.ok(sw.indexOf('fetch(event.request)') < sw.indexOf('caches.match(event.request'),
    'network must be tried before cache so fixes reach phones');
});

test('mobile: canvas working size is capped for low-memory phones', () => {
  assert.ok(app.includes('MAX_PIXELS'));
});

test('naming: nullish template variables still render empty', () => {
  assert.equal(renderFilename('{name}-{preset}', { name: 'photo', preset: null }), 'photo');
  assert.equal(renderFilename('{name}', {}), 'image');
});
