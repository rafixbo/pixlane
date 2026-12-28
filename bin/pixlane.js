#!/usr/bin/env node
// Pixlane CLI: inspect images, list presets, plan output sizes, optimize SVG,
// and serve the browser studio. Zero dependencies, English only.
//
// Honest limit: raster re-encoding (JPEG/PNG/WebP/AVIF) happens in the
// browser studio, where canvas codecs live. This CLI inspects, plans, and
// optimizes SVG; it does not re-encode raster images.
import { readFile, writeFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';

const VERSION = '1.0.0';

// Core modules are shared with the browser studio. They are imported lazily so
// --help/--version keep working even before the studio files are present.
async function loadCore(name) {
  try {
    return await import(`../public/js/core/${name}`);
  } catch {
    return null;
  }
}

const FALLBACK_PRESETS = [
  { id: 'instagram-square', name: 'Instagram Square', width: 1080, height: 1080 },
  { id: 'instagram-portrait', name: 'Instagram Portrait', width: 1080, height: 1350 },
  { id: 'instagram-story', name: 'Instagram Story', width: 1080, height: 1920 },
  { id: 'facebook-post', name: 'Facebook Post', width: 1200, height: 630 },
  { id: 'x-post', name: 'X Post', width: 1600, height: 900 },
  { id: 'youtube-thumbnail', name: 'YouTube Thumbnail', width: 1280, height: 720 },
  { id: 'linkedin-post', name: 'LinkedIn Post', width: 1200, height: 627 },
  { id: 'og-image', name: 'Open Graph Image', width: 1200, height: 630 },
];
const FALLBACK_ICON_SIZES = [16, 32, 48, 64, 96, 128, 180, 192, 256, 512, 1024];

function normalizePresets(raw) {
  if (!raw) return FALLBACK_PRESETS;
  const list = Array.isArray(raw)
    ? raw
    : Object.entries(raw).map(([id, value]) => ({ id, ...value }));
  const normalized = list
    .map((p) => ({
      id: p.id || p.key || String(p.name || 'preset').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: p.name || p.label || p.id || 'Preset',
      width: p.width ?? p.w,
      height: p.height ?? p.h,
    }))
    .filter((p) => Number.isFinite(p.width) && Number.isFinite(p.height));
  return normalized.length ? normalized : FALLBACK_PRESETS;
}

function normalizeIconSizes(raw) {
  if (!raw) return FALLBACK_ICON_SIZES;
  const list = Array.isArray(raw) ? raw : Object.values(raw);
  const sizes = list
    .map((s) => (typeof s === 'number' ? s : s.size ?? s.width ?? s.w))
    .filter((s) => Number.isFinite(s));
  return sizes.length ? [...new Set(sizes)] : FALLBACK_ICON_SIZES;
}

function formatBytesLocal(bytes) {
  if (!Number.isFinite(bytes)) return 'unknown';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i += 1) {
    value /= 1024;
    unit = units[i];
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${unit}`;
}

async function formatBytes(bytes) {
  const format = await loadCore('format.js');
  if (format?.formatBytes) {
    try { return format.formatBytes(bytes); } catch { /* fall through */ }
  }
  return formatBytesLocal(bytes);
}

// Minimal header parsers for raster dimensions (PNG, JPEG, GIF, WebP, BMP).
export function imageDimensions(bytes) {
  const b = bytes;
  const u16be = (o) => (b[o] << 8) | b[o + 1];
  const u16le = (o) => b[o] | (b[o + 1] << 8);
  const u32be = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u32le = (o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  // PNG: IHDR width/height at bytes 16..24.
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { width: u32be(16), height: u32be(20) };
  }
  // GIF: logical screen size, little-endian at 6..10.
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return { width: u16le(6), height: u16le(8) };
  }
  // BMP: DIB header width/height at 18..26.
  if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d) {
    return { width: u32le(18), height: Math.abs(u32le(22) | 0) };
  }
  // WebP: VP8X / VP8L / VP8 chunks.
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === 'VP8X') {
      const w = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
      const h = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
      return { width: w, height: h };
    }
    if (chunk === 'VP8L' && b.length > 25) {
      const bits = u32le(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ' && b.length > 30) {
      return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    }
  }
  // JPEG: scan markers for a Start Of Frame segment.
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < b.length) {
      if (b[offset] !== 0xff) { offset += 1; continue; }
      const marker = b[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = u16be(offset + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        return { width: u16be(offset + 7), height: u16be(offset + 5) };
      }
      offset += 2 + length;
    }
  }
  return null;
}

function sniffLocal(bytes, filename) {
  const ext = extname(filename).toLowerCase().replace('.', '');
  if (bytes.length > 4 && bytes[0] === 0x89 && bytes[1] === 0x50) return 'png';
  if (bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (bytes.length > 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'gif';
  if (bytes.length > 12 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'webp';
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp') return 'avif/heic';
  const head = new TextDecoder().decode(bytes.slice(0, 512)).trimStart().toLowerCase();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) return 'svg';
  return ext || 'unknown';
}

async function sniff(bytes, filename) {
  const format = await loadCore('format.js');
  if (format?.sniffFormat) {
    try {
      const result = format.sniffFormat(bytes);
      const name = typeof result === 'string' ? result : result?.format || result?.type || result?.ext;
      if (name) return String(name).toLowerCase();
    } catch { /* fall through */ }
  }
  return sniffLocal(bytes, filename);
}

function summarizeExif(exif) {
  if (!exif || typeof exif !== 'object') return { lines: [], hasGps: false };
  const flat = {};
  const walk = (obj, prefix) => {
    for (const [key, value] of Object.entries(obj)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) walk(value, `${prefix}${key}.`);
      else flat[`${prefix}${key}`] = value;
    }
  };
  walk(exif, '');
  const wanted = ['make', 'model', 'datetime', 'dateTime', 'orientation', 'software',
    'iso', 'fNumber', 'exposureTime', 'focalLength', 'lensModel'];
  const lines = [];
  for (const [key, value] of Object.entries(flat)) {
    const short = key.split('.').pop();
    if (wanted.some((w) => w.toLowerCase() === short.toLowerCase()) && value !== undefined && value !== null && value !== '') {
      lines.push(`${short}: ${Array.isArray(value) ? value.join(', ') : value}`);
    }
  }
  const hasGps = Object.keys(flat).some((k) => /gps|latitude|longitude/i.test(k)
    && flat[k] !== undefined && flat[k] !== null && flat[k] !== '');
  return { lines: lines.slice(0, 8), hasGps };
}

async function cmdInspect(files) {
  if (!files.length) throw new Error('inspect needs at least one file. See: pixlane --help');
  const exifCore = await loadCore('exif.js');
  const svgCore = await loadCore('svg.js');
  let failed = 0;
  for (const file of files) {
    try {
      const [bytes, info] = await Promise.all([readFile(file), stat(file)]);
      const format = await sniff(bytes, file);
      let dims = imageDimensions(bytes);
      if (!dims && format === 'svg' && svgCore?.svgDimensions) {
        try { dims = svgCore.svgDimensions(bytes.toString('utf8')); } catch { dims = null; }
      }
      console.log(`${file}`);
      console.log(`  format:     ${format}`);
      console.log(`  dimensions: ${dims ? `${dims.width} x ${dims.height}` : 'unknown'}`);
      console.log(`  size:       ${await formatBytes(info.size)} (${info.size} bytes)`);
      if (exifCore?.parseExif && (format === 'jpeg' || format === 'jpg' || format === 'tiff')) {
        try {
          const exif = exifCore.parseExif(bytes);
          const { lines, hasGps } = summarizeExif(exif);
          if (lines.length) {
            console.log('  EXIF:');
            for (const line of lines) console.log(`    ${line}`);
          } else {
            console.log('  EXIF:       none found');
          }
          if (hasGps) {
            console.log('  WARNING: GPS location data is embedded in this file.');
            console.log('           Strip metadata in the Pixlane studio before sharing it.');
          }
        } catch {
          console.log('  EXIF:       could not be parsed');
        }
      }
    } catch (error) {
      failed += 1;
      console.error(`${file}: ${error.message}`);
    }
  }
  if (failed) process.exitCode = 1;
}

async function cmdPresets() {
  const presetsCore = await loadCore('presets.js');
  const presets = normalizePresets(presetsCore?.SOCIAL_PRESETS);
  const icons = normalizeIconSizes(presetsCore?.ICON_SIZES);
  console.log('Social presets:');
  const idWidth = Math.max(...presets.map((p) => p.id.length));
  for (const p of presets) {
    console.log(`  ${p.id.padEnd(idWidth)}  ${String(p.width).padStart(5)} x ${String(p.height).padEnd(5)}  ${p.name}`);
  }
  console.log('');
  console.log('Icon sizes (square, px):');
  console.log(`  ${icons.join(', ')}`);
}

async function cmdPlan(args) {
  const file = args.find((a) => !a.startsWith('-'));
  if (!file) throw new Error('plan needs a file. Example: pixlane plan photo.jpg --preset open-graph');
  const presetFlag = args.indexOf('--preset');
  const maxFlag = args.indexOf('--max');
  if (presetFlag === -1 && maxFlag === -1) {
    throw new Error('plan needs --preset <id> or --max <WxH>. Run: pixlane presets');
  }
  const bytes = await readFile(file);
  const dims = imageDimensions(bytes);
  if (!dims) throw new Error(`could not read dimensions from ${file} (raster headers only)`);
  const format = await sniff(bytes, file);

  let target;
  let label;
  if (presetFlag !== -1) {
    const id = args[presetFlag + 1];
    const presetsCore = await loadCore('presets.js');
    const preset = normalizePresets(presetsCore?.SOCIAL_PRESETS).find((p) => p.id === id);
    if (!preset) throw new Error(`unknown preset "${id}". Run: pixlane presets`);
    target = { width: preset.width, height: preset.height };
    label = `${preset.name} (${preset.id})`;
  } else {
    const match = /^(\d+)x(\d+)$/i.exec(args[maxFlag + 1] || '');
    if (!match) throw new Error('--max expects WxH, for example --max 1200x630');
    target = { width: Number(match[1]), height: Number(match[2]) };
    label = `max ${target.width} x ${target.height}`;
  }

  // Prefer the shared geometry core; fall back to the same fit-within math.
  let output = null;
  const geometry = await loadCore('geometry.js');
  if (geometry?.fitWithin) {
    for (const attempt of [
      () => geometry.fitWithin(dims.width, dims.height, target.width, target.height),
      () => geometry.fitWithin(dims, target),
      () => geometry.fitWithin({ width: dims.width, height: dims.height, maxWidth: target.width, maxHeight: target.height }),
    ]) {
      try {
        const r = attempt();
        if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) { output = r; break; }
      } catch { /* try next shape */ }
    }
  }
  if (!output) {
    const scale = Math.min(1, target.width / dims.width, target.height / dims.height);
    output = {
      width: Math.max(1, Math.round(dims.width * scale)),
      height: Math.max(1, Math.round(dims.height * scale)),
    };
  }

  const stem = basename(file, extname(file));
  const ext = format === 'jpeg' ? 'jpg' : format;
  let suggested = `${stem}-${output.width}x${output.height}.${ext}`;
  const naming = await loadCore('naming.js');
  if (naming?.renderFilename) {
    try {
      const rendered = naming.renderFilename('{name}-{width}x{height}', {
        name: stem, width: output.width, height: output.height, ext,
      });
      if (typeof rendered === 'string' && rendered) {
        suggested = rendered.includes('.') ? rendered : `${rendered}.${ext}`;
      }
    } catch { /* keep fallback name */ }
  }

  console.log(`Input:    ${file} (${dims.width} x ${dims.height}, ${format}, ${await formatBytes(bytes.length)})`);
  console.log(`Target:   ${label}`);
  console.log(`Output:   ${output.width} x ${output.height} (fit within, never upscaled)`);
  console.log(`Filename: ${suggested}`);
  console.log('Note:     re-encoding itself happens in the browser studio (pixlane serve).');
}

async function cmdSvg(args) {
  const file = args.find((a) => !a.startsWith('-'));
  if (!file) throw new Error('svg needs a file. Example: pixlane svg logo.svg -o logo.min.svg');
  const outFlag = args.findIndex((a) => a === '-o' || a === '--out');
  const out = outFlag !== -1 ? args[outFlag + 1] : null;
  const text = await readFile(file, 'utf8');

  const svgCore = await loadCore('svg.js');
  if (!svgCore?.optimizeSvg) {
    throw new Error('SVG optimizer core (public/js/core/svg.js) is not available in this checkout.');
  }
  const result = svgCore.optimizeSvg(text);
  const optimized = typeof result === 'string' ? result : result?.svg || result?.output || result?.text;
  if (typeof optimized !== 'string') throw new Error('optimizer returned no SVG text.');

  const before = Buffer.byteLength(text);
  const after = Buffer.byteLength(optimized);
  let saved = before ? ((before - after) / before) * 100 : 0;
  const format = await loadCore('format.js');
  if (format?.savingsPercent) {
    try {
      const value = format.savingsPercent(before, after);
      if (Number.isFinite(value)) saved = value;
    } catch { /* keep local math */ }
  }

  if (out) {
    await writeFile(out, optimized);
    console.log(`Wrote ${out}`);
  } else {
    process.stdout.write(optimized.endsWith('\n') ? optimized : `${optimized}\n`);
  }
  console.error(`SVG: ${await formatBytes(before)} -> ${await formatBytes(after)} (saved ${saved.toFixed(1)}%)`);
}

async function cmdServe(args) {
  const portFlag = args.indexOf('--port');
  if (portFlag !== -1) process.env.PORT = args[portFlag + 1];
  const { createServer } = await import('../server.js');
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '0.0.0.0';
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`Pixlane studio: http://${host}:${port}`);
    console.log('Images are processed in your browser. Nothing is uploaded.');
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

const HELP = `Pixlane ${VERSION} — local-first batch image studio

Usage:
  pixlane inspect <files...>            Format, dimensions, size, EXIF + GPS warning
  pixlane presets                       List social presets and icon sizes
  pixlane plan <file> --preset <id>     Planned output size + suggested filename
  pixlane plan <file> --max <WxH>       Same, with a custom bounding box
  pixlane svg <file> [-o out.svg]       Optimize an SVG and report bytes saved
  pixlane serve [--port N]              Serve the browser studio (default port 4173)
  pixlane --help                        Show this help
  pixlane --version                     Show version

Honest limit: raster re-encoding (JPEG/PNG/WebP/AVIF compression and
conversion) happens in the browser studio, where the canvas codecs live.
This CLI inspects, plans, and optimizes SVG. No image ever leaves your
machine: there are no uploads and no analytics.
`;

async function main(argv) {
  const [command, ...rest] = argv;
  switch (command) {
    case undefined:
    case '--help':
    case '-h':
    case 'help':
      console.log(HELP);
      break;
    case '--version':
    case '-v':
    case 'version':
      console.log(`pixlane ${VERSION}`);
      break;
    case 'inspect':
      await cmdInspect(rest);
      break;
    case 'presets':
      await cmdPresets();
      break;
    case 'plan':
      await cmdPlan(rest);
      break;
    case 'svg':
      await cmdSvg(rest);
      break;
    case 'serve':
      await cmdServe(rest);
      break;
    default:
      console.error(`Unknown command: ${command}\n`);
      console.error(HELP);
      process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`pixlane: ${error.message}`);
  process.exitCode = 1;
});
