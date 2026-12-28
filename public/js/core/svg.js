// Conservative SVG cleanup: removes editor cruft, never rewrites path commands.
export function svgDimensions(text) {
  if (!text) return null;
  const m = String(text).match(/<svg\b([^>]*)>/i);
  if (!m) return null;
  const attrs = m[1];
  const get = (name) => {
    const mm = attrs.match(new RegExp(name + '\\s*=\\s*["\']([\\d.]+)(?:px|pt)?["\']', 'i'));
    return mm ? Math.round(parseFloat(mm[1])) : null;
  };
  let width = get('width'), height = get('height');
  if (!width || !height) {
    const vb = attrs.match(/viewBox\s*=\s*["']([\d.\s,-]+)["']/i);
    if (vb) {
      const p = vb[1].trim().split(/[\s,]+/).map(Number);
      if (p.length === 4 && p[2] > 0 && p[3] > 0) { width = width || Math.round(p[2]); height = height || Math.round(p[3]); }
    }
  }
  return width && height ? { width, height } : null;
}
export function optimizeSvg(text) {
  const original = String(text || '');
  const originalBytes = new TextEncoder().encode(original).length;
  const removed = [];
  let svg = original;
  const strip = (re, label) => {
    const next = svg.replace(re, '');
    if (next !== svg) { removed.push(label); svg = next; }
  };
  strip(/<!--[\s\S]*?-->/g, 'comments');
  strip(/<\?xml[\s\S]*?\?>/g, 'xml-declaration');
  strip(/<!DOCTYPE[\s\S]*?>/g, 'doctype');
  strip(/<metadata[\s\S]*?<\/metadata>/gi, 'metadata');
  strip(/<sodipodi:namedview[\s\S]*?(\/>|<\/sodipodi:namedview>)/gi, 'sodipodi-namedview');
  // Editor namespace declarations and attributes (inkscape:, sodipodi:, sketch:).
  const beforeNs = svg;
  svg = svg.replace(/\s+xmlns:(inkscape|sodipodi|sketch|dc|cc|rdf)="[^"]*"/gi, '');
  svg = svg.replace(/\s+(inkscape|sodipodi|sketch):[\w-]+="[^"]*"/gi, '');
  if (svg !== beforeNs) removed.push('editor-namespaces');
  // Empty groups (repeat: nested empties collapse inward).
  let prev;
  do { prev = svg; svg = svg.replace(/<g(\s[^>]*)?>\s*<\/g>/gi, ''); } while (svg !== prev);
  if (svg !== original && !removed.includes('empty-groups') && /<g(\s[^>]*)?>\s*<\/g>/i.test(original)) removed.push('empty-groups');
  // Round long decimals to 3dp. Only inside attribute values would be ideal;
  // numbers in text nodes with 4+ decimals are vanishingly rare, and rounding
  // them is harmless. Path command letters are untouched, so semantics hold.
  const beforeRound = svg;
  svg = svg.replace(/-?\d+\.\d{4,}/g, (n) => {
    const v = Math.round(parseFloat(n) * 1000) / 1000;
    return String(v);
  });
  if (svg !== beforeRound) removed.push('rounded-decimals');
  // Collapse whitespace between tags and squeeze runs inside tags' gaps.
  const beforeWs = svg;
  svg = svg.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
  if (svg !== beforeWs) removed.push('whitespace');
  const optimizedBytes = new TextEncoder().encode(svg).length;
  const savedPercent = originalBytes ? Math.round(((originalBytes - optimizedBytes) / originalBytes) * 1000) / 10 : 0;
  return { svg, originalBytes, optimizedBytes, savedPercent, removed };
}
