/** Read Chinese family names from the OpenType name table; keep CSS family IDs unchanged. */
import { collectionFaceOffset, type FontIdentity } from './fontEmbedding';
export function chineseFontFamily(buffer: ArrayBuffer, face?: FontIdentity): string | undefined {
  try {
    const v = new DataView(buffer);
    const tag = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
    const base =
      tag(0) === 'ttcf'
        ? face
          ? collectionFaceOffset(new Uint8Array(buffer), face)
          : v.getUint32(12)
        : 0;
    const count = v.getUint16(base + 4);
    if (count > 256) return;
    for (let i = 0; i < count; i++) {
      const table = base + 12 + i * 16;
      if (tag(table) !== 'name') continue;
      const offset = v.getUint32(table + 8),
        length = v.getUint32(table + 12);
      if (offset + length > buffer.byteLength) return;
      const records = v.getUint16(offset + 2),
        strings = offset + v.getUint16(offset + 4);
      let best: { name: string; score: number } | undefined;
      for (let n = 0; n < records; n++) {
        const r = offset + 6 + n * 12;
        if (r + 12 > offset + length) break;
        const platform = v.getUint16(r),
          language = v.getUint16(r + 4),
          id = v.getUint16(r + 6);
        if (![0, 3].includes(platform) || ![1, 16].includes(id)) continue;
        const size = v.getUint16(r + 8),
          start = strings + v.getUint16(r + 10);
        if (size > 256 || start + size > offset + length) continue;
        const name = new TextDecoder('utf-16be')
          .decode(new Uint8Array(buffer, start, size))
          .replace(/\0/g, '')
          .trim();
        const score = (language === 0x804 ? 20 : (language & 1023) === 4 ? 10 : 0) + (id === 16 ? 2 : 0);
        if (
          /[\u3400-\u9fff]/.test(name) &&
          !/[<>\x00-\x1f]/.test(name) &&
          (!best || score > best.score)
        )
          best = { name, score };
      }
      return best?.name;
    }
  } catch {
    /* Malformed or unsupported fonts retain their original display name. */
  }
}

/** Display aliases only: the original family remains the CSS/embedding identity. */
const localizedAliases: Record<string, string> = {
  '*':'全部字体','sans-serif':'无衬线字体','serif':'衬线字体','monospace':'等宽字体','system-ui':'系统界面字体','cursive':'手写体','fantasy':'装饰字体',
  'noto sans sc':'思源黑体（简体）','noto serif sc':'思源宋体（简体）','source han sans sc':'思源黑体','source han serif sc':'思源宋体',
  'microsoft yahei': '微软雅黑', 'microsoft yahei ui': '微软雅黑 UI',
  'simsun': '宋体', 'nsimsun': '新宋体', 'simsun-extb': '宋体 ExtB',
  'simhei': '黑体', 'kaiti': '楷体', 'fangsong': '仿宋',
  'stzhongsong': '华文中宋', 'stsong': '华文宋体', 'stkaiti': '华文楷体',
  'stfangsong': '华文仿宋', 'stheiti': '华文黑体', 'stxihei': '华文细黑',
  'stxingkai': '华文行楷', 'stxinwei': '华文新魏', 'sthupo': '华文琥珀',
  'stliti': '华文隶书', 'stcaiyun': '华文彩云', 'youyuan': '幼圆', 'lishu': '隶书',
  'dengxian': '等线', 'microsoft jhenghei': '微軟正黑體',
  'microsoft jhenghei ui': '微軟正黑體 UI', 'pmingliu': '新細明體', 'mingliu': '細明體',
};
export function fallbackFontDisplayName(family: string): string {
  const vertical = family.startsWith('@');
  const name = vertical ? family.slice(1) : family;
  return (vertical ? '@' : '') + (localizedAliases[name.trim().toLowerCase()] ?? name);
}
