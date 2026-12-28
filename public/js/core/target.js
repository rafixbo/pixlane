// Hit a target file size: binary-search quality, then plan downscales.
export async function findQualityForTarget(encode, targetBytes, options = {}) {
  const { minQuality = 0.05, maxQuality = 0.95, maxIterations = 7 } = options;
  let iterations = 0;
  const probe = async (q) => { iterations++; const r = await encode(q); return { quality: q, size: r.size, data: r.data }; };

  const atMax = await probe(maxQuality);
  if (atMax.size <= targetBytes) return { ...atMax, withinTarget: true, iterations };
  const atMin = await probe(minQuality);
  if (atMin.size > targetBytes) return { ...atMin, withinTarget: false, iterations };

  let lo = minQuality, hi = maxQuality, best = atMin;
  while (iterations < maxIterations) {
    const mid = (lo + hi) / 2;
    const r = await probe(mid);
    if (r.size <= targetBytes) { best = r; lo = mid; } else { hi = mid; }
    if (hi - lo < 0.01) break;
  }
  return { ...best, withinTarget: best.size <= targetBytes, iterations };
}
export function planDownscaleSteps(width, height, targetBytes, currentBytes) {
  if (!(width > 0 && height > 0) || currentBytes <= targetBytes) return [];
  const steps = [];
  for (const scale of [0.85, 0.7, 0.55, 0.4, 0.3]) {
    steps.push({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), scale });
    if (currentBytes * scale * scale <= targetBytes) break;
  }
  return steps;
}
