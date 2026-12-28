// PNG-in-ICO container builder (Vista+ style entries).
export function buildIco(images) {
  const list = (images || []).filter((i) => i && i.data && i.data.length);
  const headerSize = 6 + list.length * 16;
  const total = headerSize + list.reduce((s, i) => s + i.data.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true);            // reserved
  dv.setUint16(2, 1, true);            // type: icon
  dv.setUint16(4, list.length, true);
  let offset = headerSize;
  list.forEach((img, i) => {
    const at = 6 + i * 16;
    const size = img.size || 256;
    out[at] = size >= 256 ? 0 : size;      // width (0 = 256)
    out[at + 1] = size >= 256 ? 0 : size;  // height
    out[at + 2] = 0;                        // palette colours
    out[at + 3] = 0;                        // reserved
    dv.setUint16(at + 4, 1, true);          // colour planes
    dv.setUint16(at + 6, 32, true);         // bits per pixel
    dv.setUint32(at + 8, img.data.length, true);
    dv.setUint32(at + 12, offset, true);
    out.set(img.data, offset);
    offset += img.data.length;
  });
  return out;
}
