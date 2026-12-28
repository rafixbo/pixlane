// Filename sanitising, templates and de-duplication.
export function sanitizeFilename(name) {
  let s = String(name || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/-\./g, '.')
    .replace(/^\.+/, '')
    .replace(/[. -]+$/, '');
  // Windows reserved device names.
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(s)) s = '_' + s;
  if (!s) s = 'image';
  if (s.length > 180) {
    const dot = s.lastIndexOf('.');
    s = dot > 0 ? s.slice(0, 180 - (s.length - dot)) + s.slice(dot) : s.slice(0, 180);
  }
  return s;
}
export function renderFilename(template, vars = {}) {
  const ext = vars.ext || (vars.format === 'jpeg' ? 'jpg' : vars.format) || '';
  const pick = (v, fallback) => (v === undefined || v === null ? fallback : v);
  const map = {
    name: pick(vars.name, 'image'),
    w: pick(vars.width, ''), width: pick(vars.width, ''),
    h: pick(vars.height, ''), height: pick(vars.height, ''),
    format: pick(vars.format, ''), ext,
    index: pick(vars.index, ''),
    quality: vars.quality != null ? Math.round(vars.quality <= 1 ? vars.quality * 100 : vars.quality) : '',
    preset: pick(vars.preset, ''),
  };
  const rendered = String(template || '{name}.{ext}').replace(/\{(\w+)\}/g, (m, key) =>
    key in map ? String(map[key]) : m);
  // Clean dangling separators left by empty variables, keep the extension dot.
  return sanitizeFilename(rendered.replace(/-+/g, '-').replace(/-\./g, '.'));
}
export function dedupeNames(names) {
  const seen = new Map();
  return names.map((name) => {
    const key = String(name).toLowerCase();
    const count = seen.get(key) || 0;
    seen.set(key, count + 1);
    if (count === 0) return name;
    const dot = String(name).lastIndexOf('.');
    const suffix = `-${count + 1}`;
    let candidate = dot > 0 ? String(name).slice(0, dot) + suffix + String(name).slice(dot) : String(name) + suffix;
    // A literal "a-2.png" earlier in the list could collide; keep bumping.
    let n = count + 1;
    while (seen.has(candidate.toLowerCase())) {
      n++;
      candidate = dot > 0 ? String(name).slice(0, dot) + `-${n}` + String(name).slice(dot) : String(name) + `-${n}`;
    }
    seen.set(candidate.toLowerCase(), 1);
    return candidate;
  });
}
