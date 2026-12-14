/** Extract one SFNT face from a TTC/OTC; never relabel an entire collection as TTF.
 * OpenType table directory offsets are absolute in collections. Rebuild offsets,
 * alignment and checksums, discarding the no-longer-valid digital signature.
 */
export type FontIdentity = {
  postscriptName?: string;
  fullName?: string;
  family?: string;
  style?: string;
};
const tag = (bytes: Uint8Array, offset: number) =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4));
function tables(bytes: Uint8Array, base: number) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (base < 0 || base + 12 > bytes.length) throw Error('字体目录越界');
  const count = v.getUint16(base + 4);
  if (!count || count > 256 || base + 12 + 16 * count > bytes.length) throw Error('字体表目录无效');
  return Array.from({ length: count }, (_, i) => {
    const r = base + 12 + i * 16,
      offset = v.getUint32(r + 8),
      length = v.getUint32(r + 12);
    if (offset + length > bytes.length) throw Error('字体表内容越界');
    return { tag: tag(bytes, r), offset, length };
  });
}
export function collectionFaceOffset(bytes: Uint8Array, face: FontIdentity = {}): number {
  if (tag(bytes, 0) !== 'ttcf') return 0;
  if (bytes.length < 16) throw Error('字体集合头损坏');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    count = v.getUint32(8);
  if (
    ![0x10000, 0x20000].includes(v.getUint32(4)) ||
    !count ||
    count > 256 ||
    12 + count * 4 > bytes.length
  )
    throw Error('字体集合目录无效');
  const normalize = (s: string | undefined) => (s ?? '').replace(/\0/g, '').trim().toLowerCase();
  const matches = Array.from({ length: count }, (_, i) => {
    const base = v.getUint32(12 + i * 4),
      list = tables(bytes, base),
      name = list.find((t) => t.tag === 'name');
    const values = new Map<number, string[]>();
    if (name && name.length >= 6) {
      const n = v.getUint16(name.offset + 2),
        start = name.offset + v.getUint16(name.offset + 4);
      if (n > 4096 || 6 + n * 12 > name.length) throw Error('字体名称表无效');
      for (let j = 0; j < n; j++) {
        const r = name.offset + 6 + j * 12,
          platform = v.getUint16(r),
          id = v.getUint16(r + 6),
          size = v.getUint16(r + 8),
          at = start + v.getUint16(r + 10);
        if (at + size > name.offset + name.length || size > 4096) throw Error('字体名称内容越界');
        if (![0, 1, 3].includes(platform)) continue;
        const text = normalize(
          new TextDecoder(platform === 1 ? 'utf-8' : 'utf-16be').decode(
            bytes.subarray(at, at + size),
          ),
        );
        values.set(id, [...(values.get(id) ?? []), text]);
      }
    }
    const has = (ids: number[], s: string | undefined) =>
      !!s && ids.some((id) => values.get(id)?.includes(normalize(s)));
    const score = has([6], face.postscriptName)
      ? 100
      : has([4], face.fullName)
        ? 80
        : has([1, 16], face.family)
          ? 40 + (has([2, 17], face.style) ? 20 : 0)
          : 0;
    return { base, score };
  }).sort((a, b) => b.score - a.score);
  if (count === 1) return matches[0].base;
  if (!matches[0].score || matches[0].score === matches[1].score)
    throw Error(
      '无法在字体集合中唯一确定所选字体字重：' +
        (face.postscriptName ?? face.fullName ?? face.family ?? ''),
    );
  return matches[0].base;
}
export function embeddableFont(bytes: Uint8Array, face: FontIdentity = {}) {
  const sig = tag(bytes, 0),
    mimes: Record<string, string> = {
      wOFF: 'font/woff',
      wOF2: 'font/woff2',
      OTTO: 'font/otf',
      '\0\x01\0\0': 'font/ttf',
    };
  if (sig !== 'ttcf') {
    if (!mimes[sig]) throw Error('不支持的字体文件头');
    return { bytes, mime: mimes[sig] };
  }
  const base = collectionFaceOffset(bytes, face),
    signature = tag(bytes, base);
  if (!['OTTO', '\0\x01\0\0', 'true'].includes(signature))
    throw Error('字体集合中的字形格式不支持');
  const list = tables(bytes, base)
    .filter((t) => t.tag !== 'DSIG')
    .sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  const size = 12 + 16 * list.length + list.reduce((n, t) => n + Math.ceil(t.length / 4) * 4, 0);
  if (size > 64 * 1024 * 1024) throw Error('字体字形过大');
  const output = new Uint8Array(size),
    v = new DataView(output.buffer),
    power = 2 ** Math.floor(Math.log2(list.length));
  v.setUint32(0, signature === 'OTTO' ? 0x4f54544f : 0x10000);
  v.setUint16(4, list.length);
  v.setUint16(6, power * 16);
  v.setUint16(8, Math.log2(power));
  v.setUint16(10, list.length * 16 - power * 16);
  let cursor = 12 + 16 * list.length,
    head = -1;
  const checksum = (start: number, length: number) => {
    let sum = 0;
    for (let p = start; p < start + length; p += 4) sum = (sum + v.getUint32(p)) >>> 0;
    return sum;
  };
  list.forEach((t, i) => {
    const r = 12 + i * 16;
    output.set(
      [...t.tag].map((c) => c.charCodeAt(0)),
      r,
    );
    output.set(bytes.subarray(t.offset, t.offset + t.length), cursor);
    if (t.tag === 'head') {
      if (t.length < 12) throw Error('head表损坏');
      head = cursor;
      v.setUint32(cursor + 8, 0);
    }
    v.setUint32(r + 4, checksum(cursor, Math.ceil(t.length / 4) * 4));
    v.setUint32(r + 8, cursor);
    v.setUint32(r + 12, t.length);
    cursor += Math.ceil(t.length / 4) * 4;
  });
  if (head < 0) throw Error('字体缺少head表');
  v.setUint32(head + 8, (0xb1b0afba - checksum(0, size)) >>> 0);
  return { bytes: output, mime: signature === 'OTTO' ? 'font/otf' : 'font/ttf' };
}
