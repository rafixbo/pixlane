// Pure geometry helpers for resizing, cropping and rotation.
const pos = (v) => Math.max(1, Math.round(v));
export function fitWithin(w, h, maxW, maxH, allowUpscale = false) {
  if (!(w > 0 && h > 0 && maxW > 0 && maxH > 0)) return { width: pos(w || 1), height: pos(h || 1), scale: 1 };
  let scale = Math.min(maxW / w, maxH / h);
  if (!allowUpscale) scale = Math.min(scale, 1);
  return { width: pos(w * scale), height: pos(h * scale), scale };
}
export function fillCrop(w, h, targetW, targetH) {
  const targetRatio = targetW / targetH;
  const ratio = w / h;
  let sw, sh;
  if (ratio > targetRatio) { sh = h; sw = Math.round(h * targetRatio); }
  else { sw = w; sh = Math.round(w / targetRatio); }
  sw = Math.min(sw, w); sh = Math.min(sh, h);
  return { sx: Math.round((w - sw) / 2), sy: Math.round((h - sh) / 2), sw, sh };
}
export function resizeByPercent(w, h, pct) {
  const scale = Math.max(0, pct) / 100;
  return { width: pos(w * scale), height: pos(h * scale), scale };
}
function gcd(a, b) { return b === 0 ? a : gcd(b, a % b); }
export function aspectLabel(w, h) {
  if (!(w > 0 && h > 0)) return '1:1';
  const rw = Math.round(w), rh = Math.round(h);
  const d = gcd(rw, rh);
  const a = rw / d, b = rh / d;
  if (a <= 32 && b <= 32) return `${a}:${b}`;
  return `${(w / h).toFixed(2)}:1`;
}
export function clampRect(rect, w, h) {
  const x = Math.min(Math.max(0, rect.x || 0), Math.max(0, w - 1));
  const y = Math.min(Math.max(0, rect.y || 0), Math.max(0, h - 1));
  const width = Math.min(Math.max(1, rect.width || 1), w - x);
  const height = Math.min(Math.max(1, rect.height || 1), h - y);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}
export function rotatedSize(w, h, degrees) {
  const d = ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
  return (d === 90 || d === 270) ? { width: h, height: w } : { width: w, height: h };
}
