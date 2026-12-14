import { gradientSVG, gradientCSS } from './gradient.js';
import type { CanvasElement } from './model.js';
export type Point = { x: number; y: number };
export interface Outline {
  type:
    | 'rectangle'
    | 'ellipse'
    | 'triangle'
    | 'diamond'
    | 'polygon'
    | 'star'
    | 'custom'
    | 'freehand'
    | 'bezier';
  closed?: boolean;
  sides?: number;
  innerRatio?: number;
  points?: Point[];
}
export const outlineNames = {
  rectangle: '矩形',
  ellipse: '椭圆',
  triangle: '三角形',
  diamond: '菱形',
  polygon: '正多边形',
  star: '星形',
  custom: '自定义多边形',
  freehand: '自由曲线',
  bezier: '贝塞尔曲线',
};
export function outlineOf(e: CanvasElement): Outline {
  return e.props.outline ?? { type: e.type === 'ellipse' ? 'ellipse' : 'rectangle' };
}
export function outlinePoints(o: Outline): Point[] {
  if (o.type === 'freehand')
    return (
      o.points ?? [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ]
    );
  if (o.type === 'bezier') {
    const p = o.points ?? defaultCurve;
    const out: Point[] = [p[0]];
    for (let i = 1; i + 2 < p.length; i += 3)
      for (let step = 1; step <= 32; step++) {
        const t = step / 32,
          u = 1 - t;
        out.push({
          x:
            u * u * u * p[i - 1].x +
            3 * u * u * t * p[i].x +
            3 * u * t * t * p[i + 1].x +
            t * t * t * p[i + 2].x,
          y:
            u * u * u * p[i - 1].y +
            3 * u * u * t * p[i].y +
            3 * u * t * t * p[i + 1].y +
            t * t * t * p[i + 2].y,
        });
      }
    return out;
  }
  if (o.type === 'custom')
    return (
      o.points ?? [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ]
    );
  if (o.type === 'triangle')
    return [
      { x: 0.5, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
  if (o.type === 'diamond')
    return [
      { x: 0.5, y: 0 },
      { x: 1, y: 0.5 },
      { x: 0.5, y: 1 },
      { x: 0, y: 0.5 },
    ];
  const n = Math.round(o.sides ?? 5),
    star = o.type === 'star';
  return Array.from({ length: n * (star ? 2 : 1) }, (_, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / (n * (star ? 2 : 1));
    const radius = star && i % 2 ? (o.innerRatio ?? 0.45) / 2 : 0.5;
    return { x: 0.5 + radius * Math.cos(angle), y: 0.5 + radius * Math.sin(angle) };
  });
}
export function outlineStyle(e: CanvasElement) {
  const o = outlineOf(e);
  if (o.type === 'rectangle')
    return { borderRadius: Math.min(e.props.cornerRadius ?? 0, e.width / 2, e.height / 2) };
  return {
    clipPath:
      o.type === 'ellipse'
        ? 'ellipse(50% 50% at 50% 50%)'
        : `polygon(${outlinePoints(o)
            .map((p) => `${p.x * 100}% ${p.y * 100}%`)
            .join(',')})`,
  };
}
export function polygonShapeMarkup(e: CanvasElement) {
  const pad = Math.min(e.props.strokeWidth / 2, e.width / 2, e.height / 2);
  const curve = ['freehand', 'bezier'].includes(outlineOf(e).type);
  const points = outlinePoints(outlineOf(e))
    .map((p) => `${pad + p.x * (e.width - 2 * pad)},${pad + p.y * (e.height - 2 * pad)}`)
    .join(' ');
  // Colors are validated by the project schema; escape defensively for live property editing.
  const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const gradient = gradientSVG(e);
  if(e.props.gradient?.type==='conic'&&!e.props.outlineOnly&&!e.props.imageFill&&(!curve||outlineOf(e).closed)){
    const id='clip'+Array.from(e.id).map(c=>c.charCodeAt(0).toString(16)).join('-');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${e.width} ${e.height}"><defs><clipPath id="${id}"><polygon points="${points}"/></clipPath></defs><foreignObject width="${e.width}" height="${e.height}" clip-path="url(#${id})"><div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;background:${safe(gradientCSS(e))}"></div></foreignObject><polygon points="${points}" fill="none" stroke="${safe(e.props.stroke)}" stroke-width="${e.props.strokeWidth}" stroke-linejoin="round" stroke-dasharray="${e.props.dashed?'12 9':'none'}"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${e.width} ${e.height}">${gradient.defs}<${curve && !outlineOf(e).closed ? 'polyline' : 'polygon'} points="${points}" fill="${e.props.outlineOnly || e.props.imageFill || (curve && !outlineOf(e).closed) ? 'none' : safe(gradient.fill)}" stroke="${safe(e.props.stroke)}" stroke-width="${e.props.strokeWidth}" stroke-linejoin="round" stroke-dasharray="${e.props.dashed ? '12 9' : 'none'}"/></svg>`;
}
export const isPolygonShape = (e: CanvasElement) =>
  ['rectangle', 'ellipse'].includes(e.type) &&
  !['rectangle', 'ellipse'].includes(outlineOf(e).type);

export const defaultCurve: Point[] = [
  { x: 0, y: 0.7 },
  { x: 0.25, y: 0 },
  { x: 0.75, y: 1 },
  { x: 1, y: 0.3 },
];
export function pathWorldPoints(e: CanvasElement) {
  const angle = (e.rotation * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return outlinePoints(outlineOf(e)).map((p) => {
    const x = (p.x - 0.5) * e.width,
      y = (p.y - 0.5) * e.height;
    return { x: e.x + e.width / 2 + x * c - y * s, y: e.y + e.height / 2 + x * s + y * c };
  });
}
