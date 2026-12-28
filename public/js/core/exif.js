// Minimal JPEG EXIF (APP1/TIFF) parser. Never throws on malformed input.
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
export function parseExif(bytes) {
  try {
    if (!bytes || bytes.length < 4) return null;
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let tiff = -1;
    if (b[0] === 0xff && b[1] === 0xd8) {
      let o = 2;
      while (o + 4 <= b.length) {
        if (b[o] !== 0xff) break;
        const marker = b[o + 1];
        if (marker === 0xda || marker === 0xd9) break;
        const len = (b[o + 2] << 8) | b[o + 3];
        if (len < 2 || o + 2 + len > b.length + 2) break;
        if (marker === 0xe1 && o + 10 <= b.length &&
            b[o + 4] === 0x45 && b[o + 5] === 0x78 && b[o + 6] === 0x69 && b[o + 7] === 0x66 && b[o + 8] === 0 && b[o + 9] === 0) {
          tiff = o + 10; break;
        }
        o += 2 + len;
      }
    } else if ((b[0] === 0x49 && b[1] === 0x49) || (b[0] === 0x4d && b[1] === 0x4d)) {
      tiff = 0; // bare TIFF
    }
    if (tiff < 0 || tiff + 8 > b.length) return null;
    const le = b[tiff] === 0x49 && b[tiff + 1] === 0x49;
    if (!le && !(b[tiff] === 0x4d && b[tiff + 1] === 0x4d)) return null;
    const u16 = (o) => le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
    const u32 = (o) => (le
      ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24))
      : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3])) >>> 0;
    const i32 = (o) => u32(o) | 0;
    if (u16(tiff + 2) !== 42) return null;

    function readValue(type, count, valueOffset) {
      const size = (TYPE_SIZE[type] || 1) * count;
      const at = size <= 4 ? valueOffset : tiff + u32(valueOffset);
      if (at < 0 || at + size > b.length) return null;
      if (type === 2) { // ASCII
        let s = '';
        for (let i = 0; i < count; i++) { const c = b[at + i]; if (c === 0) break; s += String.fromCharCode(c); }
        return s.trim();
      }
      const nums = [];
      for (let i = 0; i < count; i++) {
        if (type === 1 || type === 7) nums.push(b[at + i]);
        else if (type === 3) nums.push(u16(at + i * 2));
        else if (type === 4) nums.push(u32(at + i * 4));
        else if (type === 9) nums.push(i32(at + i * 4));
        else if (type === 5) { const d = u32(at + i * 8 + 4); nums.push(d ? u32(at + i * 8) / d : 0); }
        else if (type === 10) { const d = i32(at + i * 8 + 4); nums.push(d ? i32(at + i * 8) / d : 0); }
        else return null;
      }
      return count === 1 ? nums[0] : nums;
    }
    function readIfd(offset, tags, prefix) {
      const at = tiff + offset;
      if (offset <= 0 || at + 2 > b.length) return;
      const count = u16(at);
      if (count > 512) return;
      for (let i = 0; i < count; i++) {
        const e = at + 2 + i * 12;
        if (e + 12 > b.length) break;
        const tag = u16(e), type = u16(e + 2), n = u32(e + 4);
        if (!TYPE_SIZE[type] || n > 100000) continue;
        const v = readValue(type, n, e + 8);
        if (v !== null && v !== undefined) tags[prefix + '0x' + tag.toString(16).padStart(4, '0')] = v;
      }
    }
    const tags = {};
    readIfd(u32(tiff + 4), tags, '');
    const exifPtr = tags['0x8769'], gpsPtr = tags['0x8825'];
    if (typeof exifPtr === 'number') readIfd(exifPtr, tags, 'exif:');
    if (typeof gpsPtr === 'number') readIfd(gpsPtr, tags, 'gps:');
    if (!Object.keys(tags).length) return null;

    let gps = null;
    const latArr = tags['gps:0x0002'], lonArr = tags['gps:0x0004'];
    if (Array.isArray(latArr) && Array.isArray(lonArr) && latArr.length >= 3 && lonArr.length >= 3) {
      let lat = latArr[0] + latArr[1] / 60 + latArr[2] / 3600;
      let lon = lonArr[0] + lonArr[1] / 60 + lonArr[2] / 3600;
      if (String(tags['gps:0x0001'] || 'N').toUpperCase().startsWith('S')) lat = -lat;
      if (String(tags['gps:0x0003'] || 'E').toUpperCase().startsWith('W')) lon = -lon;
      gps = { lat: Math.round(lat * 1e7) / 1e7, lon: Math.round(lon * 1e7) / 1e7 };
    }
    const str = (v) => (typeof v === 'string' && v ? v : null);
    const num = (v) => (typeof v === 'number' ? v : null);
    return {
      make: str(tags['0x010f']),
      model: str(tags['0x0110']),
      software: str(tags['0x0131']),
      datetime: str(tags['exif:0x9003']) || str(tags['0x0132']),
      orientation: num(tags['0x0112']),
      exposureTime: num(tags['exif:0x829a']),
      fNumber: num(tags['exif:0x829d']),
      iso: num(tags['exif:0x8827']),
      focalLength: num(tags['exif:0x920a']),
      gps,
      hasGps: gps !== null,
      tags,
    };
  } catch {
    return null;
  }
}
export function orientationTransform(orientation) {
  switch (orientation) {
    case 2: return { rotate: 0, flipX: true, flipY: false };
    case 3: return { rotate: 180, flipX: false, flipY: false };
    case 4: return { rotate: 0, flipX: false, flipY: true };
    case 5: return { rotate: 90, flipX: true, flipY: false };
    case 6: return { rotate: 90, flipX: false, flipY: false };
    case 7: return { rotate: 270, flipX: true, flipY: false };
    case 8: return { rotate: 270, flipX: false, flipY: false };
    default: return { rotate: 0, flipX: false, flipY: false };
  }
}
