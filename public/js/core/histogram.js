// Per-channel + luma histogram over RGBA pixels.
export function computeHistogram(rgba) {
  const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256), luma = new Uint32Array(256);
  let pixelCount = 0, lumaSum = 0, shadow = 0, highlight = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    const R = rgba[i], G = rgba[i + 1], B = rgba[i + 2];
    r[R]++; g[G]++; b[B]++;
    const y = Math.round(0.2126 * R + 0.7152 * G + 0.0722 * B);
    luma[y]++; lumaSum += y; pixelCount++;
    if (y <= 2) shadow++;
    if (y >= 253) highlight++;
  }
  const pct = (n) => (pixelCount ? Math.round((n / pixelCount) * 10000) / 100 : 0);
  return {
    r, g, b, luma,
    meanLuma: pixelCount ? Math.round((lumaSum / pixelCount) * 100) / 100 : 0,
    shadowClipPercent: pct(shadow),
    highlightClipPercent: pct(highlight),
    pixelCount,
  };
}
