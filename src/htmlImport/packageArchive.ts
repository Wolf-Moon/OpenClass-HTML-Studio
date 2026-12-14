// Archive preflight and bounded decoding shared in format with the classroom-flow host.
import JSZip from 'jszip';
import { LIMITS, safeAssetPath } from '../projectValidation';
const decoder = new TextDecoder('utf-8', { fatal: true });
interface Entry {
  size: number;
  crc: number;
}
interface EntryStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): EntryStream;
  on(event: 'error', callback: (error: unknown) => void): EntryStream;
  on(event: 'end', callback: () => void): EntryStream;
  pause(): EntryStream;
  resume(): EntryStream;
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
// Check directory sizes/paths before any decompression. No archive entries are extracted to disk.
export function inspectArchive(
  bytes: Uint8Array,
  kind: 'project' | 'component' | 'pptx' = 'project',
): Map<string, Entry> {
  if (bytes.byteLength > LIMITS.archive || bytes.byteLength < 22)
    throw Error('工程文件过大或不是有效 ZIP');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    u16 = (o: number) => view.getUint16(o, true),
    u32 = (o: number) => view.getUint32(o, true);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === bytes.length) {
      end = i;
      break;
    }
  if (end < 0 || u32(0) !== 0x04034b50) throw Error('工程 ZIP 目录损坏');
  const count = u16(end + 10),
    offset = u32(end + 16),
    directorySize = u32(end + 12);
  if (
    u16(end + 4) ||
    u16(end + 6) ||
    u16(end + 8) !== count ||
    count === 65535 ||
    offset === 0xffffffff ||
    directorySize === 0xffffffff
  )
    throw Error('不支持分卷或 ZIP64 工程');
  if (count < 2 || count > LIMITS.entries || offset + directorySize !== end)
    throw Error('工程目录数量或尺寸无效');
  const entries = new Map<string, Entry>(),
    folded = new Set<string>();
  let cursor = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw Error('工程 ZIP 条目损坏');
    const flags = u16(cursor + 8),
      method = u16(cursor + 10),
      compressed = u32(cursor + 20),
      size = u32(cursor + 24),
      nameLength = u16(cursor + 28),
      extra = u16(cursor + 30),
      comment = u16(cursor + 32),
      local = u32(cursor + 42);
    if (kind === 'component' || kind === 'pptx') {
      const mode = (u32(cursor + 38) >>> 16) & 0xf000;
      if (mode && ![0x8000, 0x4000].includes(mode)) throw Error('组件包不允许软链接或特殊文件');
      if (size > 1024 * 1024 && size / Math.max(1, compressed) > 200)
        throw Error('组件包压缩比过高');
    }
    const next = cursor + 46 + nameLength + extra + comment;
    if (next > end || local + 30 > offset) throw Error('工程 ZIP 偏移无效');
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (
      name !== 'manifest.json' &&
      name !== (kind === 'project' ? 'slides.json' : 'definition.json') &&
      name !== 'assets/' &&
      !(kind === 'component' && ['preview.png', 'README.md'].includes(name))
    )
      if (kind === 'pptx') {
        if (
          !name ||
          name.includes('\\') ||
          name.startsWith('/') ||
          name.split('/').some((p) => p === '..' || p === '.') ||
          /[\x00-\x1f]/.test(name)
        )
          throw Error('PPTX包含不安全路径');
      } else safeAssetPath(name);
    if (entries.has(name) || folded.has(name.toLowerCase())) throw Error('工程 ZIP 包含重名条目');
    if (flags & 1 || ![0, 8].includes(method) || u16(cursor + 34) !== 0)
      throw Error('不支持加密或此压缩方式的工程');
    const limit = name.endsWith('/')
      ? 0
      : (kind === 'pptx' && !/\.(xml|rels)$/i.test(name)) || name.startsWith('assets/')
        ? LIMITS.total
        : LIMITS.json;
    if (size > limit || compressed > LIMITS.archive || size === 0xffffffff || local === 0xffffffff)
      throw Error('工程条目超过解压限额');
    if (u32(local) !== 0x04034b50 || u16(local + 8) !== method) throw Error('工程本地条目损坏');
    const localName = u16(local + 26),
      localExtra = u16(local + 28),
      start = local + 30 + localName + localExtra;
    if (
      start + compressed > offset ||
      decoder.decode(bytes.subarray(local + 30, local + 30 + localName)) !== name
    )
      throw Error('工程条目名称或长度不一致');
    total += size;
    if (total > LIMITS.total) throw Error('工程解压后总量超过 1024 MB');
    entries.set(name, { size, crc: u32(cursor + 16) });
    folded.add(name.toLowerCase());
    cursor = next;
  }
  if (
    cursor !== end ||
    (kind === 'pptx'
      ? !entries.has('[Content_Types].xml')
      : !entries.has('manifest.json') ||
        !entries.has(kind === 'project' ? 'slides.json' : 'definition.json'))
  )
    throw Error('工程缺少 manifest.json 或 slides.json');
  return entries;
}
export async function readEntry(zip: JSZip, name: string, entry: Entry) {
  const file = zip.file(name);
  if (!file) throw Error(`工程缺少资源 ${name}`);
  return new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0,
      failed = false;
    // JSZip documents internalStream, but its distributed declaration omits the method.
    const stream = (
      file as unknown as { internalStream: (type: 'uint8array') => EntryStream }
    ).internalStream('uint8array');
    stream.on('data', (chunk: Uint8Array) => {
      size += chunk.length;
      if (size > entry.size || size > LIMITS.total) {
        failed = true;
        stream.pause();
        reject(Error('工程实际解压量超过声明或限额'));
      } else chunks.push(chunk);
    });
    stream.on('error', (error) => {
      failed = true;
      reject(Error(`工程条目解压失败：${String(error)}`));
    });
    stream.on('end', () => {
      if (failed) return;
      if (size !== entry.size) {
        reject(Error('工程资源长度不符'));
        return;
      }
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
      }
      if (crc32(bytes) !== entry.crc) {
        reject(Error('工程 CRC 校验失败，文件可能已损坏'));
        return;
      }
      resolve(bytes);
    });
    stream.resume();
  });
}

