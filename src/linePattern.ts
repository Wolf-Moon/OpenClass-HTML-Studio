import type { CanvasElement } from './model.js';
export const linePatterns = {
  solid: '直线',
  wave: '波浪线',
  zigzag: '锯齿线',
  dashed: '虚线',
  dotted: '点线',
  dashdot: '点划线',
  double: '双线',
  repeat: '自定义重复图形',
};
export interface LinePattern {
  version: 1;
  kind: keyof typeof linePatterns;
  period: number;
  amplitude: number;
  gap: number;
  start: 'none' | 'arrow' | 'circle';
  end: 'none' | 'arrow' | 'circle';
  headSize: number;
  unit?: {
    points: { x: number; y: number }[];
    width: number;
    height: number;
    spacing: number;
    closed: boolean;
    filled: boolean;
  };
}
export const defaultRepeatUnit: NonNullable<LinePattern['unit']> = {
  points: [
    { x: 0.5, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  width: 12,
  height: 12,
  spacing: 8,
  closed: true,
  filled: true,
};
export const defaultLinePattern: LinePattern = {
  version: 1,
  kind: 'solid',
  period: 24,
  amplitude: 8,
  gap: 6,
  start: 'none',
  end: 'none',
  headSize: 18,
};
export function validateLinePattern(p: LinePattern) {
  if (!p || p.version !== 1 || !Object.hasOwn(linePatterns, p.kind)) throw Error('线条预设无效');
  for (const [k, min, max] of [
    ['period', 4, 500],
    ['amplitude', 0, 250],
    ['gap', 0, 100],
    ['headSize', 2, 100],
  ] as const)
    if (!Number.isFinite(p[k]) || p[k] < min || p[k] > max) throw Error('线条参数无效：' + k);
  if (
    !['none', 'arrow', 'circle'].includes(p.start) ||
    !['none', 'arrow', 'circle'].includes(p.end)
  )
    throw Error('线条端点无效');
  if (p.kind === 'repeat' && !p.unit) throw Error('重复图形缺少单元');
  if (p.unit) {
    const u = p.unit;
    if (
      !Array.isArray(u.points) ||
      u.points.length < 2 ||
      u.points.length > 128 ||
      u.points.some(
        (v) =>
          !v ||
          !Number.isFinite(v.x) ||
          !Number.isFinite(v.y) ||
          v.x < 0 ||
          v.x > 1 ||
          v.y < 0 ||
          v.y > 1,
      ) ||
      !Number.isFinite(u.width) ||
      u.width < 1 ||
      u.width > 500 ||
      !Number.isFinite(u.height) ||
      u.height < 1 ||
      u.height > 500 ||
      !Number.isFinite(u.spacing) ||
      u.spacing < 0 ||
      u.spacing > 500 ||
      typeof u.closed !== 'boolean' ||
      typeof u.filled !== 'boolean' ||
      (u.filled && !u.closed)
    )
      throw Error('重复图形单元参数无效');
  }
}
/** Geometry is recomputed in canvas units: resizing length adds motifs, never stretches them. */
export function patternedLineMarkup(e: CanvasElement) {
  const p = e.props.linePattern!;
  validateLinePattern(p);
  const w = e.width,
    h = e.height,
    s = e.props.strokeWidth,
    y = h / 2,
    pad = Math.min(w / 2, Math.max(1, s / 2)),
    head = Math.max(0, Math.min(p.headSize, (w - pad * 2) / 3)),
    amp = Math.min(p.amplitude, Math.max(0, h / 2 - pad));
  const start = pad + (p.start === 'none' ? 0 : head),
    end = w - pad - (p.end === 'none' ? 0 : head),
    length = Math.max(0, end - start);
  const color = e.props.stroke.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
  let body = '';
  const line = (yy: number, dash = '') =>
    `<line x1="${start}" y1="${yy}" x2="${end}" y2="${yy}" ${dash}/>`;
  if (p.kind === 'repeat') {
    const u = p.unit!;
    const count = Math.min(
      20000,
      Math.max(0, Math.floor((length + u.spacing) / (u.width + u.spacing))),
    );
    const tag = u.closed ? 'polygon' : 'polyline';
    const points = u.points.map((v) => `${v.x * u.width},${v.y * u.height}`).join(' ');
    for (let i = 0; i < count; i++)
      body += `<${tag} data-repeat-unit="true" points="${points}" transform="translate(${start + i * (u.width + u.spacing)} ${y - u.height / 2})" fill="${u.filled ? color : 'none'}"/>`;
  } else if (p.kind === 'wave' || p.kind === 'zigzag') {
    const count = Math.min(
      20000,
      Math.max(1, Math.ceil(length / (p.kind === 'wave' ? p.period / 16 : p.period / 4))),
    );
    let d = `M ${start} ${y}`;
    for (let i = 1; i <= count; i++) {
      const x = (length * i) / count,
        t = x / p.period;
      const v =
        p.kind === 'wave'
          ? Math.sin(t * Math.PI * 2)
          : (2 / Math.PI) * Math.asin(Math.sin(t * Math.PI * 2));
      d += ` L ${start + x} ${y + amp * v}`;
    }
    body = `<path d="${d}"/>`;
  } else if (p.kind === 'double') body = line(y - p.gap / 2) + line(y + p.gap / 2);
  else
    body = line(
      y,
      p.kind === 'dotted'
        ? `stroke-dasharray="0 ${p.period}"`
        : p.kind === 'dashed'
          ? `stroke-dasharray="${p.period / 2} ${p.period / 2}"`
          : p.kind === 'dashdot'
            ? `stroke-dasharray="${p.period / 2} ${p.period / 4} 0 ${p.period / 4}"`
            : '',
    );
  const cap = (type: string, left: boolean) => {
    const tip = left ? pad : w - pad,
      base = left ? tip + head : tip - head;
    if (type === 'none') return '';
    return type === 'circle'
      ? `<circle cx="${left ? pad + head / 2 : w - pad - head / 2}" cy="${y}" r="${head / 2}" fill="${color}" stroke="none"/>`
      : `<polygon points="${tip},${y} ${base},${y - head / 2} ${base},${y + head / 2}" fill="${color}" stroke="none"/>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" aria-hidden="true"><g fill="none" stroke="${color}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round">${s ? body + cap(p.start, true) + cap(p.end, false) : ''}</g></svg>`;
}
