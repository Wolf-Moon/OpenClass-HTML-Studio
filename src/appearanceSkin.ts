import type { PartAppearance } from './componentAppearance.js';
/** Pure host-owned geometry, shared by editor and offline runtime. */
export function skinStyle(p?: PartAppearance): Record<string, string | number | undefined> {
  if (!p) return {};
  const polygon =
    p.shape === 'diamond'
      ? '50% 0,100% 50%,50% 100%,0 50%'
      : p.shape === 'hexagon'
        ? '25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%'
        : p.shape === 'triangle'
          ? '50% 0,100% 100%,0 100%'
          : p.shape === 'custom'
            ? p.points?.map((q) => `${q.x}% ${q.y}%`).join(',')
            : undefined;
  return Object.fromEntries(
    Object.entries({
      isolation: 'isolate',
      background: p.background,
      borderColor: p.borderColor,
      borderStyle: p.borderStyle ?? (p.borderWidth !== undefined ? 'solid' : undefined),
      paddingTop: p.padding?.top,
      paddingRight: p.padding?.right,
      paddingBottom: p.padding?.bottom,
      paddingLeft: p.padding?.left,
      boxShadow:
        p.shadow === 'offset'
          ? `4px 4px 0 ${p.borderColor ?? '#24364b'}`
          : p.shadow === 'soft'
            ? '0 5px 16px #17233d22'
            : p.shadow === 'none'
              ? 'none'
              : undefined,
      borderWidth: p.borderWidth,
      borderRadius: p.shape === 'ellipse' ? '50%' : p.shape === 'pill' ? '9999px' : p.radius,
      clipPath: polygon ? `polygon(${polygon})` : undefined,
      overflow: p.shape || p.media ? 'hidden' : undefined,
    }).filter(([, value]) => value !== undefined),
  );
}
export function skinMediaMarkup(
  p: PartAppearance | undefined,
  source: string | undefined,
  index?: number,
): string {
  if (
    !p?.media ||
    !source ||
    !/^data:(image\/(png|jpeg|webp|gif)|video\/(mp4|webm));base64,/i.test(source)
  )
    return '';
  const video = source.startsWith('data:video/');
  const tag = video ? 'video' : 'img';
  const src = index === undefined ? `src="${source}"` : `data-resource="${index}"`;
  return `<${tag} data-skin-media ${video ? 'muted loop playsinline preload="none"' : 'alt=""'} ${src} style="position:absolute;inset:0;width:100%;height:100%;object-fit:${p.media.fit === 'stretch' ? 'fill' : p.media.fit};opacity:${p.media.opacity};pointer-events:none;z-index:-1;border-radius:inherit"${video ? '></video>' : '>'}`;
}
