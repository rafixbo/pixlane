import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sniffFormat, formatBytes, savingsPercent, mimeForFormat, formatForMime, extForFormat } from '../public/js/core/format.js';
import { fitWithin, fillCrop, resizeByPercent, aspectLabel, clampRect, rotatedSize } from '../public/js/core/geometry.js';
import { SOCIAL_PRESETS, ICON_SIZES, RECIPES, getSocialPreset, getRecipe } from '../public/js/core/presets.js';
import { rgbToHex, hexToRgb, relativeLuminance, contrastRatio, bestTextOn, averageColor, medianCutPalette, paletteToCss, paletteToTailwind } from '../public/js/core/palette.js';
import { computeHistogram } from '../public/js/core/histogram.js';
import { parseExif, orientationTransform } from '../public/js/core/exif.js';
import { crc32, createZip } from '../public/js/core/zip.js';
import { buildIco } from '../public/js/core/ico.js';
import { optimizeSvg, svgDimensions } from '../public/js/core/svg.js';
import { sanitizeFilename, renderFilename, dedupeNames } from '../public/js/core/naming.js';
import { findQualityForTarget, planDownscaleSteps } from '../public/js/core/target.js';
import { defaultSettings, validateSettings, mergeSettings } from '../public/js/core/settings.js';

const enc = (s) => new TextEncoder().encode(s);
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function pngHeader(w, h) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const dv = new DataView(b.buffer);
  dv.setUint32(8, 13); b.set(enc('IHDR'), 12);
  dv.setUint32(16, w); dv.setUint32(20, h); b[24] = 8; b[25] = 6;
  return b;
}
function jpegHeader(w, h) {
  // SOI, APP0 (JFIF), SOF0 with dimensions, EOI.
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...enc('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}

test('format: PNG header', () => {
  const r = sniffFormat(pngHeader(1920, 1080));
  assert.equal(r.format, 'png'); assert.equal(r.width, 1920); assert.equal(r.height, 1080);
  assert.equal(r.mime, 'image/png'); assert.equal(r.ext, 'png');
});
test('format: JPEG SOF scan skips APP0', () => {
  const r = sniffFormat(jpegHeader(4032, 3024));
  assert.equal(r.format, 'jpeg'); assert.equal(r.width, 4032); assert.equal(r.height, 3024); assert.equal(r.ext, 'jpg');
});
test('format: GIF logical screen', () => {
  const b = concat(enc('GIF89a'), new Uint8Array([0x40, 0x01, 0xc8, 0x00, 0, 0, 0]));
  const r = sniffFormat(b);
  assert.equal(r.format, 'gif'); assert.equal(r.width, 320); assert.equal(r.height, 200);
});
test('format: WebP VP8X, VP8L and VP8', () => {
  const vp8x = new Uint8Array(30);
  vp8x.set(enc('RIFF'), 0); vp8x.set(enc('WEBP'), 8); vp8x.set(enc('VP8X'), 12);
  const w1 = 1279, h1 = 719; // stored minus one
  vp8x.set([w1 & 255, (w1 >> 8) & 255, (w1 >> 16) & 255, h1 & 255, (h1 >> 8) & 255, (h1 >> 16) & 255], 24);
  assert.deepEqual([sniffFormat(vp8x).width, sniffFormat(vp8x).height], [1280, 720]);

  const vp8l = new Uint8Array(25);
  vp8l.set(enc('RIFF'), 0); vp8l.set(enc('WEBP'), 8); vp8l.set(enc('VP8L'), 12); vp8l[20] = 0x2f;
  const bits = (99) | (49 << 14); // 100x50 minus one
  new DataView(vp8l.buffer).setUint32(21, bits, true);
  assert.deepEqual([sniffFormat(vp8l).width, sniffFormat(vp8l).height], [100, 50]);

  const vp8 = new Uint8Array(30);
  vp8.set(enc('RIFF'), 0); vp8.set(enc('WEBP'), 8); vp8.set(enc('VP8 '), 12);
  const dv = new DataView(vp8.buffer);
  dv.setUint16(26, 640, true); dv.setUint16(28, 480, true);
  assert.deepEqual([sniffFormat(vp8).format, sniffFormat(vp8).width, sniffFormat(vp8).height], ['webp', 640, 480]);
});
test('format: BMP, ICO, AVIF, SVG, unknown', () => {
  const bmp = new Uint8Array(54); bmp.set(enc('BM'), 0);
  const dv = new DataView(bmp.buffer);
  dv.setUint32(14, 40, true); dv.setInt32(18, 800, true); dv.setInt32(22, -600, true);
  assert.deepEqual([sniffFormat(bmp).format, sniffFormat(bmp).width, sniffFormat(bmp).height], ['bmp', 800, 600]);

  const ico = new Uint8Array([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
  assert.deepEqual([sniffFormat(ico).format, sniffFormat(ico).width], ['ico', 32]);
  const ico256 = new Uint8Array(ico); ico256[6] = 0; ico256[7] = 0;
  assert.equal(sniffFormat(ico256).width, 256);

  const avif = concat(new Uint8Array([0, 0, 0, 24]), enc('ftypavif'), new Uint8Array(8),
    new Uint8Array([0, 0, 0, 20]), enc('ispe'), new Uint8Array([0, 0, 0, 0, 0, 0, 7, 0x80, 0, 0, 4, 0x38]));
  assert.deepEqual([sniffFormat(avif).format, sniffFormat(avif).width, sniffFormat(avif).height], ['avif', 1920, 1080]);

  const svg = enc('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"></svg>');
  assert.deepEqual([sniffFormat(svg).format, sniffFormat(svg).width, sniffFormat(svg).height], ['svg', 640, 480]);
  const svgVb = enc('<svg viewBox="0 0 24 24"></svg>');
  assert.deepEqual([sniffFormat(svgVb).width, sniffFormat(svgVb).height], [24, 24]);

  assert.equal(sniffFormat(enc('hello world, not an image')).format, 'unknown');
  assert.equal(sniffFormat(new Uint8Array(0)).format, 'unknown');
  assert.equal(sniffFormat(null).format, 'unknown');
});
test('format: byte formatting and savings', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1.00 KB');
  assert.equal(formatBytes(1.24 * 1024 * 1024), '1.24 MB');
  assert.equal(savingsPercent(1000, 250), 75);
  assert.equal(savingsPercent(1000, 1100), -10);
  assert.equal(savingsPercent(0, 10), 0);
  assert.equal(mimeForFormat('jpeg'), 'image/jpeg');
  assert.equal(formatForMime('image/webp'), 'webp');
  assert.equal(formatForMime('image/svg+xml; charset=utf-8'), 'svg');
  assert.equal(formatForMime('text/plain'), 'unknown');
  assert.equal(extForFormat('jpeg'), 'jpg');
});

test('geometry: fit, crop, percent, aspect, clamp, rotate', () => {
  assert.deepEqual(fitWithin(4000, 3000, 1920, 1920), { width: 1920, height: 1440, scale: 0.48 });
  assert.equal(fitWithin(100, 50, 1920, 1920).width, 100); // no upscale by default
  assert.equal(fitWithin(100, 50, 200, 200, true).width, 200);
  assert.deepEqual(fillCrop(4000, 3000, 1080, 1080), { sx: 500, sy: 0, sw: 3000, sh: 3000 });
  const tall = fillCrop(1000, 2000, 16, 9);
  assert.equal(tall.sw, 1000); assert.equal(tall.sh, 563); assert.ok(tall.sy > 0);
  assert.deepEqual(resizeByPercent(1000, 500, 25), { width: 250, height: 125, scale: 0.25 });
  assert.equal(aspectLabel(1920, 1080), '16:9');
  assert.equal(aspectLabel(1080, 1350), '4:5');
  assert.equal(aspectLabel(1910, 1000), '1.91:1');
  assert.deepEqual(clampRect({ x: -10, y: 90, width: 500, height: 50 }, 200, 100), { x: 0, y: 90, width: 200, height: 10 });
  assert.deepEqual(rotatedSize(800, 600, 90), { width: 600, height: 800 });
  assert.deepEqual(rotatedSize(800, 600, 180), { width: 800, height: 600 });
  assert.deepEqual(rotatedSize(800, 600, 270), { width: 600, height: 800 });
});

test('presets: social, icons, recipes', () => {
  assert.ok(SOCIAL_PRESETS.length >= 14);
  assert.deepEqual([getSocialPreset('open-graph').width, getSocialPreset('open-graph').height], [1200, 630]);
  assert.deepEqual([getSocialPreset('youtube-thumbnail').width, getSocialPreset('youtube-thumbnail').height], [1280, 720]);
  assert.equal(getSocialPreset('nope'), null);
  assert.ok(ICON_SIZES.some((i) => i.size === 180 && i.purpose === 'apple-touch-icon'));
  assert.ok(ICON_SIZES.some((i) => i.purpose === 'maskable' && i.size === 512));
  assert.ok(RECIPES.length >= 6);
  assert.equal(getRecipe('form-photo-100kb').settings.targetKb, 100);
  assert.ok(getRecipe('web-hero').settings.format);
  assert.equal(getRecipe('missing'), null);
  const ids = new Set(SOCIAL_PRESETS.map((p) => p.id));
  assert.equal(ids.size, SOCIAL_PRESETS.length);
});

test('palette: hex, luminance, contrast, average', () => {
  assert.equal(rgbToHex(255, 0, 128), '#ff0080');
  assert.equal(rgbToHex(300, -5, 0), '#ff0000');
  assert.deepEqual(hexToRgb('#ff0080'), { r: 255, g: 0, b: 128 });
  assert.deepEqual(hexToRgb('#f08'), { r: 255, g: 0, b: 136 });
  assert.equal(hexToRgb('banana'), null);
  assert.equal(Math.round(relativeLuminance({ r: 255, g: 255, b: 255 }) * 100) / 100, 1);
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }), 0);
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
  assert.equal(bestTextOn('#ffffff'), '#000000');
  assert.equal(bestTextOn('#111111'), '#ffffff');
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 0]);
  assert.deepEqual(averageColor(rgba), { r: 128, g: 0, b: 128, hex: '#800080' });
});
test('palette: median cut finds dominant colours, ignores transparency', () => {
  const w = 20, h = 20, rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const red = i < w * h * 0.75;
    rgba.set(red ? [220, 30, 30, 255] : [30, 30, 220, 255], i * 4);
  }
  const palette = medianCutPalette(rgba, w, h, 2);
  assert.equal(palette.length, 2);
  assert.ok(palette[0].r > 150 && palette[0].population > 0.6);
  assert.ok(palette[1].b > 150);
  assert.match(paletteToCss(palette), /--brand-100: #[0-9a-f]{6};/);
  assert.match(paletteToTailwind(palette, 'brand'), /100: '#[0-9a-f]{6}'/);
  assert.deepEqual(medianCutPalette(new Uint8ClampedArray(0), 0, 0), []);
});

test('histogram: counts, mean, clipping', () => {
  const rgba = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255, 255, 0, 0, 0]);
  const hist = computeHistogram(rgba);
  assert.equal(hist.pixelCount, 3); // transparent pixel skipped
  assert.equal(hist.r[255], 1); assert.equal(hist.r[0], 1); assert.equal(hist.g[128], 1);
  assert.equal(hist.luma[0], 1); assert.equal(hist.luma[255], 1);
  assert.ok(hist.meanLuma > 120 && hist.meanLuma < 135);
  assert.equal(hist.shadowClipPercent, 33.33);
  assert.equal(hist.highlightClipPercent, 33.33);
});

// Hand-built little-endian TIFF inside a JPEG APP1 segment, with GPS.
function buildExifJpeg() {
  const tiff = new Uint8Array(1024);
  const dv = new DataView(tiff.buffer);
  tiff.set(enc('II'), 0); dv.setUint16(2, 42, true); dv.setUint32(4, 8, true);
  const IFD0 = 8, EXIF = 98, GPS = 164;
  let cursor = 218;
  const alloc = (bytes) => { const at = cursor; tiff.set(bytes, at); cursor += bytes.length; if (cursor % 2) cursor++; return at; };
  const asciiVal = (s) => ({ type: 2, count: s.length + 1, bytes: concat(enc(s), new Uint8Array([0])) });
  const rationals = (pairs) => {
    const b = new Uint8Array(pairs.length * 8); const d = new DataView(b.buffer);
    pairs.forEach(([n, den], i) => { d.setUint32(i * 8, n, true); d.setUint32(i * 8 + 4, den, true); });
    return { type: 5, count: pairs.length, bytes: b };
  };
  const writeIfd = (offset, entries) => {
    dv.setUint16(offset, entries.length, true);
    entries.forEach(([tag, v], i) => {
      const e = offset + 2 + i * 12;
      dv.setUint16(e, tag, true); dv.setUint16(e + 2, v.type, true); dv.setUint32(e + 4, v.count, true);
      if (v.bytes) {
        if (v.bytes.length <= 4) tiff.set(v.bytes, e + 8);
        else dv.setUint32(e + 8, alloc(v.bytes), true);
      } else if (v.type === 3) dv.setUint16(e + 8, v.value, true);
      else dv.setUint32(e + 8, v.value, true);
    });
    dv.setUint32(offset + 2 + entries.length * 12, 0, true);
  };
  writeIfd(IFD0, [
    [0x010f, asciiVal('Canon')], [0x0110, asciiVal('EOS R5')],
    [0x0112, { type: 3, count: 1, value: 6 }],
    [0x0131, asciiVal('PixlaneTest')], [0x0132, asciiVal('2026:12:28 10:00:00')],
    [0x8769, { type: 4, count: 1, value: EXIF }], [0x8825, { type: 4, count: 1, value: GPS }],
  ]);
  writeIfd(EXIF, [
    [0x829a, rationals([[1, 250]])], [0x829d, rationals([[28, 10]])],
    [0x8827, { type: 3, count: 1, value: 200 }],
    [0x9003, asciiVal('2026:12:28 09:59:00')], [0x920a, rationals([[50, 1]])],
  ]);
  writeIfd(GPS, [
    [0x0001, asciiVal('N')], [0x0002, rationals([[23, 1], [48, 1], [36, 1]])],
    [0x0003, asciiVal('E')], [0x0004, rationals([[90, 1], [24, 1], [0, 1]])],
  ]);
  const body = tiff.slice(0, cursor);
  const app1Len = 2 + 6 + body.length;
  return concat(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (app1Len >> 8) & 255, app1Len & 255]),
    enc('Exif\0\0'), body, new Uint8Array([0xff, 0xd9]));
}
test('exif: parses make/model/settings/GPS from hand-built JPEG', () => {
  const exif = parseExif(buildExifJpeg());
  assert.equal(exif.make, 'Canon');
  assert.equal(exif.model, 'EOS R5');
  assert.equal(exif.software, 'PixlaneTest');
  assert.equal(exif.orientation, 6);
  assert.equal(exif.datetime, '2026:12:28 09:59:00');
  assert.equal(exif.exposureTime, 1 / 250);
  assert.equal(exif.fNumber, 2.8);
  assert.equal(exif.iso, 200);
  assert.equal(exif.focalLength, 50);
  assert.equal(exif.hasGps, true);
  assert.equal(exif.gps.lat, 23.81);
  assert.equal(exif.gps.lon, 90.4);
});
test('exif: malformed input never throws; orientation map', () => {
  assert.equal(parseExif(new Uint8Array([1, 2, 3])), null);
  assert.equal(parseExif(jpegHeader(10, 10)), null);
  assert.equal(parseExif(null), null);
  assert.equal(parseExif(enc('not a jpeg at all, just text padding padding')), null);
  assert.deepEqual(orientationTransform(1), { rotate: 0, flipX: false, flipY: false });
  assert.deepEqual(orientationTransform(6), { rotate: 90, flipX: false, flipY: false });
  assert.deepEqual(orientationTransform(8), { rotate: 270, flipX: false, flipY: false });
  assert.deepEqual(orientationTransform(2), { rotate: 0, flipX: true, flipY: false });
  assert.deepEqual(orientationTransform(undefined), { rotate: 0, flipX: false, flipY: false });
});

test('zip: crc32 known vector and structure re-parse', () => {
  assert.equal(crc32(enc('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
  const files = [
    { name: 'a.txt', data: enc('hello pixlane'), modified: new Date(2026, 11, 28, 10, 30, 0) },
    { name: 'folder/b.png', data: pngHeader(4, 4) },
  ];
  const zip = createZip(files);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50); // local header
  assert.equal(dv.getUint16(6, true) & 0x0800, 0x0800); // UTF-8 flag
  assert.equal(dv.getUint16(8, true), 0); // stored
  assert.equal(dv.getUint32(14, true), crc32(files[0].data));
  // EOCD at the end
  const eocd = zip.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  assert.equal(dv.getUint16(eocd + 10, true), 2);
  const centralAt = dv.getUint32(eocd + 16, true);
  assert.equal(dv.getUint32(centralAt, true), 0x02014b50);
  assert.equal(dv.getUint32(centralAt + 16, true), crc32(files[0].data));
  // Second local header sits right after the first file's data.
  const secondAt = 30 + 5 + files[0].data.length;
  assert.equal(dv.getUint32(secondAt, true), 0x04034b50);
  assert.equal(new TextDecoder().decode(zip.slice(secondAt + 30, secondAt + 30 + 12)), 'folder/b.png');
  assert.equal(createZip([]).length, 22);
});

test('ico: header, entries, 256 encoded as 0', () => {
  const png16 = pngHeader(16, 16), png256 = pngHeader(256, 256);
  const ico = buildIco([{ size: 16, data: png16 }, { size: 256, data: png256 }]);
  const dv = new DataView(ico.buffer);
  assert.equal(dv.getUint16(0, true), 0);
  assert.equal(dv.getUint16(2, true), 1);
  assert.equal(dv.getUint16(4, true), 2);
  assert.equal(ico[6], 16); assert.equal(ico[7], 16);
  assert.equal(ico[6 + 16], 0); // 256 wraps to 0
  assert.equal(dv.getUint32(6 + 8, true), png16.length);
  assert.equal(dv.getUint32(6 + 12, true), 6 + 32);
  assert.equal(dv.getUint32(6 + 16 + 12, true), 6 + 32 + png16.length);
  assert.deepEqual([...ico.slice(6 + 32, 6 + 32 + 8)], [...png16.slice(0, 8)]);
  assert.equal(sniffFormat(ico).format, 'ico');
});

test('svg: optimize strips cruft, keeps path data; dimensions', () => {
  const dirty = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Created with an editor -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="100" height="50" viewBox="0 0 100 50">
  <metadata><rdf>stuff</rdf></metadata>
  <g inkscape:label="Layer 1"></g>
  <path d="M10.123456 20.654321 L90.111111 40.999999 Z" fill="#d9345e"/>
</svg>`;
  const r = optimizeSvg(dirty);
  assert.ok(!r.svg.includes('<!--'));
  assert.ok(!r.svg.includes('metadata'));
  assert.ok(!r.svg.includes('inkscape'));
  assert.ok(r.svg.includes('M10.123 20.654'));
  assert.ok(r.svg.includes('Z'));
  assert.ok(r.optimizedBytes < r.originalBytes);
  assert.ok(r.savedPercent > 0);
  assert.ok(r.removed.includes('comments'));
  assert.deepEqual(svgDimensions(dirty), { width: 100, height: 50 });
  assert.deepEqual(svgDimensions('<svg viewBox="0 0 24 18"></svg>'), { width: 24, height: 18 });
  assert.equal(svgDimensions('<div></div>'), null);
});

test('naming: sanitize, template, dedupe', () => {
  assert.equal(sanitizeFilename('my photo: final?.png'), 'my-photo-final-.png'.replace('-.', '.'));
  assert.equal(sanitizeFilename('a/b\\c.png'), 'a-b-c.png');
  assert.equal(sanitizeFilename('   '), 'image');
  assert.equal(sanitizeFilename('CON.png'), '_CON.png');
  assert.equal(
    renderFilename('{name}-{w}x{h}.{ext}', { name: 'hero', width: 1920, height: 1080, format: 'webp' }),
    'hero-1920x1080.webp');
  assert.equal(
    renderFilename('{name}-{preset}-q{quality}-{index}.{ext}', { name: 'pic', preset: 'open-graph', quality: 0.82, index: 3, format: 'jpeg' }),
    'pic-open-graph-q82-3.jpg');
  assert.deepEqual(dedupeNames(['a.png', 'a.png', 'a.png', 'b.jpg']), ['a.png', 'a-2.png', 'a-3.png', 'b.jpg']);
  assert.deepEqual(dedupeNames(['a.png', 'a-2.png', 'a.png']), ['a.png', 'a-2.png', 'a-3.png']);
});

test('target: binary search finds highest quality under target', async () => {
  const encode = async (q) => ({ size: Math.round(1000 + q * 9000), data: new Uint8Array([Math.round(q * 100)]) });
  const r = await findQualityForTarget(encode, 5000);
  assert.equal(r.withinTarget, true);
  assert.ok(r.size <= 5000);
  assert.ok(r.quality > 0.4 && r.quality < 0.46);
  assert.ok(r.iterations <= 7);
  const tooBig = await findQualityForTarget(encode, 500);
  assert.equal(tooBig.withinTarget, false);
  assert.equal(tooBig.quality, 0.05);
  const roomy = await findQualityForTarget(encode, 100000);
  assert.equal(roomy.withinTarget, true);
  assert.equal(roomy.quality, 0.95);
  assert.equal(roomy.iterations, 1);
});
test('target: downscale plan', () => {
  assert.deepEqual(planDownscaleSteps(1000, 1000, 100000, 90000), []);
  const steps = planDownscaleSteps(2000, 1000, 100000, 400000);
  assert.ok(steps.length >= 1);
  assert.equal(steps[0].scale, 0.85);
  assert.equal(steps[0].width, 1700);
  const last = steps[steps.length - 1];
  assert.ok(400000 * last.scale * last.scale <= 100000 || last.scale === 0.3);
  assert.ok(planDownscaleSteps(2000, 1000, 1000, 400000).length === 5);
});

test('settings: defaults valid, validation catches bad values, merge is safe', () => {
  const d = defaultSettings();
  assert.equal(d.format, 'webp');
  assert.equal(d.stripMetadata, true);
  assert.deepEqual(validateSettings(d), { ok: true, errors: [] });
  const bad = validateSettings({ ...d, quality: 2, format: 'tiff', rotate: 45, background: 'red' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 4);
  const merged = mergeSettings(d, { quality: 0.5, evil: 'x', format: 'jpeg' });
  assert.equal(merged.quality, 0.5);
  assert.equal(merged.format, 'jpeg');
  assert.equal('evil' in merged, false);
  assert.equal(d.quality, 0.82); // base untouched
  assert.equal(validateSettings(null).ok, false);
});
