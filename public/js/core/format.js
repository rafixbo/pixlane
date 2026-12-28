// Image format sniffing from raw header bytes. No dependencies.
const TABLE = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  gif: { mime: 'image/gif', ext: 'gif' },
  webp: { mime: 'image/webp', ext: 'webp' },
  bmp: { mime: 'image/bmp', ext: 'bmp' },
  svg: { mime: 'image/svg+xml', ext: 'svg' },
  avif: { mime: 'image/avif', ext: 'avif' },
  ico: { mime: 'image/x-icon', ext: 'ico' },
  unknown: { mime: 'application/octet-stream', ext: 'bin' },
};
export function mimeForFormat(format) { return (TABLE[format] || TABLE.unknown).mime; }
export function extForFormat(format) { return (TABLE[format] || TABLE.unknown).ext; }
export function formatForMime(mime) {
  if (!mime) return 'unknown';
  const m = String(mime).toLowerCase().split(';')[0].trim();
  for (const [k, v] of Object.entries(TABLE)) if (v.mime === m) return k;
  if (m === 'image/jpg' || m === 'image/pjpeg') return 'jpeg';
  if (m === 'image/vnd.microsoft.icon') return 'ico';
  if (m === 'image/x-ms-bmp') return 'bmp';
  return 'unknown';
}
function result(format, width = null, height = null) {
  return { format, mime: mimeForFormat(format), ext: extForFormat(format), width: width || null, height: height || null };
}
const u16le = (b, o) => b[o] | (b[o + 1] << 8);
const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const ascii = (b, o, n) => { let s = ''; for (let i = 0; i < n && o + i < b.length; i++) s += String.fromCharCode(b[o + i]); return s; };

function sniffJpeg(b) {
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) { o++; continue; }
    let marker = b[o + 1];
    while (marker === 0xff && o + 2 < b.length) { o++; marker = b[o + 1]; }
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker >= 0xd0 && marker <= 0xd7) { o += 2; continue; }
    if (o + 4 > b.length) break;
    const len = u16be(b, o + 2);
    if (len < 2) break;
    const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
    if (isSof && o + 9 <= b.length) return result('jpeg', u16be(b, o + 7), u16be(b, o + 5));
    o += 2 + len;
  }
  return result('jpeg');
}
function sniffWebp(b) {
  const kind = ascii(b, 12, 4);
  try {
    if (kind === 'VP8X' && b.length >= 30) {
      const w = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
      const h = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
      return result('webp', w, h);
    }
    if (kind === 'VP8L' && b.length >= 25) {
      const bits = u32le(b, 21);
      return result('webp', 1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff));
    }
    if (kind === 'VP8 ' && b.length >= 30) {
      return result('webp', u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff);
    }
  } catch { /* fall through */ }
  return result('webp');
}
function sniffSvg(b) {
  const text = new TextDecoder().decode(b.slice(0, Math.min(b.length, 65536)));
  const m = text.match(/<svg\b([^>]*)>/i);
  if (!m) return result('svg');
  const attrs = m[1];
  const get = (name) => { const mm = attrs.match(new RegExp(name + '\\s*=\\s*["\']([\\d.]+)(?:px)?["\']', 'i')); return mm ? Math.round(parseFloat(mm[1])) : null; };
  let w = get('width'), h = get('height');
  if (!w || !h) {
    const vb = attrs.match(/viewBox\s*=\s*["']([\d.\s,-]+)["']/i);
    if (vb) { const p = vb[1].trim().split(/[\s,]+/).map(Number); if (p.length === 4) { w = w || Math.round(p[2]); h = h || Math.round(p[3]); } }
  }
  return result('svg', w, h);
}
function sniffAvif(b) {
  // Best effort: scan for an ispe box; payload is version/flags(4) + width(4) + height(4).
  for (let i = 0; i + 16 <= b.length; i++) {
    if (ascii(b, i, 4) === 'ispe' && i + 16 <= b.length) {
      const w = u32be(b, i + 8), h = u32be(b, i + 12);
      if (w > 0 && h > 0 && w < 100000 && h < 100000) return result('avif', w, h);
    }
  }
  return result('avif');
}
export function sniffFormat(bytes) {
  if (!bytes || bytes.length === 0) return result('unknown');
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return result('png', u32be(b, 16), u32be(b, 20));
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return sniffJpeg(b);
  if (b.length >= 10 && ascii(b, 0, 4) === 'GIF8') return result('gif', u16le(b, 6), u16le(b, 8));
  if (b.length >= 16 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return sniffWebp(b);
  if (b.length >= 26 && b[0] === 0x42 && b[1] === 0x4d) {
    const dib = u32le(b, 14);
    if (dib >= 40) return result('bmp', Math.abs(u32le(b, 18) | 0), Math.abs(u32le(b, 22) | 0));
    if (dib === 12) return result('bmp', u16le(b, 18), u16le(b, 20));
    return result('bmp');
  }
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp' && /avif|avis/.test(ascii(b, 8, 4))) return sniffAvif(b);
  if (b.length >= 8 && b[0] === 0 && b[1] === 0 && (b[2] === 1 || b[2] === 2) && b[3] === 0) {
    const count = u16le(b, 4);
    if (count > 0 && b.length >= 8) return result('ico', b[6] === 0 ? 256 : b[6], b[7] === 0 ? 256 : b[7]);
    return result('ico');
  }
  // SVG is text: check the head, skipping BOM / XML declaration / comments / doctype.
  const head = new TextDecoder().decode(b.slice(0, Math.min(b.length, 4096))).replace(/^\uFEFF/, '').trimStart();
  if (/^(<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|\s)*<svg[\s>]/i.test(head)) return sniffSvg(b);
  return result('unknown');
}
export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(2)} ${units[i]}`;
}
export function savingsPercent(original, output) {
  if (!original || original <= 0) return 0;
  return Math.round(((original - output) / original) * 1000) / 10;
}
