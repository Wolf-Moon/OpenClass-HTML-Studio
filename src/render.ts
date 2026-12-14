import { partDecoration } from './partDecoration.js';
import { skinStyle } from './appearanceSkin.js';
import { patternedLineMarkup } from './linePattern.js';
import { cssFontFamily } from './fontNames.js';
import { gradientCSS } from './gradient.js';
import { isPolygonShape, outlineOf } from './outline.js';
import { visualStyle } from './visualEffects.js';
import { KNOWN_ELEMENT_TYPES, type CanvasElement } from './model.js';
export const sceneCSS = `.scene{position:relative;overflow:hidden;flex:none;transform-origin:top left}.object{position:absolute;box-sizing:border-box;transform-origin:center;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.2;font-family:Arial,"Microsoft YaHei","PingFang SC",sans-serif;padding:0;margin:0;border:0}.page-background{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.paragraph-text{outline:none;min-height:100%}.text-layout .paragraph-text{min-height:0}.list-marker{position:absolute;width:24px;text-align:left;user-select:none}.image-window{position:relative;width:100%;height:100%;overflow:hidden}.object img{display:block;width:100%;height:100%;object-fit:fill;pointer-events:none}.object[data-type=ellipse]{border-radius:50%}.media-content{height:100%;display:flex;flex-direction:column;overflow:hidden;background:#e2e8f0}.media-caption{height:24px;flex:none;font:14px Arial;color:#17233d;white-space:nowrap;overflow:hidden}.media-content audio,.media-content video{width:100%;height:calc(100% - 24px);object-fit:contain}.shape-art,.shape-art svg{display:block;width:100%;height:100%;pointer-events:none}`;
export function elementStyle(e: CanvasElement) {
  const filled = (e.type === 'rectangle' || e.type === 'ellipse' || (e.type === 'text' && e.props.nativeTextPanel === true)) && !isPolygonShape(e);
  return {
    ...visualStyle(e),
    borderRadius:
      e.props.controlStyle?.radius ??
      (filled && outlineOf(e).type === 'ellipse' ? '50%' : visualStyle(e).borderRadius),
    overflow:
      e.type === 'text' && (e.props.paragraphs || e.props.legacyTextLayout === false)
        ? 'hidden'
        : undefined,
    left: e.x,
    top: e.y,
    width: e.width,
    height: e.height,
    transform: `rotate(${e.props.appearanceSkin?.rotation ?? e.rotation}deg)`,
    opacity: e.props.appearanceSkin?.opacity ?? e.opacity,
    display: e.visible && e.props.appearanceSkin?.visible !== false ? 'block' : 'none',
    zIndex: e.props.appearanceSkin?.zIndex ?? e.zIndex,
    fontFamily: `${cssFontFamily(KNOWN_ELEMENT_TYPES.includes(e.type) ? e.props.fontFamily : 'Arial')},"Microsoft YaHei","PingFang SC",sans-serif`,
    fontSize: KNOWN_ELEMENT_TYPES.includes(e.type) ? e.props.fontSize : 20,
    fontWeight: e.props.bold ? 'bold' : 'normal',
    fontStyle: e.props.italic ? 'italic' : 'normal',
    textDecoration:
      e.props.underline &&
      !e.props.paragraphs?.some((p) => p.runs?.some((r) => r.style.underline === false))
        ? 'underline'
        : 'none',
    textAlign: e.props.align,
    color: KNOWN_ELEMENT_TYPES.includes(e.type) ? e.props.color : '#735019',
    background:
      e.props.controlStyle?.background ??
      (filled && !e.props.outlineOnly ? gradientCSS(e) : 'transparent'),
    border:
      e.props.controlStyle?.borderWidth !== undefined
        ? `${e.props.controlStyle.borderWidth}px solid ${e.props.controlStyle.borderColor ?? e.props.stroke}`
        : filled
          ? `${e.props.strokeWidth}px ${e.props.dashed ? 'dashed' : 'solid'} ${e.props.stroke}`
          : '0px solid transparent',
    ...partDecoration(e.props.controlStyle),
    ...skinStyle(e.props.appearanceSkin),
  };
}
export function escapeHTML(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}
export function cssText(styles: object): string {
  return Object.entries(styles)
    .filter(([, v]) => v !== undefined)
    .map(
      ([k, v]) =>
        `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}:${v}${typeof v === 'number' && !['opacity', 'zIndex', 'fontWeight', 'lineHeight'].includes(k) ? 'px' : ''}`,
    )
    .join(';');
}
// Generated SVG contains only geometry and escaped color; no project scripts or external resources.
export function linearShapeMarkup(e: CanvasElement) {
  if (e.type !== 'line' && e.type !== 'arrow') return '';
  if(e.props.linePattern)return patternedLineMarkup(e);
  const { width: w, height: h } = e,
    stroke = Math.max(0, Math.min(24, e.props.strokeWidth));
  const color = escapeHTML(e.props.stroke),
    pad = Math.max(2, stroke / 2),
    y = h / 2,
    tip = w - pad;
  const head = Math.min(24, (w - pad * 2) * 0.4),
    half = Math.max(0, Math.min(h / 2 - stroke / 2, head / 2));
  const end = e.type === 'arrow' ? tip - head + Math.min(stroke, head / 2) : tip;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="${pad}" y1="${y}" x2="${end}" y2="${y}" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"/>${e.type === 'arrow' ? `<polygon points="${tip},${y} ${tip - head},${y - half} ${tip - head},${y + half}" fill="${stroke > 0 ? color : 'none'}"/>` : ''}</svg>`;
}
