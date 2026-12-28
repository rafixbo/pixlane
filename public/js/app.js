/* Pixlane studio — 100% on-device. Files never leave this tab. */
import { sniffFormat, formatBytes, savingsPercent, mimeForFormat, formatForMime, extForFormat } from './core/format.js';
import { fitWithin, fillCrop, resizeByPercent, aspectLabel, clampRect, rotatedSize } from './core/geometry.js';
import { SOCIAL_PRESETS, ICON_SIZES, RECIPES, getSocialPreset, getRecipe } from './core/presets.js';
import { medianCutPalette, averageColor, bestTextOn, paletteToCss, paletteToTailwind, contrastRatio } from './core/palette.js';
import { computeHistogram } from './core/histogram.js';
import { parseExif, orientationTransform } from './core/exif.js';
import { createZip } from './core/zip.js';
import { buildIco } from './core/ico.js';
import { optimizeSvg, svgDimensions } from './core/svg.js';
import { renderFilename, dedupeNames, sanitizeFilename } from './core/naming.js';
import { findQualityForTarget, planDownscaleSteps } from './core/target.js';
import { defaultSettings, validateSettings, mergeSettings } from './core/settings.js';

const $ = (id) => document.getElementById(id);
const els = {};
['fileInput','dropzone','fileList','queueCount','queueEmpty','clearQueue','loadSamples','stageEmpty','compare',
 'beforeImg','afterImg','beforeWrap','splitHandle','stageSpinner','infoBar','gpsBanner','svgTools','svgInfo',
 'svgResult','svgWidth','stats','statSaved','statDetail','progressWrap','progressBar','progressFill','progressText',
 'toasts','dropOverlay','presetGrid','recipeGrid','paletteOut','paletteMeta','exifOut','histogram','formatNote'
].forEach((id) => { els[id] = $(id); });

/* ---------- compatibility helpers (older Android Chrome / WebView) ---------- */
/* Storage access itself can throw in in-app browsers and private modes;
   an unguarded read here used to kill the whole studio before it booted. */
function storageGet(key) {
  try { return window.localStorage.getItem(key); } catch (err) { return null; }
}
function storageSet(key, value) {
  try { window.localStorage.setItem(key, value); } catch (err) { /* storage unavailable */ }
}
/* Blob arrayBuffer/text readers are missing on older WebViews; FileReader is not. */
function blobBytes(blob) {
  if (blob.arrayBuffer) return blob.arrayBuffer().then((b) => new Uint8Array(b));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error || new Error('file could not be read'));
    reader.readAsArrayBuffer(blob);
  });
}
function blobText(blob) {
  if (blob.text) return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('file could not be read'));
    reader.readAsText(blob);
  });
}
/* ctx.roundRect landed in Chrome 99; draw the same path by hand when absent. */
function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, radius); return; }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y); ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius); ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h); ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius); ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/* ---------- settings state ---------- */
const FALLBACK = {
  format: 'webp', quality: 82, targetEnabled: false, targetKB: 200, filenameTemplate: '{name}-pixlane',
  resizeMode: 'none', maxWidth: 1920, maxHeight: 1920, exactWidth: 1200, exactHeight: 630, percent: 50,
  cropAspect: 'none', rotate: 0, flipX: false, flipY: false, presetId: null,
  brightness: 100, contrast: 100, saturation: 100, blur: 0, grayscale: false, sepia: false,
  watermark: '', watermarkPosition: 'bottom-right', watermarkOpacity: 70,
  borderWidth: 0, borderColor: '#ffffff', cornerRadius: 0, backgroundColor: '#ffffff', flatten: false,
};
let settings = { ...FALLBACK };
try {
  const base = typeof defaultSettings === 'function' ? defaultSettings() : null;
  if (base && typeof base === 'object') settings = { ...settings, ...normalizeSettings(base) };
  const saved = JSON.parse(storageGet('pixlane-settings') || 'null');
  if (saved) settings = { ...settings, ...normalizeSettings(saved) };
} catch { /* fresh start */ }

/* Accept both our keys and likely core/recipe aliases. */
function normalizeSettings(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const s = { ...raw };
  const alias = {
    maxW: 'maxWidth', maxH: 'maxHeight', width: 'exactWidth', height: 'exactHeight',
    template: 'filenameTemplate', nameTemplate: 'filenameTemplate', targetSizeKB: 'targetKB',
    targetSize: 'targetKB', rotation: 'rotate', crop: 'cropAspect', radius: 'cornerRadius',
    border: 'borderWidth', bgColor: 'backgroundColor', background: 'backgroundColor',
    watermarkPos: 'watermarkPosition', preset: 'presetId', watermarkText: 'watermark',
    targetKb: 'targetKB',
  };
  for (const [from, to] of Object.entries(alias)) {
    if (s[from] !== undefined && s[to] === undefined) s[to] = s[from];
  }
  if (typeof s.quality === 'number' && s.quality > 0 && s.quality <= 1) s.quality = Math.round(s.quality * 100);
  if (typeof s.watermarkOpacity === 'number' && s.watermarkOpacity > 0 && s.watermarkOpacity <= 1) {
    s.watermarkOpacity = Math.round(s.watermarkOpacity * 100);
  }
  if (s.targetKB !== undefined) s.targetEnabled = Number(s.targetKB) > 0;
  if (s.resizeMode === 'preset') {
    const preset = (SOCIAL_PRESETS || []).find((p) => p.id === s.presetId);
    if (preset) { s.resizeMode = 'exact'; s.exactWidth = preset.width; s.exactHeight = preset.height; }
    else s.resizeMode = 'none';
  }
  if (s.format) s.format = String(s.format).toLowerCase().replace('jpg', 'jpeg');
  const out = {};
  for (const key of Object.keys(FALLBACK)) if (s[key] !== undefined) out[key] = s[key];
  if (s.targetKB !== undefined && s.targetEnabled === undefined && raw.targetEnabled === undefined && raw.targetKB !== undefined) {
    /* keep toggle as-is unless a recipe explicitly targets a size */
  }
  return out;
}
function persistSettings() {
  try {
    const toSave = { ...settings };
    if (typeof validateSettings === 'function' && typeof mergeSettings === 'function') {
      /* Validate a core-shaped copy; persist our full UI state. */
      validateSettings(mergeSettings({}, {
        format: settings.format, quality: settings.quality / 100,
        targetKb: settings.targetEnabled ? settings.targetKB : 0,
        resizeMode: settings.resizeMode, maxWidth: settings.maxWidth, maxHeight: settings.maxHeight,
        exactWidth: settings.exactWidth, exactHeight: settings.exactHeight, percent: settings.percent,
        presetId: settings.presetId, rotate: settings.rotate, flipX: settings.flipX, flipY: settings.flipY,
        brightness: settings.brightness, contrast: settings.contrast, saturation: settings.saturation,
        grayscale: settings.grayscale, sepia: settings.sepia, blur: settings.blur,
        watermarkText: settings.watermark, watermarkPosition: settings.watermarkPosition,
        watermarkOpacity: settings.watermarkOpacity / 100, borderWidth: settings.borderWidth,
        borderColor: settings.borderColor, cornerRadius: settings.cornerRadius,
        background: settings.backgroundColor, filenameTemplate: settings.filenameTemplate,
      }));
    }
    storageSet('pixlane-settings', JSON.stringify(toSave));
  } catch { /* storage unavailable */ }
}

/* ---------- helpers ---------- */
const queue = [];
let selectedId = null;
let uid = 0;
const selected = () => queue.find((i) => i.id === selectedId) || null;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
function toast(message, kind = '') {
  const el = document.createElement('div');
  el.className = `toast${kind ? ` is-${kind}` : ''}`;
  el.textContent = message;
  els.toasts.appendChild(el);
  setTimeout(() => el.remove(), 4600);
}
function fmtBytes(n) {
  try { if (typeof formatBytes === 'function') return formatBytes(n); } catch { /* fall through */ }
  if (!Number.isFinite(n)) return '—';
  const units = ['B', 'KB', 'MB', 'GB']; let i = 0; let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}
function savings(a, b) {
  try { if (typeof savingsPercent === 'function') return savingsPercent(a, b); } catch { /* fall through */ }
  return a > 0 ? ((a - b) / a) * 100 : 0;
}
function mimeFor(format) {
  try { const m = mimeForFormat(format); if (m) return m; } catch { /* fall through */ }
  return { webp: 'image/webp', jpeg: 'image/jpeg', png: 'image/png', avif: 'image/avif' }[format] || 'image/png';
}
function extFor(format) {
  try { const e = extForFormat(format); if (e) return String(e).replace(/^\./, ''); } catch { /* fall through */ }
  return { jpeg: 'jpg' }[format] || format;
}
function dimsOf(result, fallbackW, fallbackH) {
  if (!result || typeof result !== 'object') return { width: fallbackW, height: fallbackH };
  return {
    width: Math.max(1, Math.round(num(firstOf(result.width, result.w, result.targetWidth), fallbackW))),
    height: Math.max(1, Math.round(num(firstOf(result.height, result.h, result.targetHeight), fallbackH))),
  };
}
function rectOf(result, w, h) {
  if (!result || typeof result !== 'object') return { x: 0, y: 0, width: w, height: h };
  const r = result.crop && typeof result.crop === 'object' ? result.crop : result;
  return {
    x: Math.max(0, num(firstOf(r.x, r.sx, r.left), 0)),
    y: Math.max(0, num(firstOf(r.y, r.sy, r.top), 0)),
    width: Math.max(1, num(firstOf(r.width, r.w, r.sw, r.cropWidth), w)),
    height: Math.max(1, num(firstOf(r.height, r.h, r.sh, r.cropHeight), h)),
  };
}
async function downloadBlob(blob, name) {
  /* Inside the Android app, blob downloads do nothing in a WebView, so the
     native shell exposes a save bridge that writes to the Downloads folder. */
  if (window.PixlaneAndroid && window.PixlaneAndroid.saveFile) {
    try {
      const bytes = await blobBytes(blob);
      let binary = '';
      const chunk = 32768;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      window.PixlaneAndroid.saveFile(name, blob.type || 'application/octet-stream', btoa(binary));
      return;
    } catch (err) { /* fall through to the browser download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  /* Slow phones and download managers may read the blob late; keep it alive. */
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function toBlobResult(result, fallbackName) {
  const value = await result;
  if (value instanceof Blob) return value;
  if (value instanceof Uint8Array) return new Blob([value], { type: 'application/octet-stream' });
  if (value instanceof ArrayBuffer) return new Blob([value], { type: 'application/octet-stream' });
  if (value && value.blob instanceof Blob) return value.blob;
  if (value && value.data) return toBlobResult(value.data, fallbackName);
  throw new Error(`Could not build ${fallbackName}.`);
}
function firstOf() {
  for (let i = 0; i < arguments.length; i += 1) {
    if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i];
  }
  return undefined;
}
function debounce(fn, ms) { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; }
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Format support (feature-detect, never assume) */
const support = { webp: false, avif: false, jpeg: true, png: true };
(function detectFormats() {
  const c = document.createElement('canvas'); c.width = c.height = 2;
  for (const f of ['webp', 'avif']) {
    try { support[f] = c.toDataURL(mimeFor(f)).startsWith(`data:${mimeFor(f)}`); } catch { support[f] = false; }
  }
})();

/* ---------- theme ---------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeToggle').setAttribute('aria-pressed', String(theme === 'light'));
  storageSet('pixlane-theme', theme);
}
applyTheme(storageGet('pixlane-theme') === 'light' ? 'light' : 'dark');
$('themeToggle').addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
});

/* ---------- tabs ---------- */
const tabButtons = [...document.querySelectorAll('[role="tab"]')];
function activateTab(name, focus = false) {
  tabButtons.forEach((b) => {
    const on = b.dataset.tab === name;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    $(`panel-${b.dataset.tab}`).hidden = !on;
    $(`panel-${b.dataset.tab}`).classList.toggle('is-active', on);
    if (on && focus) b.focus();
  });
  if (name === 'palette' && selected()) refreshPalette(false);
}
tabButtons.forEach((b, i) => {
  b.addEventListener('click', () => activateTab(b.dataset.tab));
  b.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabButtons[(i + (e.key === 'ArrowRight' ? 1 : tabButtons.length - 1)) % tabButtons.length];
    activateTab(next.dataset.tab, true);
  });
});

/* ---------- queue intake ---------- */
async function addFiles(files) {
  const list = [...files].filter((f) => f && (f.type.startsWith('image/') || /\.svg$/i.test(f.name)));
  if (!list.length) { toast('No image files found in that drop.', 'error'); return; }
  let added = 0;
  for (const file of list) {
    try {
      const item = await makeItem(file);
      queue.push(item); added += 1;
      if (!selectedId) selectedId = item.id;
    } catch (err) {
      toast(`Could not read ${file.name}: ${err.message || err}`, 'error');
    }
  }
  renderQueue(); updateStats();
  if (added) { selectItem(selectedId, false); schedulePreview(); }
}
async function makeItem(file) {
  const bytes = await blobBytes(file);
  let format = '';
  try {
    const sniffed = sniffFormat(bytes);
    format = String((sniffed && typeof sniffed === 'object' ? sniffed.format : sniffed) || '').toLowerCase();
    if (format === 'unknown') format = '';
  } catch { /* ignore */ }
  if (!format) {
    try { format = String(formatForMime(file.type) || '').toLowerCase(); } catch { /* ignore */ }
  }
  const isSvg = format === 'svg' || file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const item = {
    id: ++uid, file, name: file.name, size: file.size, type: file.type, format: format || (isSvg ? 'svg' : ''),
    isSvg, url: URL.createObjectURL(file), width: 0, height: 0, exif: null,
    outputBlob: null, outputUrl: null, outputSize: null, outputName: null, outputWidth: 0, outputHeight: 0,
    error: null, svgText: null,
  };
  if (isSvg) {
    item.svgText = await blobText(file);
    try { const d = svgDimensions(item.svgText); Object.assign(item, dimsOf(d, 0, 0)); } catch { /* ignore */ }
  }
  if (!item.width) {
    const bmp = await decode(file, item);
    item.width = bmp.width; item.height = bmp.height;
    if (bmp.close) bmp.close();
  }
  if (format === 'jpeg' || file.type === 'image/jpeg') {
    try { item.exif = parseExif(bytes); } catch { item.exif = null; }
  }
  return item;
}
async function decode(file, item) {
  if (item && item.isSvg) return loadImage(item.url);
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* retry plain */ }
    try { return await createImageBitmap(file); } catch { /* fall back to img */ }
  }
  return loadImage(item ? item.url : URL.createObjectURL(file));
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image could not be decoded'));
    img.src = src;
  });
}

els.dropzone.addEventListener('click', () => els.fileInput.click());
els.dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.fileInput.click(); }
});
els.fileInput.addEventListener('change', () => { addFiles(els.fileInput.files); els.fileInput.value = ''; });
['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => {
  e.preventDefault(); els.dropOverlay.hidden = false; els.dropzone.classList.add('is-over');
}));
['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => {
  e.preventDefault();
  if (ev === 'dragleave' && e.relatedTarget) return;
  els.dropOverlay.hidden = true; els.dropzone.classList.remove('is-over');
}));
document.addEventListener('drop', async (e) => {
  const items = [...((e.dataTransfer && e.dataTransfer.items) || [])];
  const entries = items.map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (entries.some((en) => en.isDirectory)) {
    const files = [];
    for (const en of entries) await collectEntry(en, files);
    addFiles(files);
  } else if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
});
async function collectEntry(entry, out) {
  if (entry.isFile) {
    await new Promise((res) => entry.file((f) => { out.push(f); res(); }, res));
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    let batch;
    do {
      batch = await new Promise((res) => reader.readEntries(res, () => res([])));
      for (const child of batch) await collectEntry(child, out);
    } while (batch.length);
  }
}
document.addEventListener('paste', (e) => {
  const files = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (files.length) { e.preventDefault(); addFiles(files); }
});
els.clearQueue.addEventListener('click', () => {
  queue.forEach(releaseItem); queue.length = 0; selectedId = null;
  renderQueue(); renderStage(); updateStats();
});
function releaseItem(item) {
  URL.revokeObjectURL(item.url);
  if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
}
function removeItem(id) {
  const idx = queue.findIndex((i) => i.id === id);
  if (idx < 0) return;
  releaseItem(queue[idx]); queue.splice(idx, 1);
  if (selectedId === id) { const next = queue[Math.min(idx, queue.length - 1)]; selectedId = next ? next.id : null; }
  renderQueue(); renderStage(); updateStats(); schedulePreview();
}

/* ---------- sample photos (procedural, no network) ---------- */
els.loadSamples.addEventListener('click', async () => {
  try {
  const scenes = [
    ['sample-landscape.png', drawLandscape],
    ['sample-product.png', drawProduct],
    ['sample-portrait.png', drawPortrait],
  ];
  const files = [];
  for (const [name, draw] of scenes) {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1067;
    draw(c.getContext('2d'), c.width, c.height);
    const blob = await canvasBlob(c, 'image/png');
    try {
      files.push(new File([blob], name, { type: 'image/png' }));
    } catch (err) {
      /* Very old WebViews lack the File constructor; a named Blob works. */
      blob.name = name;
      files.push(blob);
    }
  }
  addFiles(files);
  toast('Sample photos added — try Process all.', 'success');
  } catch (err) {
    toast(`Sample photos failed: ${err.message || err}`, 'error');
  }
});
function drawLandscape(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2B4C9B'); sky.addColorStop(.55, '#E87A4D'); sky.addColorStop(1, '#FFC46B');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#FFE9B8'; ctx.beginPath(); ctx.arc(w * .72, h * .34, 92, 0, 7); ctx.fill();
  const ridge = (base, amp, color, seed) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 40) ctx.lineTo(x, base + Math.sin(x / 210 + seed) * amp + Math.sin(x / 67 + seed * 2) * amp * .35);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  };
  ridge(h * .58, 90, '#5B4A8A', 1); ridge(h * .7, 70, '#33415E', 4); ridge(h * .84, 46, '#16233D', 8);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 90; i += 1) ctx.fillRect((i * 173) % w, (i * 97) % (h * .4), 3, 3);
}
function drawProduct(ctx, w, h) {
  ctx.fillStyle = '#F3EFE7'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#E4DCCB'; ctx.fillRect(0, h * .74, w, h * .26);
  ctx.fillStyle = 'rgba(20,24,40,.18)';
  ctx.beginPath(); ctx.ellipse(w / 2, h * .79, 330, 42, 0, 0, 7); ctx.fill();
  const body = ctx.createLinearGradient(w * .38, 0, w * .62, 0);
  body.addColorStop(0, '#0F766E'); body.addColorStop(.5, '#14B8A6'); body.addColorStop(1, '#0B5A52');
  ctx.fillStyle = body;
  ctx.beginPath(); roundRectPath(ctx, w * .42, h * .3, w * .16, h * .47, 36); ctx.fill();
  ctx.fillStyle = '#FF5C39'; ctx.fillRect(w * .42, h * .52, w * .16, h * .07);
  ctx.fillStyle = '#131B33'; ctx.beginPath(); roundRectPath(ctx, w * .465, h * .2, w * .07, h * .1, 12); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(w * .45, h * .34, 16, h * .38);
  ctx.fillStyle = '#131B33'; ctx.font = `700 ${h * .045}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText('PIXLANE', w / 2, h * .68);
}
function drawPortrait(ctx, w, h) {
  const bg = ctx.createRadialGradient(w / 2, h * .4, 80, w / 2, h / 2, w * .7);
  bg.addColorStop(0, '#3D5A99'); bg.addColorStop(1, '#101A33');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,92,57,.9)'; ctx.beginPath(); ctx.arc(w * .78, h * .22, 120, 0, 7); ctx.fill();
  ctx.fillStyle = '#E8B08A'; ctx.beginPath(); ctx.ellipse(w / 2, h * .44, 150, 185, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#2A1D16'; ctx.beginPath(); ctx.ellipse(w / 2, h * .3, 165, 120, 0, Math.PI, 0); ctx.fill();
  ctx.fillRect(w / 2 - 165, h * .28, 52, h * .34); ctx.fillRect(w / 2 + 113, h * .28, 52, h * .34);
  ctx.fillStyle = '#14B8A6'; ctx.beginPath();
  ctx.moveTo(w * .3, h); ctx.quadraticCurveTo(w / 2, h * .6, w * .7, h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2A1D16';
  ctx.beginPath(); ctx.ellipse(w / 2 - 56, h * .44, 13, 8, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2 + 56, h * .44, 13, 8, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#B45A3C'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(w / 2, h * .53, 44, .25, Math.PI - .25); ctx.stroke();
}

/* ---------- canvas pipeline ---------- */
function canvasBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encoding failed'))), mime, quality);
  });
}
function cropRectFor(w, h, s) {
  let tw = 0; let th = 0;
  if (s.resizeMode === 'exact') { tw = num(s.exactWidth, w); th = num(s.exactHeight, h); }
  else if (s.cropAspect && s.cropAspect !== 'none') {
    const [a, b] = String(s.cropAspect).split(':').map(Number);
    if (a > 0 && b > 0) { tw = a * 100; th = b * 100; }
  }
  if (!tw || !th) return { x: 0, y: 0, width: w, height: h };
  try {
    const r = rectOf(fillCrop(w, h, tw, th), w, h);
    if (typeof clampRect === 'function') return rectOf(clampRect(r, w, h), w, h);
    return r;
  } catch {
    const scale = Math.max(tw / w, th / h);
    const cw = Math.min(w, tw / scale); const ch = Math.min(h, th / scale);
    return { x: (w - cw) / 2, y: (h - ch) / 2, width: cw, height: ch };
  }
}
function targetDims(cropW, cropH, s, scaleFactor = 1) {
  let d = { width: cropW, height: cropH };
  if (s.resizeMode === 'exact') d = { width: num(s.exactWidth, cropW), height: num(s.exactHeight, cropH) };
  else if (s.resizeMode === 'max') {
    try { d = dimsOf(fitWithin(cropW, cropH, num(s.maxWidth, cropW), num(s.maxHeight, cropH), false), cropW, cropH); }
    catch { const k = Math.min(1, num(s.maxWidth, cropW) / cropW, num(s.maxHeight, cropH) / cropH); d = { width: cropW * k, height: cropH * k }; }
  } else if (s.resizeMode === 'percent') {
    try { d = dimsOf(resizeByPercent(cropW, cropH, num(s.percent, 100)), cropW, cropH); }
    catch { d = { width: cropW * num(s.percent, 100) / 100, height: cropH * num(s.percent, 100) / 100 }; }
  }
  return {
    width: clamp(Math.round(d.width * scaleFactor), 1, 12000),
    height: clamp(Math.round(d.height * scaleFactor), 1, 12000),
  };
}
async function renderCanvas(item, s, scaleFactor = 1) {
  const src = await decode(item.file, item);
  const srcW = src.width; const srcH = src.height;
  const crop = cropRectFor(srcW, srcH, s);
  const rotate = ((num(s.rotate, 0) % 360) + 360) % 360;
  let rotDims = { width: crop.width, height: crop.height };
  try { rotDims = dimsOf(rotatedSize(crop.width, crop.height, rotate), crop.width, crop.height); }
  catch { if (rotate === 90 || rotate === 270) rotDims = { width: crop.height, height: crop.width }; }
  let out = targetDims(rotDims.width, rotDims.height, s, scaleFactor);
  /* Low-memory phones crash the tab on huge canvases (a 48 MP photo is
     8000x6000). Cap the working canvas; presets and exact sizes under the
     cap are untouched. */
  const MAX_DIM = 8192; const MAX_PIXELS = 16777216;
  const capScale = Math.min(1, MAX_DIM / out.width, MAX_DIM / out.height,
    Math.sqrt(MAX_PIXELS / (out.width * out.height)));
  if (capScale < 1) {
    out = {
      width: Math.max(1, Math.round(out.width * capScale)),
      height: Math.max(1, Math.round(out.height * capScale)),
    };
  }
  /* Orientation from EXIF is applied by the decoder (imageOrientation);
     orientationTransform is consulted for the record when present. */
  if (item.exif && item.exif.orientation) { try { orientationTransform(item.exif.orientation); } catch { /* ignore */ } }

  const border = clamp(Math.round(num(s.borderWidth, 0)), 0, 200);
  const radius = clamp(num(s.cornerRadius, 0), 0, 500);
  const canvas = document.createElement('canvas');
  canvas.width = out.width + border * 2;
  canvas.height = out.height + border * 2;
  const ctx = canvas.getContext('2d');
  const format = s.format || 'webp';
  if (border > 0) { ctx.fillStyle = s.borderColor || '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.save();
  if (radius > 0) {
    ctx.beginPath();
    roundRectPath(ctx, border, border, out.width, out.height, Math.min(radius, out.width / 2, out.height / 2));
    ctx.clip();
  }
  if (s.flatten || format === 'jpeg') {
    ctx.fillStyle = s.backgroundColor || '#ffffff';
    ctx.fillRect(border, border, out.width, out.height);
  }
  const filters = [
    `brightness(${num(s.brightness, 100)}%)`, `contrast(${num(s.contrast, 100)}%)`,
    `saturate(${num(s.saturation, 100)}%)`,
  ];
  if (s.grayscale) filters.push('grayscale(100%)');
  if (s.sepia) filters.push('sepia(80%)');
  if (num(s.blur, 0) > 0) filters.push(`blur(${num(s.blur, 0)}px)`);
  ctx.filter = filters.join(' ');
  ctx.translate(border + out.width / 2, border + out.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.scale(s.flipX ? -1 : 1, s.flipY ? -1 : 1);
  const swapped = rotate === 90 || rotate === 270;
  const drawW = swapped ? out.height : out.width;
  const drawH = swapped ? out.width : out.height;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, crop.x, crop.y, crop.width, crop.height, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
  if (src.close) src.close();
  if (s.watermark) drawWatermark(ctx, canvas, s);
  return canvas;
}
function drawWatermark(ctx, canvas, s) {
  const text = String(s.watermark).slice(0, 120);
  const size = clamp(Math.round(Math.min(canvas.width, canvas.height) * 0.045), 14, 96);
  ctx.save();
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.globalAlpha = clamp(num(s.watermarkOpacity, 70), 5, 100) / 100;
  const pad = Math.round(size * 0.7);
  const tw = ctx.measureText(text).width;
  const pos = s.watermarkPosition || 'bottom-right';
  let x = canvas.width - tw - pad; let y = canvas.height - pad;
  if (pos === 'bottom-left') x = pad;
  if (pos === 'top-right') y = pad + size;
  if (pos === 'top-left') { x = pad; y = pad + size; }
  if (pos === 'center') { x = (canvas.width - tw) / 2; y = canvas.height / 2; }
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);
  ctx.restore();
}
async function encodeCanvas(canvas, s) {
  const format = s.format || 'webp';
  const mime = mimeFor(format);
  const quality = format === 'png' ? undefined : clamp(num(s.quality, 82), 1, 100) / 100;
  const blob = await canvasBlob(canvas, mime, quality);
  if (blob.type && blob.type !== mime && format !== 'png') {
    throw new Error(`${format.toUpperCase()} encoding is not supported by this browser.`);
  }
  return blob;
}
async function processItem(item, overrides = {}) {
  const s = { ...settings, ...overrides };
  const targetBytes = s.targetEnabled ? Math.max(1024, num(s.targetKB, 200) * 1024) : 0;
  let scale = 1;
  let canvas = await renderCanvas(item, s, scale);
  let blob;
  if (!targetBytes || s.format === 'png') {
    blob = await encodeCanvas(canvas, s);
  } else {
    blob = await encodeToTarget(item, s, canvas, targetBytes);
    let guard = 0;
    while (blob.size > targetBytes && guard < 6) {
      guard += 1;
      let nextScale = scale * 0.82;
      try {
        const steps = planDownscaleSteps(canvas.width, canvas.height, targetBytes, blob.size);
        const step = Array.isArray(steps) ? steps[0] : null;
        if (step) {
          const d = dimsOf(step, canvas.width, canvas.height);
          if (d.width > 0 && d.width < canvas.width) nextScale = scale * (d.width / canvas.width);
          else if (step.scale) nextScale = scale * num(step.scale, 0.82);
        }
      } catch { /* use geometric step */ }
      scale = clamp(nextScale, 0.05, 1);
      canvas = await renderCanvas(item, s, scale);
      blob = await encodeToTarget(item, s, canvas, targetBytes);
    }
  }
  return { blob, width: canvas.width, height: canvas.height, settings: s };
}
async function encodeToTarget(item, s, canvas, targetBytes) {
  const mime = mimeFor(s.format);
  const encode = async (q) => {
    const quality = q > 1 ? q / 100 : q;
    const blob = await canvasBlob(canvas, mime, clamp(quality, 0.01, 1));
    return { size: blob.size, data: blob };
  };
  try {
    const result = await findQualityForTarget(encode, targetBytes, { minQuality: 0.05, maxQuality: 0.98 });
    if (result instanceof Blob) return result;
    if (result && result.data instanceof Blob) return result.data;
    if (result && result.blob instanceof Blob) return result.blob;
    const q = typeof result === 'number' ? result : num(result && result.quality, NaN);
    if (Number.isFinite(q)) return encode(q);
  } catch { /* fall back to own search */ }
  let lo = 0.05; let hi = 0.98; let best = await encode(hi);
  if (best.size <= targetBytes) return best.data;
  for (let i = 0; i < 8; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate = await encode(mid);
    if (candidate.size <= targetBytes) { best = candidate; lo = mid; } else hi = mid;
  }
  return best.data;
}
function outputName(item, s, width, height, index) {
  const base = item.name.replace(/\.[^.]+$/, '');
  const preset = s.presetId ? getPresetSafe(s.presetId) : null;
  const ctx = {
    name: base, index: index + 1, width, height, w: width, h: height,
    format: s.format, ext: extFor(s.format), quality: s.quality,
    preset: preset ? preset.id : '', original: item.name,
  };
  let name = '';
  try { name = renderFilename(s.filenameTemplate || '{name}-pixlane', ctx); } catch { name = ''; }
  if (!name) {
    name = String(s.filenameTemplate || '{name}-pixlane')
      .replace(/\{(\w+)\}/g, (_, k) => (ctx[k] !== undefined ? String(ctx[k]) : ''));
  }
  try { name = sanitizeFilename(name); } catch { name = name.replace(/[\\/:*?"<>|]/g, '-'); }
  if (!name) name = `${base}-pixlane`;
  if (new RegExp(`\\.${extFor(s.format)}$`, 'i').test(name)) return name;
  return `${name.replace(/\.(webp|jpe?g|png|avif|gif|bmp|svg|ico)$/i, '')}.${extFor(s.format)}`;
}
function getPresetSafe(id) {
  try { return getSocialPreset(id) || null; } catch { return (SOCIAL_PRESETS || []).find((p) => p.id === id) || null; }
}
async function storeOutput(item, result) {
  if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
  item.outputBlob = result.blob;
  item.outputUrl = URL.createObjectURL(result.blob);
  item.outputSize = result.blob.size;
  item.outputWidth = result.width; item.outputHeight = result.height;
  item.outputName = outputName(item, result.settings, result.width, result.height, queue.indexOf(item));
  item.error = null;
}

/* ---------- rendering: queue, stage, stats ---------- */
const ICONS = {
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M6 10l6 6 6-6M4 21h16"/></svg>',
  remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>',
};
function renderQueue() {
  els.queueCount.textContent = String(queue.length);
  els.queueEmpty.hidden = queue.length > 0;
  els.fileList.innerHTML = '';
  for (const item of queue) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `file-item${item.id === selectedId ? ' is-selected' : ''}`;
    btn.setAttribute('aria-label', `Select ${item.name}`);
    btn.setAttribute('aria-pressed', String(item.id === selectedId));
    let sizes = `${item.width}×${item.height} · ${fmtBytes(item.size)}`;
    if (item.outputSize !== null) {
      const pct = savings(item.size, item.outputSize);
      const label = `${pct >= 0 ? '−' : '+'}${Math.abs(pct).toFixed(0)}%`;
      sizes += ` → ${fmtBytes(item.outputSize)}<span class="save-badge${pct < 0 ? ' is-bigger' : ''}">${label}</span>`;
    }
    btn.innerHTML = `<img src="${item.url}" alt="">
      <span class="file-meta"><span class="file-name">${escapeHtml(item.name)}</span>
      <span class="file-sizes">${sizes}</span>
      ${item.error ? `<span class="file-error">${escapeHtml(item.error)}</span>` : ''}</span>
      <span class="file-actions">
        <span role="button" tabindex="0" data-act="download" aria-label="Download processed ${escapeHtml(item.name)}">${ICONS.download}</span>
        <span role="button" tabindex="0" data-act="remove" aria-label="Remove ${escapeHtml(item.name)}">${ICONS.remove}</span>
      </span>`;
    btn.addEventListener('click', (e) => {
      const actEl = e.target.closest('[data-act]'); const act = actEl ? actEl.dataset.act : undefined;
      if (act === 'remove') { removeItem(item.id); return; }
      if (act === 'download') { downloadOne(item); return; }
      selectItem(item.id);
    });
    btn.addEventListener('keydown', (e) => {
      const actEl = e.target.closest ? e.target.closest('[data-act]') : null;
      const act = actEl ? actEl.dataset.act : undefined;
      if (act && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault(); e.stopPropagation();
        if (act === 'remove') removeItem(item.id); else downloadOne(item);
      }
    });
    li.appendChild(btn);
    els.fileList.appendChild(li);
  }
}
function selectItem(id, preview = true) {
  selectedId = id;
  renderQueue(); renderStage(); renderExif();
  if (preview) schedulePreview();
}
function renderStage() {
  const item = selected();
  els.stageEmpty.hidden = Boolean(item);
  els.compare.hidden = !item;
  els.svgTools.hidden = !(item && item.isSvg);
  const hasGps = Boolean(item && item.exif && (item.exif.hasGps || item.exif.hasGPS || item.exif.gps));
  els.gpsBanner.hidden = !hasGps;
  if (!item) { els.infoBar.textContent = 'No image selected.'; return; }
  els.beforeImg.src = item.url;
  if (item.outputUrl) els.afterImg.src = item.outputUrl;
  else els.afterImg.src = item.url;
  let aspect = '';
  try { aspect = aspectLabel(item.width, item.height); } catch { /* ignore */ }
  const out = item.outputSize !== null
    ? ` → <strong>${item.outputWidth}×${item.outputHeight}</strong> · ${fmtBytes(item.outputSize)} (${savings(item.size, item.outputSize).toFixed(1)}% saved)`
    : ' · not processed yet';
  els.infoBar.innerHTML = `<strong>${escapeHtml(item.name)}</strong> · ${item.width}×${item.height}` +
    `${aspect ? ` (${escapeHtml(String(aspect))})` : ''} · ${(item.format || item.type || 'image').toUpperCase()} · ${fmtBytes(item.size)}${out}` +
    (hasGps ? ' · <span class="exif-gps">GPS present in original</span>' : '');
  if (item.isSvg) {
    els.svgInfo.textContent = `Vector source${item.width ? `, ${item.width}×${item.height}` : ''}. Optimize strips editor metadata; rasterize renders at any width.`;
    els.svgResult.textContent = '';
  }
}
function updateStats() {
  const done = queue.filter((i) => i.outputSize !== null);
  if (!queue.length) {
    els.statSaved.textContent = 'No exports yet';
    els.statDetail.textContent = 'Add images to see savings.';
    return;
  }
  const original = done.reduce((a, i) => a + i.size, 0);
  const output = done.reduce((a, i) => a + i.outputSize, 0);
  if (!done.length) {
    els.statSaved.textContent = `${queue.length} image${queue.length === 1 ? '' : 's'} queued`;
    els.statDetail.textContent = `${fmtBytes(queue.reduce((a, i) => a + i.size, 0))} total — press Process all.`;
    return;
  }
  els.statSaved.textContent = `Saved ${fmtBytes(Math.max(0, original - output))} (${savings(original, output).toFixed(1)}%)`;
  els.statDetail.textContent = `${done.length}/${queue.length} processed · ${fmtBytes(original)} → ${fmtBytes(output)}`;
}

/* Live preview of the selected image */
let previewToken = 0;
const schedulePreview = debounce(async () => {
  const item = selected();
  if (!item) return;
  const token = ++previewToken;
  els.stageSpinner.hidden = false;
  try {
    const result = await processItem(item);
    if (token !== previewToken) return;
    await storeOutput(item, result);
    renderQueue(); renderStage(); updateStats();
  } catch (err) {
    if (token === previewToken) { item.error = err.message || String(err); renderQueue(); }
  } finally {
    if (token === previewToken) els.stageSpinner.hidden = true;
  }
}, 260);

/* Before/after split */
let split = 50;
function setSplit(pct) {
  split = clamp(pct, 0, 100);
  els.beforeWrap.style.clipPath = `inset(0 ${100 - split}% 0 0)`;
  els.splitHandle.style.left = `${split}%`;
  els.splitHandle.setAttribute('aria-valuenow', String(Math.round(split)));
}
setSplit(50);
let dragging = false;
function splitFromEvent(e) {
  const rect = els.compare.getBoundingClientRect();
  setSplit(((e.clientX - rect.left) / rect.width) * 100);
}
els.compare.addEventListener('pointerdown', (e) => { dragging = true; els.compare.setPointerCapture(e.pointerId); splitFromEvent(e); });
els.compare.addEventListener('pointermove', (e) => { if (dragging) splitFromEvent(e); });
els.compare.addEventListener('pointerup', () => { dragging = false; });
els.splitHandle.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { setSplit(split - 4); e.preventDefault(); }
  if (e.key === 'ArrowRight') { setSplit(split + 4); e.preventDefault(); }
});
$('zoomFit').addEventListener('click', () => setZoom(false));
$('zoom100').addEventListener('click', () => setZoom(true));
function setZoom(actual) {
  els.compare.classList.toggle('is-100', actual);
  $('zoomFit').classList.toggle('is-active', !actual);
  $('zoom100').classList.toggle('is-active', actual);
  $('zoomFit').setAttribute('aria-pressed', String(!actual));
  $('zoom100').setAttribute('aria-pressed', String(actual));
}

/* ---------- controls binding ---------- */
const bindings = [
  ['optFormat', 'format', 'value'], ['optQuality', 'quality', 'number'],
  ['optTargetOn', 'targetEnabled', 'checked'], ['optTargetKB', 'targetKB', 'number'],
  ['optTemplate', 'filenameTemplate', 'value'], ['optResizeMode', 'resizeMode', 'value'],
  ['optMaxW', 'maxWidth', 'number'], ['optMaxH', 'maxHeight', 'number'],
  ['optExactW', 'exactWidth', 'number'], ['optExactH', 'exactHeight', 'number'],
  ['optPercent', 'percent', 'number'], ['optCrop', 'cropAspect', 'value'],
  ['optFlipX', 'flipX', 'checked'], ['optFlipY', 'flipY', 'checked'],
  ['optBrightness', 'brightness', 'number'], ['optContrast', 'contrast', 'number'],
  ['optSaturation', 'saturation', 'number'], ['optBlur', 'blur', 'number'],
  ['optGrayscale', 'grayscale', 'checked'], ['optSepia', 'sepia', 'checked'],
  ['optWatermark', 'watermark', 'value'], ['optWatermarkPos', 'watermarkPosition', 'value'],
  ['optWatermarkOpacity', 'watermarkOpacity', 'number'], ['optBorder', 'borderWidth', 'number'],
  ['optBorderColor', 'borderColor', 'value'], ['optRadius', 'cornerRadius', 'number'],
  ['optBgColor', 'backgroundColor', 'value'], ['optFlatten', 'flatten', 'checked'],
];
function syncControls() {
  for (const [id, key, kind] of bindings) {
    const el = $(id); if (!el) continue;
    if (kind === 'checked') el.checked = Boolean(settings[key]);
    else el.value = settings[key] === undefined || settings[key] === null ? '' : settings[key];
  }
  document.querySelectorAll('[data-rotate]').forEach((b) => {
    const on = Number(b.dataset.rotate) === num(settings.rotate, 0);
    b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on));
  });
  $('targetBox').hidden = !settings.targetEnabled;
  $('maxDims').hidden = settings.resizeMode !== 'max';
  $('exactDims').hidden = settings.resizeMode !== 'exact';
  $('percentField').hidden = settings.resizeMode !== 'percent';
  $('qualityOut').textContent = String(settings.quality);
  $('percentOut').textContent = `${settings.percent}%`;
  $('brightnessOut').textContent = `${settings.brightness}%`;
  $('contrastOut').textContent = `${settings.contrast}%`;
  $('saturationOut').textContent = `${settings.saturation}%`;
  $('blurOut').textContent = `${settings.blur} px`;
  $('wmOpacityOut').textContent = `${settings.watermarkOpacity}%`;
  document.querySelectorAll('.preset-card').forEach((c) => {
    c.classList.toggle('is-active', c.dataset.preset === settings.presetId);
  });
  updateFormatNote();
}
function updateFormatNote() {
  const f = settings.format;
  if (!support[f]) {
    els.formatNote.textContent = `${f.toUpperCase()} encoding is not available in this browser — pick another format.`;
  } else if (f === 'png') els.formatNote.textContent = 'PNG is lossless; quality and target size do not apply.';
  else if (f === 'avif') els.formatNote.textContent = 'AVIF gives tiny files but encodes slowly on large photos.';
  else if (f === 'jpeg') els.formatNote.textContent = 'JPEG has no transparency — it flattens onto the background color.';
  else els.formatNote.textContent = 'WebP keeps transparency and usually beats JPEG at the same quality.';
}
for (const [id, key, kind] of bindings) {
  const el = $(id); if (!el) continue;
  el.addEventListener('input', () => {
    settings[key] = kind === 'checked' ? el.checked : kind === 'number' ? num(el.value, settings[key]) : el.value;
    if (key === 'resizeMode' && settings.resizeMode !== 'exact') settings.presetId = null;
    syncControls(); persistSettings(); schedulePreview();
  });
}
document.querySelectorAll('[data-rotate]').forEach((b) => b.addEventListener('click', () => {
  settings.rotate = Number(b.dataset.rotate);
  syncControls(); persistSettings(); schedulePreview();
}));
document.querySelectorAll('.target-preset').forEach((b) => b.addEventListener('click', () => {
  settings.targetKB = Number(b.dataset.kb); settings.targetEnabled = true;
  syncControls(); persistSettings(); schedulePreview();
}));
$('resetAdjust').addEventListener('click', () => {
  Object.assign(settings, { brightness: 100, contrast: 100, saturation: 100, blur: 0, grayscale: false, sepia: false });
  syncControls(); persistSettings(); schedulePreview();
});
(function markUnsupportedFormats() {
  const select = $('optFormat');
  [...select.options].forEach((opt) => {
    if (!support[opt.value]) { opt.disabled = true; opt.textContent += ' — not supported here'; }
  });
  if (!support[settings.format]) settings.format = support.webp ? 'webp' : 'jpeg';
})();

/* ---------- presets ---------- */
function renderPresets() {
  const groups = new Map();
  for (const p of SOCIAL_PRESETS || []) {
    const g = p.group || 'Social';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  els.presetGrid.innerHTML = '';
  for (const [group, presets] of groups) {
    const h = document.createElement('h3');
    h.className = 'preset-group'; h.textContent = group;
    const wrap = document.createElement('div');
    wrap.className = 'preset-cards';
    for (const p of presets) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'preset-card'; b.dataset.preset = p.id;
      b.setAttribute('aria-label', `Apply preset ${p.name}, ${p.width} by ${p.height}`);
      b.innerHTML = `<strong>${escapeHtml(p.name)}</strong><span>${p.width}×${p.height}${p.note ? ` · ${escapeHtml(p.note)}` : ''}</span>`;
      b.addEventListener('click', () => {
        Object.assign(settings, {
          presetId: p.id, resizeMode: 'exact', exactWidth: p.width, exactHeight: p.height, cropAspect: 'none',
        });
        syncControls(); persistSettings(); schedulePreview();
        toast(`${p.name} applied — ${p.width}×${p.height} fill crop.`, 'success');
      });
      wrap.appendChild(b);
    }
    els.presetGrid.append(h, wrap);
  }
}
async function zipAndDownload(files, zipName) {
  let names = files.map((f) => f.name);
  try { names = dedupeNames(names); } catch { /* keep names */ }
  const payload = await Promise.all(files.map(async (f, i) => ({
    name: names[i] || f.name,
    data: f.data instanceof Uint8Array ? f.data : await blobBytes(f.data),
  })));
  const blob = await toBlobResult(createZip(payload), zipName);
  downloadBlob(blob.type ? blob : new Blob([blob], { type: 'application/zip' }), zipName);
}
function requireSelected(action) {
  const item = selected();
  if (!item) toast(`Add and select an image first to ${action}.`, 'error');
  return item;
}
function setProgress(done, total, label) {
  els.progressWrap.hidden = total === 0;
  const pct = total ? Math.round((done / total) * 100) : 0;
  els.progressFill.style.width = `${pct}%`;
  els.progressBar.setAttribute('aria-valuenow', String(pct));
  els.progressText.textContent = label || '';
  if (done >= total && total > 0) setTimeout(() => { els.progressWrap.hidden = true; }, 900);
}
$('exportSocial').addEventListener('click', async () => {
  const item = requireSelected('export a social pack'); if (!item) return;
  const presets = SOCIAL_PRESETS || [];
  const files = []; let failed = 0;
  for (let i = 0; i < presets.length; i += 1) {
    const p = presets[i];
    setProgress(i, presets.length, `${p.name}…`);
    try {
      const r = await processItem(item, {
        presetId: p.id, resizeMode: 'exact', exactWidth: p.width, exactHeight: p.height, cropAspect: 'none',
      });
      files.push({ name: `${item.name.replace(/\.[^.]+$/, '')}-${p.id}.${extFor(settings.format)}`, data: r.blob });
    } catch { failed += 1; }
  }
  setProgress(presets.length, presets.length, 'Zipping…');
  if (files.length) await zipAndDownload(files, 'pixlane-social-pack.zip');
  toast(`Social pack ready: ${files.length} sizes${failed ? `, ${failed} failed` : ''}.`, failed ? 'error' : 'success');
});
$('exportIcons').addEventListener('click', async () => {
  const item = requireSelected('export an icon pack'); if (!item) return;
  const sizes = (ICON_SIZES || []).map((s) => (typeof s === 'number' ? s : s.size)).filter(Boolean);
  const unique = [...new Set(sizes.length ? sizes : [16, 32, 48, 64, 128, 192, 256, 512])].sort((a, b) => a - b);
  const files = []; const icoEntries = [];
  for (let i = 0; i < unique.length; i += 1) {
    const size = unique[i];
    setProgress(i, unique.length, `Icon ${size}px…`);
    const r = await processItem(item, {
      format: 'png', targetEnabled: false, resizeMode: 'exact', exactWidth: size, exactHeight: size,
      cropAspect: 'none', borderWidth: 0, cornerRadius: 0, watermark: '', rotate: 0, flipX: false, flipY: false,
    });
    files.push({ name: `icon-${size}.png`, data: r.blob });
    if ([16, 24, 32, 48, 64, 128, 256].includes(size)) {
      icoEntries.push({ size, data: await blobBytes(r.blob) });
    }
  }
  try {
    const ico = await toBlobResult(buildIco(icoEntries), 'favicon.ico');
    files.push({ name: 'favicon.ico', data: ico });
  } catch { toast('ICO build failed; PNG icons are still included.', 'error'); }
  const snippet = [
    '<link rel="icon" href="favicon.ico" sizes="any">',
    ...unique.map((s) => `<link rel="icon" type="image/png" sizes="${s}x${s}" href="icon-${s}.png">`),
    '<link rel="apple-touch-icon" href="icon-180.png">',
    '',
    'Manifest icons:',
    JSON.stringify(unique.map((s) => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })), null, 2),
  ].join('\n');
  files.push({ name: 'manifest-snippet.txt', data: new Blob([snippet], { type: 'text/plain' }) });
  setProgress(unique.length, unique.length, 'Zipping…');
  await zipAndDownload(files, 'pixlane-icon-pack.zip');
  toast(`Icon pack ready: ${unique.length} PNG sizes + favicon.ico.`, 'success');
});
$('contactSheet').addEventListener('click', async () => {
  if (!queue.length) { toast('Add images first to build a contact sheet.', 'error'); return; }
  const cols = Math.min(4, Math.ceil(Math.sqrt(queue.length)));
  const cellW = 420; const cellH = 340; const labelH = 44;
  const rows = Math.ceil(queue.length / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW; canvas.height = rows * (cellH + labelH);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0B1020'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    const x = (i % cols) * cellW; const y = Math.floor(i / cols) * (cellH + labelH);
    try {
      const src = await decode(item.file, item);
      const k = Math.min((cellW - 24) / src.width, (cellH - 24) / src.height);
      const w = src.width * k; const h = src.height * k;
      ctx.drawImage(src, x + (cellW - w) / 2, y + (cellH - h) / 2, w, h);
      if (src.close) src.close();
    } catch { /* leave cell blank */ }
    ctx.fillStyle = '#F2F5FF'; ctx.font = '600 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    const label = item.name.length > 34 ? `${item.name.slice(0, 33)}…` : item.name;
    ctx.fillText(`${label} · ${item.width}×${item.height}`, x + cellW / 2, y + cellH + 30);
  }
  downloadBlob(await canvasBlob(canvas, 'image/png'), 'pixlane-contact-sheet.png');
  toast('Contact sheet downloaded.', 'success');
});

/* ---------- palette + histogram + EXIF ---------- */
let currentPalette = [];
function normalizeColor(c) {
  if (!c) return null;
  if (typeof c === 'string') return c.startsWith('#') ? c : `#${c}`;
  if (c.hex) return c.hex.startsWith('#') ? c.hex : `#${c.hex}`;
  if (Number.isFinite(c.r)) {
    const hex = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
  }
  return null;
}
async function refreshPalette(announce = true) {
  const item = selected();
  if (!item) { if (announce) toast('Select an image first.', 'error'); return; }
  try {
    const src = await decode(item.file, item);
    const k = Math.min(1, 128 / Math.max(src.width, src.height));
    const w = Math.max(1, Math.round(src.width * k)); const h = Math.max(1, Math.round(src.height * k));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, 0, 0, w, h);
    if (src.close) src.close();
    const { data } = ctx.getImageData(0, 0, w, h);
    const raw = medianCutPalette(data, w, h, 8) || [];
    currentPalette = (Array.isArray(raw) ? raw : raw.colors || []).map(normalizeColor).filter(Boolean);
    let avg = null;
    try { avg = normalizeColor(averageColor(data)); } catch { /* ignore */ }
    renderPalette(avg);
    drawHistogram(data);
    let meta = avg ? `Average color ${avg.toUpperCase()}. ` : '';
    if (currentPalette.length >= 2) {
      try {
        const ratio = contrastRatio(currentPalette[0], currentPalette[1]);
        meta += `Contrast between the top two colors: ${Number(ratio).toFixed(2)}:1 ` +
          `(${ratio >= 4.5 ? 'passes' : 'below'} WCAG AA for text).`;
      } catch { /* ignore */ }
    }
    els.paletteMeta.textContent = meta;
    if (announce) toast('Palette extracted — click a swatch to copy its hex.', 'success');
  } catch (err) {
    toast(`Palette failed: ${err.message || err}`, 'error');
  }
}
function renderPalette(avg) {
  if (!currentPalette.length) {
    els.paletteOut.innerHTML = '<p class="empty-note">No colors found in this image.</p>';
    return;
  }
  const swatches = currentPalette.map((hex) => {
    let fg = '#FFFFFF';
    try { fg = bestTextOn(hex) || fg; } catch { /* ignore */ }
    return `<button type="button" class="swatch" data-hex="${hex}" aria-label="Copy color ${hex}">
      <i style="background:${hex}"></i><span>${hex.toUpperCase()}</span></button>`;
  }).join('');
  els.paletteOut.innerHTML = `<div class="swatches">${swatches}</div>` +
    (avg ? `<p class="note">Average <strong style="color:${avg}">●</strong> ${avg.toUpperCase()}</p>` : '');
  els.paletteOut.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', async () => {
    await copyText(b.dataset.hex.toUpperCase());
    toast(`Copied ${b.dataset.hex.toUpperCase()}`, 'success');
  }));
}
function drawHistogram(rgba) {
  let hist;
  try { hist = computeHistogram(rgba); } catch { return; }
  const channels = [
    ['r', 'rgba(255,92,57,.75)'], ['g', 'rgba(20,184,166,.75)'], ['b', 'rgba(80,130,255,.75)'],
  ].map(([key, color]) => {
    const arr = (hist && hist[key]) || (hist && hist[key.toUpperCase()]) || (key === 'r' && Array.isArray(hist) ? hist : null);
    return arr && arr.length ? { arr: [...arr], color } : null;
  }).filter(Boolean);
  const canvas = els.histogram; const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!channels.length) return;
  const max = Math.max.apply(null, channels.reduce((all, c) => all.concat(c.arr), []));
  ctx.globalCompositeOperation = 'lighter';
  for (const { arr, color } of channels) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, canvas.height);
    const step = canvas.width / arr.length;
    arr.forEach((v, i) => ctx.lineTo(i * step, canvas.height - (v / max) * (canvas.height - 12)));
    ctx.lineTo(canvas.width, canvas.height); ctx.closePath(); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}
$('extractPalette').addEventListener('click', () => refreshPalette(true));
$('copyCss').addEventListener('click', async () => {
  if (!currentPalette.length) { toast('Extract a palette first.', 'error'); return; }
  let text = '';
  try { text = paletteToCss(currentPalette.map((hex) => ({ hex }))); } catch { /* fallback below */ }
  if (!text) text = `:root {\n${currentPalette.map((c, i) => `  --pixlane-${i + 1}: ${c};`).join('\n')}\n}`;
  toast(await copyText(String(text)) ? 'CSS variables copied.' : 'Copy failed in this browser.', 'success');
});
$('copyTailwind').addEventListener('click', async () => {
  if (!currentPalette.length) { toast('Extract a palette first.', 'error'); return; }
  let text = '';
  try { text = paletteToTailwind(currentPalette.map((hex) => ({ hex }))); } catch { /* fallback below */ }
  if (!text) text = `colors: {\n  pixlane: {\n${currentPalette.map((c, i) => `    ${i + 1}: '${c}',`).join('\n')}\n  },\n}`;
  toast(await copyText(String(text)) ? 'Tailwind snippet copied.' : 'Copy failed in this browser.', 'success');
});
function flattenExif(exif) {
  const rows = [];
  const skip = new Set(['hasGps', 'hasGPS', 'gps', 'raw', 'thumbnail']);
  const source = exif.fields && typeof exif.fields === 'object' ? { ...exif, ...exif.fields } : exif;
  for (const [key, value] of Object.entries(source)) {
    if (skip.has(key) || value === null || value === undefined || typeof value === 'object' || typeof value === 'function') continue;
    const label = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
    rows.push([label, String(value)]);
  }
  return rows;
}
function renderExif() {
  const item = selected();
  if (!item || !item.exif) {
    els.exifOut.innerHTML = `<p class="empty-note">${item && item.format !== 'jpeg'
      ? 'EXIF lives in JPEG photos — this file has none to show.'
      : 'Select a JPEG to inspect its embedded details.'}</p>`;
    return;
  }
  const rows = flattenExif(item.exif);
  const hasGps = Boolean(item.exif.hasGps || item.exif.hasGPS || item.exif.gps);
  els.exifOut.innerHTML =
    (hasGps ? '<p class="exif-gps">GPS location present — stripped from every export.</p>' : '') +
    (rows.length
      ? `<dl>${rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>`
      : '<p class="empty-note">No readable EXIF fields in this photo.</p>');
}

/* ---------- recipes ---------- */
function userRecipes() {
  try { return JSON.parse(storageGet('pixlane-recipes') || '[]'); } catch (err) { return []; }
}
function saveUserRecipes(list) {
  storageSet('pixlane-recipes', JSON.stringify(list));
}
function applyRecipe(recipe) {
  let full = recipe;
  try { full = getRecipe(recipe.id) || recipe; } catch { /* use given */ }
  const patch = normalizeSettings(full.settings || full);
  settings = { ...settings, ...patch };
  if (!support[settings.format]) settings.format = support.webp ? 'webp' : 'jpeg';
  syncControls(); persistSettings(); schedulePreview();
  toast(`Recipe applied: ${full.name || recipe.name || 'Custom'}`, 'success');
}
function renderRecipes() {
  els.recipeGrid.innerHTML = '';
  const all = [...(RECIPES || []), ...userRecipes()];
  if (!all.length) {
    els.recipeGrid.innerHTML = '<p class="empty-note">No recipes yet — save your current setup below.</p>';
    return;
  }
  for (const recipe of all) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'recipe-card';
    b.innerHTML = `<strong>${escapeHtml(recipe.name || 'Untitled recipe')}</strong>` +
      `<span>${escapeHtml(recipe.description || 'Saved studio setup.')}</span>`;
    b.addEventListener('click', () => applyRecipe(recipe));
    els.recipeGrid.appendChild(b);
  }
}
$('saveRecipe').addEventListener('click', () => {
  const name = $('recipeName').value.trim() || `My recipe ${userRecipes().length + 1}`;
  const list = userRecipes();
  list.push({ id: `user-${Date.now()}`, name, description: 'Saved from your current studio setup.', settings: { ...settings } });
  saveUserRecipes(list); $('recipeName').value = '';
  renderRecipes();
  toast(`Recipe saved: ${name}`, 'success');
});
$('exportRecipes').addEventListener('click', () => {
  const list = userRecipes();
  downloadBlob(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }), 'pixlane-recipes.json');
  toast(`Exported ${list.length} saved recipe${list.length === 1 ? '' : 's'}.`, 'success');
});
$('importRecipesBtn').addEventListener('click', () => $('importRecipes').click());
$('importRecipes').addEventListener('change', async () => {
  const file = $('importRecipes').files[0];
  $('importRecipes').value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await blobText(file));
    const incoming = (Array.isArray(parsed) ? parsed : parsed.recipes || [])
      .filter((r) => r && typeof r === 'object' && (r.settings || r.format))
      .map((r, i) => ({
        id: r.id || `imported-${Date.now()}-${i}`,
        name: String(r.name || 'Imported recipe'),
        description: String(r.description || 'Imported recipe.'),
        settings: normalizeSettings(r.settings || r),
      }));
    if (!incoming.length) throw new Error('no recipes found in that file');
    saveUserRecipes([...userRecipes(), ...incoming]);
    renderRecipes();
    toast(`Imported ${incoming.length} recipe${incoming.length === 1 ? '' : 's'}.`, 'success');
  } catch (err) {
    toast(`Import failed: ${err.message || err}`, 'error');
  }
});

/* ---------- SVG tools ---------- */
$('svgOptimize').addEventListener('click', async () => {
  const item = selected();
  if (!item || !item.isSvg) return;
  try {
    const text = item.svgText !== null && item.svgText !== undefined ? item.svgText : await blobText(item.file);
    const result = optimizeSvg(text);
    const optimized = typeof result === 'string' ? result : result.svg || result.data || result.output;
    if (!optimized) throw new Error('optimizer returned nothing');
    const before = new Blob([text]).size; const after = new Blob([optimized]).size;
    downloadBlob(new Blob([optimized], { type: 'image/svg+xml' }),
      `${item.name.replace(/\.svg$/i, '')}-optimized.svg`);
    els.svgResult.textContent = `Optimized: ${fmtBytes(before)} → ${fmtBytes(after)} (${savings(before, after).toFixed(1)}% saved).`;
    toast('Optimized SVG downloaded.', 'success');
  } catch (err) {
    toast(`SVG optimize failed: ${err.message || err}`, 'error');
  }
});
$('svgRasterize').addEventListener('click', async () => {
  const item = selected();
  if (!item || !item.isSvg) return;
  try {
    const width = clamp(Math.round(num($('svgWidth').value, 1024)), 16, 8192);
    const ratio = item.width && item.height ? item.height / item.width : 1;
    const height = Math.max(1, Math.round(width * ratio));
    const result = await processItem(item, {
      format: 'png', targetEnabled: false, resizeMode: 'exact', exactWidth: width, exactHeight: height,
      cropAspect: 'none', borderWidth: 0, watermark: '',
    });
    downloadBlob(result.blob, `${item.name.replace(/\.svg$/i, '')}-${width}px.png`);
    els.svgResult.textContent = `Rasterized at ${width}×${height} PNG (${fmtBytes(result.blob.size)}).`;
    toast('PNG downloaded.', 'success');
  } catch (err) {
    toast(`Rasterize failed: ${err.message || err}`, 'error');
  }
});

/* ---------- batch actions ---------- */
async function processAll() {
  if (!queue.length) { toast('Add images first.', 'error'); return 0; }
  toast('Processing on this device — large photos can take a while on slower phones.');
  let done = 0; let failed = 0;
  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    setProgress(i, queue.length, `${item.name}…`);
    try {
      await storeOutput(item, await processItem(item));
      done += 1;
    } catch (err) {
      item.error = err.message || String(err); failed += 1;
    }
    renderQueue(); updateStats();
  }
  setProgress(queue.length, queue.length, 'Done');
  renderStage();
  toast(`Processed ${done} image${done === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}.`,
    failed ? 'error' : 'success');
  return done;
}
async function downloadOne(item) {
  try {
    if (!item.outputBlob) await storeOutput(item, await processItem(item));
    downloadBlob(item.outputBlob, item.outputName);
    renderQueue(); renderStage(); updateStats();
  } catch (err) {
    toast(`Could not process ${item.name}: ${err.message || err}`, 'error');
  }
}
async function downloadZip() {
  if (!queue.length) { toast('Add images first.', 'error'); return; }
  const missing = queue.filter((i) => !i.outputBlob);
  if (missing.length) await processAll();
  const ready = queue.filter((i) => i.outputBlob);
  if (!ready.length) { toast('Nothing could be processed for the ZIP.', 'error'); return; }
  await zipAndDownload(ready.map((i) => ({ name: i.outputName, data: i.outputBlob })), 'pixlane-export.zip');
  toast(`ZIP ready with ${ready.length} image${ready.length === 1 ? '' : 's'}.`, 'success');
}
$('processAll').addEventListener('click', processAll);
$('downloadZip').addEventListener('click', downloadZip);
$('downloadSelected').addEventListener('click', () => {
  const item = requireSelected('download'); if (item) downloadOne(item);
});
$('copyOutput').addEventListener('click', async () => {
  const item = requireSelected('copy'); if (!item) return;
  try {
    if (!item.outputBlob) await storeOutput(item, await processItem(item));
    if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) throw new Error('unsupported');
    let blob = item.outputBlob;
    if (blob.type !== 'image/png') {
      /* Most browsers only accept PNG on the clipboard. */
      const img = await loadImage(item.outputUrl);
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      blob = await canvasBlob(c, 'image/png');
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Output copied to clipboard.', 'success');
  } catch {
    toast('Clipboard image copy is not available here — use Download instead.', 'error');
  }
});

/* ---------- keyboard ---------- */
document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
    e.preventDefault(); els.fileInput.click(); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault(); downloadZip(); return;
  }
  if (typing) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
    e.preventDefault(); removeItem(selectedId); return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!queue.length) return;
    e.preventDefault();
    const idx = queue.findIndex((i) => i.id === selectedId);
    const next = queue[clamp(idx + (e.key === 'ArrowDown' ? 1 : -1), 0, queue.length - 1)];
    if (next) selectItem(next.id);
  }
});

/* ---------- init ---------- */
renderPresets();
renderRecipes();
syncControls();
renderQueue();
renderStage();
updateStats();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* offline shell is a bonus */ });
}
