// Colour helpers and median-cut palette extraction.
const clamp255 = (v) => Math.min(255, Math.max(0, Math.round(v)));
export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('');
}
export function hexToRgb(hex) {
  let s = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
}
export function relativeLuminance({ r, g, b }) {
  const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrastRatio(hexA, hexB) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  if (!a || !b) return 1;
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}
export function bestTextOn(hex) {
  return contrastRatio(hex, '#000000') >= contrastRatio(hex, '#ffffff') ? '#000000' : '#ffffff';
}
export function averageColor(rgba) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 125) continue;
    r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
  }
  if (!n) return { r: 0, g: 0, b: 0, hex: '#000000' };
  r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
  return { r, g, b, hex: rgbToHex(r, g, b) };
}
export function medianCutPalette(rgba, width, height, count = 6) {
  const total = Math.min(width * height, Math.floor(rgba.length / 4));
  if (!total || count < 1) return [];
  const stride = Math.max(1, Math.floor(total / 20000));
  let pixels = [];
  for (let p = 0; p < total; p += stride) {
    const i = p * 4;
    if (rgba[i + 3] < 125) continue;
    pixels.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  }
  if (!pixels.length) return [];
  let boxes = [pixels];
  while (boxes.length < count) {
    // Split the box with the largest channel range (weighted by population).
    let best = -1, bestScore = -1, bestChannel = 0;
    boxes.forEach((box, idx) => {
      if (box.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let mn = 255, mx = 0;
        for (const px of box) { if (px[c] < mn) mn = px[c]; if (px[c] > mx) mx = px[c]; }
        const score = (mx - mn) * Math.log2(box.length + 1);
        if (score > bestScore) { bestScore = score; best = idx; bestChannel = c; }
      }
    });
    if (best === -1 || bestScore <= 0) break;
    const box = boxes.splice(best, 1)[0].sort((a, b) => a[bestChannel] - b[bestChannel]);
    // Split at the midpoint of the channel range so distinct colour clusters
    // separate cleanly and population stays meaningful; fall back to the
    // population median when the midpoint would leave one side empty.
    const lo = box[0][bestChannel], hi = box[box.length - 1][bestChannel];
    const threshold = (lo + hi) / 2;
    let mid = box.findIndex((px) => px[bestChannel] > threshold);
    if (mid <= 0 || mid >= box.length) mid = Math.floor(box.length / 2);
    boxes.push(box.slice(0, mid), box.slice(mid));
  }
  const sampled = pixels.length;
  return boxes.filter((b) => b.length).map((box) => {
    let r = 0, g = 0, b = 0;
    for (const px of box) { r += px[0]; g += px[1]; b += px[2]; }
    r = Math.round(r / box.length); g = Math.round(g / box.length); b = Math.round(b / box.length);
    return { r, g, b, hex: rgbToHex(r, g, b), population: Math.round((box.length / sampled) * 10000) / 10000 };
  }).sort((a, b) => b.population - a.population);
}
const safeName = (name) => String(name || 'brand').replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();
export function paletteToCss(palette, name = 'brand') {
  const n = safeName(name);
  const lines = palette.map((c, i) => `  --${n}-${(i + 1) * 100}: ${c.hex};`);
  return `:root {\n${lines.join('\n')}\n}`;
}
export function paletteToTailwind(palette, name = 'brand') {
  const n = safeName(name).replace(/-/g, '');
  const entries = palette.map((c, i) => `    ${(i + 1) * 100}: '${c.hex}',`);
  return `{\n  ${n}: {\n${entries.join('\n')}\n  },\n}`;
}
