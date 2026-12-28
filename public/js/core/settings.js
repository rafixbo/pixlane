// Shared conversion settings: defaults, validation, safe merging.
export function defaultSettings() {
  return {
    format: 'webp', quality: 0.82, targetKb: 0,
    resizeMode: 'none', maxWidth: 1920, maxHeight: 1920,
    exactWidth: 1200, exactHeight: 630, percent: 100, presetId: null,
    rotate: 0, flipX: false, flipY: false,
    brightness: 100, contrast: 100, saturation: 100,
    grayscale: false, sepia: false, blur: 0,
    watermarkText: '', watermarkPosition: 'bottom-right', watermarkOpacity: 0.35,
    borderWidth: 0, borderColor: '#ffffff', cornerRadius: 0,
    background: '#ffffff', filenameTemplate: '{name}-{w}x{h}.{ext}',
    stripMetadata: true,
  };
}
const FORMATS = ['webp', 'jpeg', 'png', 'avif', 'gif', 'bmp', 'svg', 'ico'];
const RESIZE_MODES = ['none', 'max', 'exact', 'percent', 'preset'];
const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'];
const HEX = /^#[0-9a-f]{6}$/i;
export function validateSettings(s) {
  const errors = [];
  if (!s || typeof s !== 'object') return { ok: false, errors: ['settings must be an object'] };
  if (!FORMATS.includes(s.format)) errors.push(`format must be one of ${FORMATS.join(', ')}`);
  if (!(s.quality > 0 && s.quality <= 1)) errors.push('quality must be greater than 0 and at most 1');
  if (!(s.targetKb >= 0)) errors.push('targetKb must be 0 or more');
  if (!RESIZE_MODES.includes(s.resizeMode)) errors.push(`resizeMode must be one of ${RESIZE_MODES.join(', ')}`);
  for (const k of ['maxWidth', 'maxHeight', 'exactWidth', 'exactHeight']) {
    if (s[k] != null && !(Number.isFinite(s[k]) && s[k] >= 1 && s[k] <= 20000)) errors.push(`${k} must be between 1 and 20000`);
  }
  if (!(s.percent >= 1 && s.percent <= 400)) errors.push('percent must be between 1 and 400');
  if (![0, 90, 180, 270].includes(s.rotate)) errors.push('rotate must be 0, 90, 180 or 270');
  for (const k of ['brightness', 'contrast', 'saturation']) {
    if (!(s[k] >= 0 && s[k] <= 300)) errors.push(`${k} must be between 0 and 300`);
  }
  if (!(s.blur >= 0 && s.blur <= 50)) errors.push('blur must be between 0 and 50');
  if (!POSITIONS.includes(s.watermarkPosition)) errors.push(`watermarkPosition must be one of ${POSITIONS.join(', ')}`);
  if (!(s.watermarkOpacity >= 0 && s.watermarkOpacity <= 1)) errors.push('watermarkOpacity must be between 0 and 1');
  if (!(s.borderWidth >= 0 && s.borderWidth <= 200)) errors.push('borderWidth must be between 0 and 200');
  if (!(s.cornerRadius >= 0 && s.cornerRadius <= 1000)) errors.push('cornerRadius must be between 0 and 1000');
  for (const k of ['borderColor', 'background']) if (!HEX.test(s[k] || '')) errors.push(`${k} must be a #rrggbb colour`);
  if (!String(s.filenameTemplate || '').trim()) errors.push('filenameTemplate must not be empty');
  return { ok: errors.length === 0, errors };
}
export function mergeSettings(base, patch) {
  const out = { ...defaultSettings(), ...(base || {}) };
  const known = new Set(Object.keys(defaultSettings()));
  for (const [k, v] of Object.entries(patch || {})) if (known.has(k) && v !== undefined) out[k] = v;
  // Drop any unknown keys that arrived via base.
  for (const k of Object.keys(out)) if (!known.has(k)) delete out[k];
  return out;
}
